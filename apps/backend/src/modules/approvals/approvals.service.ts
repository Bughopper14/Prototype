import type {PoolConnection} from 'mysql2/promise';
import {Injectable} from '@nestjs/common';
import {COMPARISON_SECTION, DEED_SECTION} from '@liugong/shared';
import {CrmDatabase} from '../../core/db/crm-database';
import {CRM} from '../../core/db/crm-tables';
import {ensure} from '../../core/domain';
import {notifyHolders, notifyUsers} from '../activity/notifications';
import type {Actor} from '../auth/session';
import {ApprovalsRepository, type AppStep, type Decision, type ScopeRef, type StepStatus, type TemplateStep} from './approvals.repository';
import {UsersNamesLookup} from './users-names.lookup';
import {userId} from '../../core/db/user-id';

type Conn = Pick<PoolConnection, 'query' | 'execute'>;

export type ApprovalState = 'IN_PROGRESS' | 'IN_APPROVAL' | 'REJECTED' | 'APPROVED';
export const STATE_NAME: Record<ApprovalState, string> = {
  IN_PROGRESS: 'In progress',
  IN_APPROVAL: 'In approval',
  REJECTED: 'Rejected',
  APPROVED: 'Approved',
};

export type Hooks = {
  /** Inside the transaction, after a step was rejected: reopen what the submit had locked. */
  onRejected?: (conn: Conn, step: AppStep) => Promise<void>;
  /** Inside the transaction, when every step of a scope is approved. */
  onScopeApproved?: (conn: Conn, scope: ScopeRef) => Promise<void>;
  /** Inside the transaction, after an approval: may throw to refuse it (the final approval checks the data and documents here). */
  /** Runs before anything is written for an Approve: a rule that must hold BEFORE the approval changes the state of stages (it can refuse). */
  beforeApproved?: (conn: Conn, step: AppStep) => Promise<void>;
  beforeRejected?: (conn: Conn, step: AppStep) => Promise<void>;
  afterApproved?: (conn: Conn, step: AppStep) => Promise<void>;
};

const pendingActionUrl = (s: AppStep) => {
  const isDeed = s.scope === 'SECTION' && s.sectionCode === DEED_SECTION;
  const isComparison = s.scope === 'SECTION' && s.sectionCode === COMPARISON_SECTION;
  const params = new URLSearchParams();
  params.set('tab', isDeed ? '5' : isComparison ? '6' : s.scope === 'DOCUMENT' ? '9' : '10');
  params.set('inboxTab', 'approvals');
  params.set('stepId', s.id);
  if (s.stageCode) params.set('stage', s.stageCode);
  if (isDeed && s.subjectId) params.set('deedId', s.subjectId);
  if (isComparison) params.set('doc', 'FAP');
  else if (s.documentCode) params.set('doc', s.documentCode);
  if (s.checklistId) params.set('checklistId', s.checklistId);
  return `?${params.toString()}`;
};

const isAdmin = (actor: Actor) => !!actor.isAdmin || actor.role === 'ADMIN';
type Asked = {isPicMarketing: boolean; approverUserId: number | null; authorityName: string};
/** Is this person one the step asks: the PIC Marketing step belongs to one user; any other step to whoever holds its authority. */
const isAsked = (actor: Actor, s: Asked) =>
  s.isPicMarketing ? Number.isInteger(actor.portalUserId) && actor.portalUserId === s.approverUserId : (actor.authorities || []).includes(s.authorityName);
/** May this person act on the step: the people it asks; administrators always. */
const canActOn = (actor: Actor, s: Asked) => isAdmin(actor) || isAsked(actor, s);
const by = (actor: Actor) => userId(actor);

const scopeOf = (s: AppStep): ScopeRef => ({type: s.scope, groupCode: s.groupCode, stageCode: s.stageCode, documentCode: s.documentCode, checklistId: s.checklistId, sectionCode: s.sectionCode, subjectId: s.subjectId});
/** One key per place: only the columns that name that kind of place count (a row keeps the codes of its whole path, a scope ref only its own). */
const scopeKey = (s: {scope?: string; type?: string; groupCode?: string | null; stageCode?: string | null; checklistId?: string | null; sectionCode?: string | null; subjectId?: string | null}) => {
  const type = s.scope ?? s.type;
  if (type === 'GROUP') return `GROUP:${s.groupCode ?? ''}`;
  if (type === 'STAGE') return `STAGE:${s.stageCode ?? ''}`;
  if (type === 'SECTION') return `SECTION:${s.stageCode ?? ''}:${s.sectionCode ?? ''}:${s.subjectId ?? ''}`;
  return `DOCUMENT:${s.checklistId ?? ''}`;
};
const OPEN: StepStatus[] = ['WAITING', 'PENDING'];

/** The steps of the newest round of every scope (a resubmit starts a new round; the older ones are history). */
export function latestRounds(steps: AppStep[]): Map<string, AppStep[]> {
  const best = new Map<string, number>();
  for (const s of steps) best.set(scopeKey(s), Math.max(best.get(scopeKey(s)) ?? 0, s.roundNo));
  const out = new Map<string, AppStep[]>();
  for (const s of steps) if (s.roundNo === best.get(scopeKey(s))) out.set(scopeKey(s), [...(out.get(scopeKey(s)) || []), s]);
  return out;
}

/**
 * What an application is, worked out from its approval rounds (there is no stored status): REJECTED while a step of the newest
 * round of any scope is rejected, IN_APPROVAL while a step still waits, APPROVED when every scope that has approval steps is
 * approved in its newest round and every stage is submitted, IN_PROGRESS otherwise. A document counts only once it has a file.
 */
export function stateOf(input: {
  templates: TemplateStep[];
  steps: AppStep[];
  stageCodes: string[];
  submittedStageCodes: Set<string>;
  documents: {checklistId: string; stageCode: string; documentCode: string | null; fileCount: number}[];
  /** The rows of the repeating sections that have an approval (the deeds). */
  rows: {sectionCode: string; subjectId: string}[];
}): ApprovalState {
  const latest = latestRounds(input.steps);
  const all = [...latest.values()].flat();
  if (all.some(s => s.status === 'REJECTED')) return 'REJECTED';
  if (all.some(s => OPEN.includes(s.status))) return 'IN_APPROVAL';
  const required = new Set<string>();
  for (const t of input.templates) {
    if (t.scope === 'GROUP') required.add(scopeKey({scope: 'GROUP', groupCode: t.groupCode}));
    else if (t.scope === 'STAGE') required.add(scopeKey({scope: 'STAGE', stageCode: t.stageCode}));
    else if (t.scope === 'SECTION') {
      // a repeating section has one approval per row; a whole section one, once its document (the signed FAP) is there
      const rows = input.rows.filter(r => r.sectionCode === t.sectionCode);
      for (const r of rows) required.add(scopeKey({scope: 'SECTION', stageCode: t.stageCode, sectionCode: t.sectionCode, subjectId: r.subjectId}));
      if (t.sectionCode === COMPARISON_SECTION && input.documents.some(d => d.documentCode === 'FAP' && d.fileCount > 0))
        required.add(scopeKey({scope: 'SECTION', stageCode: t.stageCode, sectionCode: t.sectionCode, subjectId: null}));
    } else {
      const doc = input.documents.find(d => d.stageCode === t.stageCode && d.documentCode === t.documentCode);
      if (doc && doc.fileCount > 0) required.add(scopeKey({scope: 'DOCUMENT', checklistId: doc.checklistId}));
    }
  }
  for (const key of required) {
    const round = latest.get(key);
    if (!round || !round.length || round.some(s => s.status !== 'APPROVED')) return 'IN_PROGRESS';
  }
  const allSubmitted = input.stageCodes.length > 0 && input.stageCodes.every(code => input.submittedStageCodes.has(code));
  return allSubmitted ? 'APPROVED' : 'IN_PROGRESS';
}

/** Is the scope approved in its newest round? A scope without approval steps has nothing to approve, so it counts as approved. */
export function scopeApproved(templates: TemplateStep[], steps: AppStep[], scope: ScopeRef): boolean {
  // GROUP and STAGE only: the deeds, sections and documents under them are checked on their own
  const has = templates.some(t =>
    scope.type === 'GROUP' ? t.scope === 'GROUP' && t.groupCode === scope.groupCode : t.scope === 'STAGE' && t.stageCode === scope.stageCode,
  );
  if (!has) return true;
  const round = latestRounds(steps).get(scopeKey(scope));
  return !!round && round.length > 0 && round.every(s => s.status === 'APPROVED');
}

/**
 * The approval hierarchy is deed / document, then stage, then group. How many things below this scope are not approved yet in their newest round
 * (a stage waits for its deeds and documents, a group for its stages and everything under them). Submitting is free and parallel; only the
 * deciding waits: an approver sees the step once everything below it is approved. `groupStages` are the stage codes of the group.
 */
export function lowerOpen(steps: AppStep[], scope: {scope?: string; type?: string; stageCode?: string | null; groupCode?: string | null}, groupStages: string[]): number {
  const kind = scope.scope ?? scope.type;
  if (kind !== 'STAGE' && kind !== 'GROUP') return 0;
  const under = (s: AppStep) =>
    kind === 'STAGE' ? (s.scope === 'DOCUMENT' || s.scope === 'SECTION') && s.stageCode === scope.stageCode : s.scope !== 'GROUP' && !!s.stageCode && groupStages.includes(s.stageCode);
  let open = 0;
  for (const round of latestRounds(steps.filter(under)).values()) if (!round.every(s => s.status === 'APPROVED')) open++;
  return open;
}

/** Rounds of approval: start (on submit), decide (approve / reject), and read (what the screen shows). */
@Injectable()
export class ApprovalsService {
  constructor(
    private readonly db: CrmDatabase,
    readonly repo: ApprovalsRepository,
    private readonly users: UsersNamesLookup,
  ) {}

  /* ---------- start ---------- */

  /**
   * Starts a new round of approval for a scope, inside the caller's transaction. The steps with the smallest sort_order are PENDING
   * (everyone holding their authority can act), the others WAIT. A scope without steps starts nothing. Refuses when a round is
   * already running or already approved. Returns the steps that became PENDING, for the notification the caller sends after commit.
   */
  async startScope(conn: Conn, app: {id: string; workflowFreezeId: string}, scope: ScopeRef, actor: Actor, options: {changedAfterApproval?: boolean} = {}) {
    const templates = await this.repo.templatesForScope(conn, app.workflowFreezeId, scope);
    if (!templates.length) return {steps: [] as AppStep[], pending: [] as AppStep[]};
    const last = await this.repo.lastRoundNo(conn, app.id, scope);
    if (last > 0) {
      const round = await this.repo.roundOf(conn, app.id, scope, last);
      ensure(!round.some(s => OPEN.includes(s.status)), 'The approval of this part is already running.', 409);
      // A document whose last round was approved but whose approvalStatus is no longer APPROVED got a new file after its approval: it needs a new round.
      // A section that approves a document (DOCUMENT-COMPARISON) is told so by its caller.
      let changedAfterApproval = !!options.changedAfterApproval;
      if (scope.type === 'DOCUMENT' && scope.checklistId) {
        const [[doc]] = await conn.query<any[]>(`SELECT approval_status FROM ${CRM.applicationDocumentChecklists} WHERE id=?`, [scope.checklistId]);
        changedAfterApproval = !!doc && doc.approval_status !== 'APPROVED';
      }
      ensure(!round.length || changedAfterApproval || !round.every(s => s.status === 'APPROVED'), 'This part is already approved.', 409);
    }
    // A PIC Marketing level is approved by the PIC set on the application: it must exist when the round starts.
    let picUserId: number | null = null;
    if (templates.some(t => t.isPicMarketing)) {
      const [[row]] = await conn.query<any[]>(`SELECT mkt_pic_id FROM ${CRM.applications} WHERE id=?`, [app.id]);
      picUserId = row?.mkt_pic_id ? Number(row.mkt_pic_id) : null;
      ensure(picUserId, 'This approval has a PIC Marketing level, but the application has no PIC Marketing yet. Choose the PIC Marketing first.', 422);
    }
    const first = Math.min(...templates.map(t => t.sortOrder));
    const steps = await this.repo.insertRound(
      conn,
      app.id,
      last + 1,
      scope,
      templates.map(t => ({template: t, status: (t.sortOrder === first ? 'PENDING' : 'WAITING') as StepStatus})),
      by(actor),
      picUserId,
    );
    return {steps, pending: steps.filter(s => s.status === 'PENDING')};
  }

  /** The template steps and the rounds of an application (for the rules about what may be submitted next). */
  async raw(applicationId: string, workflowFreezeId: string, conn: Conn = this.db.pool) {
    return {templates: await this.repo.templatesOf(workflowFreezeId, conn), steps: await this.repo.stepsOf(applicationId, conn)};
  }

  /** Has this scope had a round of approval (open, approved or rejected)? */
  async hasRound(conn: Conn, applicationId: string, scope: ScopeRef) {
    return (await this.repo.lastRoundNo(conn, applicationId, scope)) > 0;
  }

  /* ---------- decide ---------- */

  /**
   * One person's decision on a PENDING step. Anyone holding the step's authority may act (administrators always); one approval
   * completes the step, one rejection rejects it (remarks required). Everything is written in one transaction; the hooks run inside
   * it. Returns what changed so the caller can notify and log.
   */
  async decide(
    applicationId: string,
    stepId: string,
    actor: Actor,
    input: {decision: 'APPROVED' | 'REJECTED'; remarks?: string | null; via?: 'WEB' | 'LARK'},
    hooks: Hooks = {},
  ) {
    const remarks = String(input.remarks ?? '').trim();
    if (input.decision === 'REJECTED') ensure(remarks.length > 0, 'A reason (remarks) is required to reject.', 422);
    let step!: AppStep;
    let nextPending: AppStep[] = [];
    let scopeApproved = false;
    await this.db.transaction(async conn => {
      // One decision at a time per application: steps of the same level are decided by different people at the same moment, and each of them
      // must see the other's decision (otherwise nobody sees "every step is approved" and the stage is never completed).
      await conn.execute(`SELECT id FROM ${CRM.applications} WHERE id=? FOR UPDATE`, [applicationId]);
      const found = await this.repo.stepOf(conn, applicationId, stepId, true);
      ensure(found, 'Approval step not found', 404);
      step = found;
      ensure(step.status === 'PENDING', 'This step is not waiting for a decision.', 409);
      ensure(canActOn(actor, step), 'This account is not allowed to do this action.', 403);
      ensure(Number.isInteger(actor.portalUserId), 'The decision needs a signed-in user.', 401);
      if (input.decision === 'APPROVED') await hooks.beforeApproved?.(conn, step);
      else await hooks.beforeRejected?.(conn, step);
      await this.repo.recordDecision(conn, step.id, {userId: actor.portalUserId, decision: input.decision, remarks: remarks || null, via: input.via ?? 'WEB'}, by(actor));
      const scope = scopeOf(step);
      const round = await this.repo.roundOf(conn, applicationId, scope, step.roundNo);
      if (input.decision === 'REJECTED') {
        await this.repo.setStatus(conn, round.filter(s => s.id !== step.id && OPEN.includes(s.status)).map(s => s.id), 'CANCELLED', by(actor));
        await hooks.onRejected?.(conn, step);
        return;
      }
      const after = round.map(s => (s.id === step.id ? {...s, status: 'APPROVED' as StepStatus} : s));
      const sameOrder = after.filter(s => s.sortOrder === step.sortOrder);
      if (sameOrder.every(s => s.status === 'APPROVED')) {
        const waiting = after.filter(s => s.status === 'WAITING');
        if (waiting.length) {
          const nextOrder = Math.min(...waiting.map(s => s.sortOrder));
          nextPending = waiting.filter(s => s.sortOrder === nextOrder);
          await this.repo.setStatus(conn, nextPending.map(s => s.id), 'PENDING', by(actor));
        } else if (after.every(s => s.status === 'APPROVED')) {
          scopeApproved = true;
          await hooks.onScopeApproved?.(conn, scope);
        }
      }
      await hooks.afterApproved?.(conn, step);
    });
    return {step, nextPending, scopeApproved, rejected: input.decision === 'REJECTED'};
  }

  /**
   * Reopens what hangs under stages that a group rejection opens again: the newest round of the stage and of each of its documents and rows (deeds)
   * is no longer valid, so a step still open is cancelled and an approved one becomes REJECTED (nobody rejected it, its group did: the view tells the two apart by the decisions, see `reopened`; the
   * resubmit then starts a new round from the first step, and the decisions already given stay as history). Returns the documents, the rows
   * (deeds) and the whole sections that were affected. `keep` lists approved documents and deeds that stay approved.
   */
  async reopenUnder(conn: Conn, applicationId: string, stageCodes: string[], actor: Actor, keep?: {documents: string[]; deeds: string[]}, only?: {documents: string[]; deeds: string[]}) {
    const mine = (await this.repo.stepsOf(applicationId, conn)).filter(s => s.scope !== 'GROUP' && s.stageCode && stageCodes.includes(s.stageCode));
    const documents: string[] = [];
    const rows: {sectionCode: string; subjectId: string}[] = [];
    const sections: string[] = [];
    for (const round of latestRounds(mine).values()) {
      const open = round.filter(s => OPEN.includes(s.status));
      const approved = round.filter(s => s.status === 'APPROVED');
      if (!open.length && !approved.length) continue;
      // an approved document or deed the approver chose to keep stays approved (only the rest of the stage is opened again)
      const first = round[0];
      // `only` (a stage rejected on its own): just the chosen documents and deeds open again, everything else under the stage is left as it is
      if (only && first.scope === 'DOCUMENT' && !(first.checklistId && only.documents.includes(first.checklistId))) continue;
      if (only && first.scope === 'SECTION' && !(first.subjectId && only.deeds.includes(first.subjectId))) continue;
      if (only && first.scope === 'STAGE') continue;
      if (first.scope === 'DOCUMENT' && first.checklistId && keep?.documents.includes(first.checklistId) && !open.length) continue;
      if (first.scope === 'SECTION' && first.subjectId && keep?.deeds.includes(first.subjectId) && !open.length) continue;
      await this.repo.setStatus(conn, open.map(s => s.id), 'CANCELLED', by(actor));
      await this.repo.reopen(conn, approved.map(s => s.id));
      const head = round[0];
      if (head.scope === 'DOCUMENT' && head.checklistId) documents.push(head.checklistId);
      if (head.scope === 'SECTION' && head.sectionCode && head.subjectId) rows.push({sectionCode: head.sectionCode, subjectId: head.subjectId});
      if (head.scope === 'SECTION' && head.sectionCode && !head.subjectId) sections.push(head.sectionCode);
    }
    return {documents, rows, sections};
  }

  /** Tells everyone holding the authority of each PENDING step (never future WAITING steps) that it waits for them. */
  async notifyPending(steps: AppStep[], actor: Actor, text: {applicationId: string; company: string; subjectName?: string}) {
    const pendingSteps = steps.filter(s => s.status === 'PENDING');
    if (!pendingSteps.length) return;
    const submittedBy = actor.name || actor.username || 'Team member';
    const actorRef = {portalUserId: actor.portalUserId, username: actor.username, name: actor.name} as any;
    for (const s of pendingSteps) {
      const baseSubject = text.subjectName || s.name.replace(/,\s*level\s+\d+$/i, '').replace(/\s*·\s*level\s+\d+$/i, '').trim();
      const subject =
        s.scope === 'STAGE' && !/\bstage$/i.test(baseSubject)
          ? `${baseSubject} stage`
          : baseSubject;
      const isDeed = s.scope === 'SECTION' && s.sectionCode === DEED_SECTION;
      const authorityLabel = s.isPicMarketing ? 'PIC Marketing' : s.authorityName;
      const payload = {
        applicationId: text.applicationId,
        deedId: isDeed ? s.subjectId : null,
        type: 'WORKFLOW_ACTION',
        title: `Waiting for your approval: ${subject} · level ${s.sortOrder}`,
        message: `${text.company ? `${text.company} · ` : ''}${subject} · level ${s.sortOrder} needs your approval (${authorityLabel}) · submitted by ${submittedBy}`,
        actionUrl: pendingActionUrl(s),
      };
      if (s.isPicMarketing) {
        if (s.approverUserId) await notifyUsers([s.approverUserId], actorRef, payload).catch(() => {});
      } else {
        await notifyHolders([s.authorityName], actorRef, payload);
      }
    }
  }

  /* ---------- read ---------- */

  /** The state of an application, from its rounds. `conn` is optional so a hook can read inside its transaction. */
  async stateFor(applicationId: string, workflowFreezeId: string, conn: Conn = this.db.pool): Promise<ApprovalState> {
    const [templates, steps, [stages], [progress], [docs], [deeds]] = await Promise.all([
      this.repo.templatesOf(workflowFreezeId, conn),
      this.repo.stepsOf(applicationId, conn),
      conn.query<any[]>(`SELECT code FROM ${CRM.frozenWorkflowStages} WHERE workflow_freeze_id=?`, [workflowFreezeId]),
      conn.query<any[]>(`SELECT stage_code FROM ${CRM.applicationStageProgress} WHERE application_id=? AND submitted_at IS NOT NULL`, [applicationId]),
      conn.query<any[]>(
        `SELECT c.id,c.stage_code,c.document_code,
                (SELECT COUNT(*) FROM ${CRM.applicationDocumentFiles} f WHERE f.checklist_id=c.id AND f.deleted_at IS NULL AND f.is_active=1) AS n
         FROM ${CRM.applicationDocumentChecklists} c WHERE c.application_id=? AND c.document_code IS NOT NULL`,
        [applicationId],
      ),
      conn.query<any[]>(`SELECT id FROM ${CRM.fapLegalDeeds} WHERE application_id=? AND deleted_at IS NULL`, [applicationId]),
    ]);
    return stateOf({
      templates,
      steps,
      stageCodes: stages.map((r: any) => r.code),
      submittedStageCodes: new Set(progress.map((r: any) => r.stage_code)),
      documents: docs.map((r: any) => ({checklistId: r.id, stageCode: r.stage_code, documentCode: r.document_code, fileCount: Number(r.n)})),
      rows: deeds.map((r: any) => ({sectionCode: DEED_SECTION, subjectId: r.id})),
    });
  }

  /** The state of many applications at once (the list): a handful of queries, not a handful per application. */
  async statesFor(apps: {id: string; workflow_freeze_id: string}[]): Promise<Map<string, ApprovalState>> {
    const out = new Map<string, ApprovalState>();
    if (!apps.length) return out;
    const ids = apps.map(a => a.id);
    const codes = [...new Set(apps.map(a => a.workflow_freeze_id))];
    const marks = (n: number) => Array(n).fill('?').join(',');
    const [steps, [stages], [progress], [docs], [deeds]] = await Promise.all([
      this.repo.stepsOfMany(ids),
      this.db.pool.query<any[]>(`SELECT code,workflow_freeze_id FROM ${CRM.frozenWorkflowStages} WHERE workflow_freeze_id IN (${marks(codes.length)})`, codes),
      this.db.pool.query<any[]>(`SELECT application_id,stage_code FROM ${CRM.applicationStageProgress} WHERE submitted_at IS NOT NULL AND application_id IN (${marks(ids.length)})`, ids),
      this.db.pool.query<any[]>(
        `SELECT c.application_id,c.id,c.stage_code,c.document_code,
                (SELECT COUNT(*) FROM ${CRM.applicationDocumentFiles} f WHERE f.checklist_id=c.id AND f.deleted_at IS NULL AND f.is_active=1) AS n
         FROM ${CRM.applicationDocumentChecklists} c WHERE c.document_code IS NOT NULL AND c.application_id IN (${marks(ids.length)})`,
        ids,
      ),
      this.db.pool.query<any[]>(`SELECT id,application_id FROM ${CRM.fapLegalDeeds} WHERE deleted_at IS NULL AND application_id IN (${marks(ids.length)})`, ids),
    ]);
    const templates = new Map<string, TemplateStep[]>();
    for (const code of codes) templates.set(code, await this.repo.templatesOf(code));
    // grouped once: a filter over every row for every application is quadratic
    const group = <T, K>(list: T[], key: (x: T) => K) => {
      const map = new Map<K, T[]>();
      for (const x of list) map.set(key(x), [...(map.get(key(x)) ?? []), x]);
      return map;
    };
    const stepsOf = group(steps, s => s.applicationId);
    const stagesOf = group(stages as any[], r => r.workflow_freeze_id as string);
    const progressOf = group(progress as any[], r => r.application_id as string);
    const docsOf = group(docs as any[], r => r.application_id as string);
    const deedsOf = group(deeds as any[], r => r.application_id as string);
    for (const a of apps)
      out.set(
        a.id,
        stateOf({
          templates: templates.get(a.workflow_freeze_id) || [],
          steps: stepsOf.get(a.id) ?? [],
          stageCodes: (stagesOf.get(a.workflow_freeze_id) ?? []).map((r: any) => r.code),
          submittedStageCodes: new Set((progressOf.get(a.id) ?? []).map((r: any) => r.stage_code)),
          documents: (docsOf.get(a.id) ?? []).map((r: any) => ({checklistId: r.id, stageCode: r.stage_code, documentCode: r.document_code, fileCount: Number(r.n)})),
          rows: (deedsOf.get(a.id) ?? []).map((r: any) => ({sectionCode: DEED_SECTION, subjectId: r.id})),
        }),
      );
    return out;
  }

  /** What the application screen shows: the state, the newest round of every scope with who can act, and the older rounds as history. */
  async view(applicationId: string, workflowFreezeId: string, actor?: Actor, labelOf?: (s: ScopeRef) => string, groupStagesOf?: (groupCode: string) => string[]) {
    const steps = await this.repo.stepsOf(applicationId);
    // one step, one decision: the decisions of the screen are the decision columns of the steps
    const decisions: Decision[] = steps
      .filter(s => s.decision && s.decidedByUserId !== null && s.decidedAt)
      .map(s => ({id: s.id, stepId: s.id, userId: s.decidedByUserId as number, decision: s.decision as 'APPROVED' | 'REJECTED', remarks: s.decisionRemarks, decidedAt: s.decidedAt as Date, via: (s.decidedVia ?? 'WEB') as 'WEB' | 'LARK'}));
    const names = await this.users.names([...decisions.map(d => d.userId), ...steps.flatMap(s => (s.createdBy === null ? [] : [s.createdBy]))]);
    const state = await this.stateFor(applicationId, workflowFreezeId);
    const byStep = new Map<string, Decision[]>();
    for (const d of decisions) byStep.set(d.stepId, [...(byStep.get(d.stepId) || []), d]);
    const latest = latestRounds(steps);
    const latestIds = new Set([...latest.values()].flat().map(s => s.id));
    const isReopened = (s: AppStep) => s.status === 'REJECTED' && s.decision === 'APPROVED';
    const labelFor = (s: AppStep) =>
      labelOf ? labelOf({type: s.scope, groupCode: s.groupCode, stageCode: s.stageCode, documentCode: s.documentCode, checklistId: s.checklistId, sectionCode: s.sectionCode, subjectId: s.subjectId}) : '';
    // The rejection that opened a step again: the last rejection of its stage or group between its approval and the moment it was opened.
    const causeOf = (s: AppStep) => {
      const at = (t: Date | null) => (t ? new Date(t).getTime() : 0);
      const covers = (r: AppStep) =>
        (r.scope === 'GROUP' && !!s.stageCode && !!groupStagesOf?.(r.groupCode ?? '').includes(s.stageCode)) ||
        (r.scope === 'STAGE' && s.scope !== 'STAGE' && r.stageCode === s.stageCode);
      const cause = steps
        .filter(r => r.decision === 'REJECTED' && covers(r) && at(r.decidedAt) >= at(s.decidedAt) && at(r.decidedAt) <= at(s.updatedAt))
        .sort((a, b) => at(b.decidedAt) - at(a.decidedAt))[0];
      if (!cause) return null;
      return {scope: cause.scope, name: labelFor(cause), by: names.get(cause.decidedByUserId as number) ?? `User ${cause.decidedByUserId}`, remarks: cause.decisionRemarks, decidedAt: cause.decidedAt};
    };
    const stepView = (s: AppStep, locked: boolean) => {
      const ds = byStep.get(s.id) || [];
      return {
        id: s.id,
        code: s.code,
        name: s.name,
        status: s.status,
        /** A step the group's rejection opened again: it is REJECTED, but nobody rejected it (its decision is still the APPROVED it got before). */
        reopened: isReopened(s),
        reopenedBy: isReopened(s) ? causeOf(s) : null,
        authorityName: s.authorityName,
        sortOrder: s.sortOrder,
        startedAt: s.startedAt,
        completedAt: s.completedAt,
        canAct: !locked && !!actor && s.status === 'PENDING' && canActOn(actor, s) && !ds.some(d => d.userId === actor.portalUserId),
        /** Only the administrator's right: the step does not ask this person. */
        asAdmin: !!actor && !isAsked(actor, s),
        decisions: ds.map(d => ({by: names.get(d.userId) ?? `User ${d.userId}`, decision: d.decision, remarks: d.remarks, decidedAt: d.decidedAt, via: d.via})),
      };
    };
    const scopeView = (list: AppStep[], isCurrent = false) => {
      // only a part somebody still has to decide waits for what is below: not one that is approved, returned or opened again
      const lower = isCurrent && list.some(x => OPEN.includes(x.status)) ? lowerOpen(steps, list[0], groupStagesOf?.(list[0].groupCode ?? '') ?? []) : 0;
      return {
      /** How many things below (deeds and documents under a stage, stages under a group) still have to be approved before this one is shown to its approvers. */
      lockedBy: lower,
      locked: lower > 0,
      scope: list[0].scope,
      scopeName: labelFor(list[0]),
      checklistId: list[0].checklistId,
      sectionCode: list[0].sectionCode,
      subjectId: list[0].subjectId,
      stageCode: list[0].stageCode,
      groupCode: list[0].groupCode,
      documentCode: list[0].documentCode,
      roundNo: list[0].roundNo,
      /** Who asked for this round. */
      startedBy: (list[0].createdBy === null ? null : names.get(list[0].createdBy)) ?? null,
      steps: list.map(s => stepView(s, lower > 0)),
      };
    };
    const old = new Map<string, AppStep[]>();
    for (const s of steps) if (!latestIds.has(s.id)) old.set(`${scopeKey(s)}#${s.roundNo}`, [...(old.get(`${scopeKey(s)}#${s.roundNo}`) || []), s]);
    const current = [...latest.values()].map(l => scopeView(l, true));
    return {
      state,
      stateName: STATE_NAME[state],
      current,
      history: [...old.values()].map(l => scopeView(l)),
      /** True when the signed-in person has something to approve or reject on this application. */
      actionable: current.some(c => c.steps.some(s => s.canAct)),
      /** True when a step waits for this person themself (not only because an administrator may decide it). */
      myTurn: current.some(c => c.steps.some(s => s.canAct && !s.asAdmin)),
      /** True for the administrator and for whoever holds the authority of a step of this application (any round): they get the Approvals tab. The screen never compares authority names itself. */
      involved: !!actor && (isAdmin(actor) || steps.some(s => canActOn(actor, s))),
    };
  }

  /** What waits for this person: PENDING steps of the authorities they hold (administrators: every pending step). */
  async inbox(actor: Actor) {
    if (isAdmin(actor)) {
      const [rows] = await this.db.pool.query<any[]>(
        `SELECT s.application_id,s.id,s.name,s.authority_name FROM ${CRM.applicationApprovalSteps} s
         JOIN ${CRM.applications} a ON a.id=s.application_id AND a.deleted_at IS NULL
         WHERE s.status='PENDING' ORDER BY s.started_at`,
      );
      return rows.map(r => ({applicationId: r.application_id, stepId: r.id, name: r.name, authorityName: r.authority_name}));
    }
    return this.repo.pendingFor(actor.authorities || [], Number.isInteger(actor.portalUserId) ? Number(actor.portalUserId) : null);
  }

  /**
   * Live approval notifications linked to the actor's authorities (or PIC Marketing assignment).
   * When `includeAllForAdmin` is true for Super Admin, returns all unlocked PENDING steps across all applications
   * annotated with `targetRecipient` (who the approval is currently aimed at).
   */
  async liveApprovalNotifications(actor: Actor, authorities: string[], opts: {includeAllForAdmin?: boolean} = {}) {
    const userId = Number.isInteger(actor?.portalUserId) ? Number(actor.portalUserId) : null;
    if (!userId) return [];
    const adminView = Boolean(opts.includeAllForAdmin && isAdmin(actor));
    const candidates = adminView ? await this.repo.allPendingSteps() : await this.repo.pendingStepsFor(authorities, userId);
    if (!candidates.length) return [];

    const appIds = [...new Set(candidates.map(s => s.applicationId))];
    const freezeIds = [...new Set(candidates.map(s => s.workflowFreezeId).filter(Boolean))];
    const checklistIds = [...new Set(candidates.map(s => s.checklistId).filter((x): x is string => !!x))];
    const deedIds = [...new Set(candidates.filter(s => s.scope === 'SECTION' && s.sectionCode === DEED_SECTION && !!s.subjectId).map(s => s.subjectId as string))];
    const sectionCodes = [...new Set(candidates.filter(s => s.scope === 'SECTION' && !!s.sectionCode).map(s => s.sectionCode as string))];
    const lookupUserIds = [
      ...candidates.map(s => s.createdBy).filter((x): x is number => x !== null),
      ...(adminView ? candidates.filter(s => s.isPicMarketing && s.approverUserId !== null).map(s => s.approverUserId as number) : []),
    ];
    const authorityNames = adminView
      ? [...new Set(candidates.filter(s => !s.isPicMarketing).map(s => s.authorityName).filter(Boolean))]
      : [];
    const marks = (n: number) => Array(n).fill('?').join(',');

    const [allSteps, [appRows], [stageRows], [groupRows], [docRows], [deedRows], [sectionRows], names, holderMap] = await Promise.all([
      this.repo.stepsOfMany(appIds),
      this.db.pool.query<any[]>(
        `SELECT a.id, a.application_number, a.workflow_freeze_id, a.created_at, a.updated_at,
                COALESCE(NULLIF(TRIM(p.company_name), ''), a.application_number, 'Untitled') AS company_name
         FROM ${CRM.applications} a
         LEFT JOIN ${CRM.fapApplicationProfiles} p ON p.application_id=a.id
         WHERE a.id IN (${marks(appIds.length)}) AND a.deleted_at IS NULL`,
        appIds,
      ),
      freezeIds.length
        ? this.db.pool.query<any[]>(
            `SELECT workflow_freeze_id, code, group_code, name FROM ${CRM.frozenWorkflowStages} WHERE workflow_freeze_id IN (${marks(freezeIds.length)})`,
            freezeIds,
          )
        : Promise.resolve([[]] as any[]),
      freezeIds.length
        ? this.db.pool.query<any[]>(
            `SELECT workflow_freeze_id, code, name FROM ${CRM.frozenWorkflowStageGroups} WHERE workflow_freeze_id IN (${marks(freezeIds.length)})`,
            freezeIds,
          )
        : Promise.resolve([[]] as any[]),
      checklistIds.length
        ? this.db.pool.query<any[]>(
            `SELECT c.id, COALESCE(t.name, o.custom_name, c.document_code) AS name
             FROM ${CRM.applicationDocumentChecklists} c
             LEFT JOIN ${CRM.masterDocumentTypes} t ON t.id=c.document_type_id
             LEFT JOIN ${CRM.applicationDocumentOverrides} o ON o.id=c.override_id
             WHERE c.id IN (${marks(checklistIds.length)})`,
            checklistIds,
          )
        : Promise.resolve([[]] as any[]),
      deedIds.length
        ? this.db.pool.query<any[]>(`SELECT id, deed_number FROM ${CRM.fapLegalDeeds} WHERE id IN (${marks(deedIds.length)}) AND deleted_at IS NULL`, deedIds)
        : Promise.resolve([[]] as any[]),
      sectionCodes.length
        ? this.db.pool.query<any[]>(`SELECT code, name FROM ${CRM.masterFormSections} WHERE code IN (${marks(sectionCodes.length)})`, sectionCodes)
        : Promise.resolve([[]] as any[]),
      this.users.names(lookupUserIds),
      adminView ? this.users.holderNamesByAuthority(authorityNames) : Promise.resolve(new Map<string, string[]>()),
    ]);

    const stepsByApp = new Map<string, AppStep[]>();
    for (const s of allSteps) stepsByApp.set(s.applicationId, [...(stepsByApp.get(s.applicationId) ?? []), s]);

    const appById = new Map<string, any>(appRows.map((r: any) => [r.id, r]));
    const stageNameMap = new Map<string, string>();
    const groupStagesMap = new Map<string, string[]>();
    for (const r of stageRows as any[]) {
      stageNameMap.set(`${r.workflow_freeze_id}:${r.code}`, r.name);
      if (r.group_code) {
        const gk = `${r.workflow_freeze_id}:${r.group_code}`;
        groupStagesMap.set(gk, [...(groupStagesMap.get(gk) ?? []), r.code]);
      }
    }
    const groupNameMap = new Map<string, string>((groupRows as any[]).map(r => [`${r.workflow_freeze_id}:${r.code}`, r.name]));
    const docNameMap = new Map<string, string>((docRows as any[]).map(r => [r.id, r.name]));
    const deedNameMap = new Map<string, string>((deedRows as any[]).map(r => [r.id, r.deed_number ? `Deed ${r.deed_number}` : 'Deed']));
    const sectionNameMap = new Map<string, string>((sectionRows as any[]).map(r => [r.code, r.name]));
    const roleAuthorities = new Set(authorities);

    const out: any[] = [];
    for (const s of candidates) {
      if (s.decidedByUserId !== null && s.decidedByUserId === userId) continue;
      const app = appById.get(s.applicationId);
      if (!app) continue;
      const groupStages = s.groupCode ? groupStagesMap.get(`${s.workflowFreezeId}:${s.groupCode}`) ?? [] : [];
      if (lowerOpen(stepsByApp.get(s.applicationId) ?? [], s, groupStages) > 0) continue;

      const isDeed = s.scope === 'SECTION' && s.sectionCode === DEED_SECTION;
      let subject = s.name.replace(/,\s*level\s+\d+$/i, '').replace(/\s*·\s*level\s+\d+$/i, '').trim();
      if (s.scope === 'GROUP' && s.groupCode) {
        subject = groupNameMap.get(`${s.workflowFreezeId}:${s.groupCode}`) || subject || s.groupCode;
      } else if (s.scope === 'STAGE' && s.stageCode) {
        const stageName = stageNameMap.get(`${s.workflowFreezeId}:${s.stageCode}`) || s.stageCode;
        subject = /\bstage$/i.test(stageName) ? stageName : `${stageName} stage`;
      } else if (s.scope === 'DOCUMENT') {
        subject = (s.checklistId ? docNameMap.get(s.checklistId) : null) || s.documentCode || subject || 'Document';
      } else if (s.scope === 'SECTION') {
        subject = isDeed && s.subjectId
          ? deedNameMap.get(s.subjectId) || 'Deed'
          : (s.sectionCode ? sectionNameMap.get(s.sectionCode) : null) || subject || s.sectionCode || 'Section';
      }

      const authorityLabel = s.isPicMarketing ? 'PIC Marketing' : s.authorityName;
      const submittedBy = s.createdBy !== null ? names.get(s.createdBy) ?? null : null;
      const companyName = String(app.company_name || '');
      const actionUrl = pendingActionUrl(s);
      const detailParts = [
        companyName,
        `Level ${s.sortOrder}`,
        authorityLabel,
        submittedBy ? `submitted by ${submittedBy}` : '',
      ].filter(Boolean);

      let targetRecipient: string | null = null;
      const isPersonalTurn = s.isPicMarketing ? s.approverUserId === userId : roleAuthorities.has(s.authorityName);
      if (adminView) {
        if (s.isPicMarketing) {
          targetRecipient = s.approverUserId
            ? names.get(s.approverUserId) ?? `User #${s.approverUserId}`
            : 'PIC Marketing (unassigned)';
        } else {
          const holders = holderMap.get(s.authorityName) ?? [];
          targetRecipient = holders.length
            ? holders.length > 3
              ? `${holders.slice(0, 3).join(', ')} +${holders.length - 3} more`
              : holders.join(', ')
            : `No active user (${authorityLabel})`;
        }
      }

      out.push({
        id: `approval:${s.id}`,
        applicationId: s.applicationId,
        applicationNumber: app.application_number ?? null,
        deedId: isDeed ? s.subjectId : null,
        type: 'WORKFLOW_ACTION',
        companyName,
        authorityName: authorityLabel,
        targetRecipient,
        scopeType: s.scope,
        stageCode: s.stageCode,
        documentCode: s.documentCode,
        levelNo: s.sortOrder,
        isLiveAction: true,
        title: `${subject} · level ${s.sortOrder} is waiting for ${isPersonalTurn ? 'your approval' : 'approval'}`,
        message: detailParts.join(' · '),
        actionUrl,
        isRead: false,
        readAt: null,
        createdAt: s.startedAt ?? s.updatedAt ?? app.updated_at ?? app.created_at,
      });
    }
    return out;
  }
}

