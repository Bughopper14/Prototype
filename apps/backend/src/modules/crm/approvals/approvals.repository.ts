import crypto from 'node:crypto';
import {Injectable} from '@nestjs/common';
import type {PoolConnection} from 'mysql2/promise';
import {CrmDatabase} from '../../../core/db/crm-database';
import {CRM} from '../../../core/db/crm-tables';
import {type UserId} from '../../../core/db/user-id';

type Conn = Pick<PoolConnection, 'query' | 'execute'>;

export type ApprovalScope = 'GROUP' | 'STAGE' | 'DOCUMENT' | 'SECTION';
export type StepStatus = 'WAITING' | 'PENDING' | 'APPROVED' | 'REJECTED' | 'CANCELLED';

/**
 * What a round of approval is about: a group, a stage, one document of the application, or a section. A section of a stage is approved
 * once, or once per row when the section is repeating (the deeds): then `subjectId` is the id of the row. A place of the workflow is named by its CODE:
 * a GROUP by groupCode, a STAGE by stageCode, a SECTION by stageCode + sectionCode, a DOCUMENT by its checklist row (checklistId) and the stageCode + documentCode of the workflow document.
 */
export type ScopeRef = {
  type: ApprovalScope;
  groupCode?: string | null;
  stageCode?: string | null;
  documentCode?: string | null;
  checklistId?: string | null;
  sectionCode?: string | null;
  subjectId?: string | null;
};

export type TemplateStep = {
  id: string;
  workflowFreezeId: string;
  code: string;
  name: string;
  scope: ApprovalScope;
  groupCode: string | null;
  stageCode: string | null;
  documentCode: string | null;
  sectionCode: string | null;
  /** The master approval the workflow points at, and the level (sortOrder) of this step in it. Levels with the same number run in parallel. */
  approvalCode: string;
  sortOrder: number;
  authorityName: string;
  /** The level is approved by the PIC Marketing of the application instead of by an authority. */
  isPicMarketing: boolean;
};

export type AppStep = {
  id: string;
  applicationId: string;
  workflowFreezeId: string;
  roundNo: number;
  code: string;
  name: string;
  scope: ApprovalScope;
  checklistId: string | null;
  sectionCode: string | null;
  subjectId: string | null;
  stageCode: string | null;
  groupCode: string | null;
  documentCode: string | null;
  sortOrder: number;
  authorityName: string;
  isPicMarketing: boolean;
  /** The user who must approve a PIC Marketing step (the application's PIC when the round started). */
  approverUserId: number | null;
  status: StepStatus;
  startedAt: Date | null;
  completedAt: Date | null;
  /** The decision that closed the step (one step, one decision): who, when, from where, and the remarks. Never overwritten, not even when the step is opened again. */
  decision: 'APPROVED' | 'REJECTED' | null;
  decidedByUserId: number | null;
  decidedAt: Date | null;
  decidedVia: 'WEB' | 'LARK' | null;
  decisionRemarks: string | null;
  /** The user who asked for the round this step belongs to. */
  createdBy: number | null;
  /** Last change of the row. On a step that was opened again this is the moment it was opened. */
  updatedAt: Date | null;
};

/** The decision of a step as the approval screen shows it. */
export type Decision = {id: string; stepId: string; userId: number; decision: 'APPROVED' | 'REJECTED'; remarks: string | null; decidedAt: Date; via: 'WEB' | 'LARK'};

/** One row of an assignment joined with a level of its master approval: that level is one step of the template. */
const template = (r: any): TemplateStep => ({
  id: `${r.id}:${r.level_no}:${r.authority_name}`,
  workflowFreezeId: r.workflow_freeze_id,
  code: `${r.code}-${r.level_no}-${String(r.authority_name).replace(/[^A-Za-z0-9]+/g, '-')}`.slice(0, 120),
  name: `${r.approval_name}, level ${r.level_no}`,
  scope: r.scope_type,
  groupCode: r.group_code,
  stageCode: r.stage_code,
  documentCode: r.document_code,
  sectionCode: r.section_code ?? null,
  approvalCode: r.approval_code,
  sortOrder: Number(r.level_no),
  authorityName: r.authority_name,
  isPicMarketing: !!r.is_pic_marketing,
});

const step = (r: any): AppStep => ({
  id: r.id,
  applicationId: r.application_id,
  workflowFreezeId: r.workflow_freeze_id,
  roundNo: Number(r.round_no),
  code: r.code,
  name: r.name,
  scope: r.scope_type,
  checklistId: r.document_checklist_id,
  sectionCode: r.section_code ?? null,
  subjectId: r.subject_id ?? null,
  stageCode: r.stage_code ?? null,
  groupCode: r.group_code ?? null,
  documentCode: r.document_code ?? null,
  sortOrder: Number(r.sort_order),
  authorityName: r.authority_name,
  isPicMarketing: !!r.is_pic_marketing,
  approverUserId: r.approver_user_id === null || r.approver_user_id === undefined ? null : Number(r.approver_user_id),
  status: r.status,
  startedAt: r.started_at,
  completedAt: r.completed_at,
  decision: r.decision ?? null,
  decidedByUserId: r.decided_by_user_id === null || r.decided_by_user_id === undefined ? null : Number(r.decided_by_user_id),
  decidedAt: r.decided_at ?? null,
  decidedVia: r.decided_via ?? null,
  decisionRemarks: r.decision_remarks ?? null,
  updatedAt: r.updated_at ?? null,
  createdBy: r.created_by === null || r.created_by === undefined ? null : Number(r.created_by),
});

/** The scope of a row as a SQL condition: only the columns that name this kind of place are compared (NULL-safe). */
const scopeWhere = (s: ScopeRef): {sql: string; args: (string | null)[]} => {
  if (s.type === 'GROUP') return {sql: 'scope_type=? AND group_code <=> ?', args: [s.type, s.groupCode ?? null]};
  if (s.type === 'STAGE') return {sql: 'scope_type=? AND stage_code <=> ?', args: [s.type, s.stageCode ?? null]};
  if (s.type === 'SECTION')
    return {sql: 'scope_type=? AND stage_code <=> ? AND section_code <=> ? AND subject_id <=> ?', args: [s.type, s.stageCode ?? null, s.sectionCode ?? null, s.subjectId ?? null]};
  return {sql: 'scope_type=? AND document_checklist_id <=> ?', args: [s.type, s.checklistId ?? null]};
};

/** Approval steps of a workflow (the template) and the rounds of an application, each step with the decision that closed it. CRM tables only. */
/** A step about a row (a deed) that was deleted no longer counts: its round must not hold the stage or the application back. */
const ALIVE_SUBJECT = `NOT EXISTS (SELECT 1 FROM ${CRM.fapLegalDeeds} d WHERE d.id=s.subject_id AND d.deleted_at IS NOT NULL)`;

@Injectable()
export class ApprovalsRepository {
  constructor(private readonly db: CrmDatabase) {}

  /* ---------- the template: the approvals a workflow points at (assignments) and their levels (master approval) ---------- */

  private readonly templateSelect = `SELECT a.id,a.workflow_freeze_id AS workflow_freeze_id,a.code,a.scope_type,a.group_code,a.stage_code,
            a.document_code,a.section_code,a.approval_code,ap.name AS approval_name,l.level_no,COALESCE(l.authority_name,'PIC Marketing') AS authority_name,l.is_pic_marketing
     FROM ${CRM.frozenWorkflowApprovalAssignments} a
     JOIN ${CRM.frozenApprovals} ap ON ap.id=a.approval_freeze_id
     JOIN ${CRM.frozenApprovalLevels} l ON l.approval_freeze_id=a.approval_freeze_id`;

  async templatesOf(workflowFreezeId: string, conn: Conn = this.db.pool): Promise<TemplateStep[]> {
    const [rows] = await conn.execute<any[]>(
      `${this.templateSelect} WHERE a.workflow_freeze_id=? ORDER BY a.scope_type,a.code,l.level_no,l.is_pic_marketing,l.authority_name`,
      [workflowFreezeId],
    );
    return rows.map(template);
  }

  /** The steps a scope has in the workflow, in running order. For a document the scope names the workflow document (stageCode + documentCode). */
  async templatesForScope(conn: Conn, workflowFreezeId: string, scope: ScopeRef): Promise<TemplateStep[]> {
    const where =
      scope.type === 'GROUP'
        ? ['a.group_code=?', [scope.groupCode ?? null]]
        : scope.type === 'STAGE'
          ? ['a.stage_code=?', [scope.stageCode ?? null]]
          : scope.type === 'SECTION'
            ? ['a.stage_code=? AND a.section_code=?', [scope.stageCode ?? null, scope.sectionCode ?? null]]
            : ['a.stage_code=? AND a.document_code=?', [scope.stageCode ?? null, scope.documentCode ?? null]];
    const [rows] = await conn.execute<any[]>(
      `${this.templateSelect} WHERE a.workflow_freeze_id=? AND a.scope_type=? AND ${where[0]} ORDER BY l.level_no,l.is_pic_marketing,l.authority_name`,
      [workflowFreezeId, scope.type, ...(where[1] as (string | null)[])],
    );
    return rows.map(template);
  }

  /* ---------- the rounds of an application (crm_application_approval_steps) ---------- */

  async stepsOf(applicationId: string, conn: Conn = this.db.pool): Promise<AppStep[]> {
    const [rows] = await conn.execute<any[]>(
      `SELECT s.* FROM ${CRM.applicationApprovalSteps} s WHERE s.application_id=? AND ${ALIVE_SUBJECT} ORDER BY s.round_no,s.sort_order,s.code`,
      [applicationId],
    );
    return rows.map(step);
  }

  async stepsOfMany(applicationIds: string[], conn: Conn = this.db.pool): Promise<AppStep[]> {
    if (!applicationIds.length) return [];
    const [rows] = await conn.query<any[]>(
      `SELECT s.* FROM ${CRM.applicationApprovalSteps} s WHERE s.application_id IN (${applicationIds.map(() => '?').join(',')}) AND ${ALIVE_SUBJECT} ORDER BY s.round_no,s.sort_order,s.code`,
      applicationIds,
    );
    return rows.map(step);
  }

  async stepOf(conn: Conn, applicationId: string, stepId: string, forUpdate = false): Promise<AppStep | null> {
    const [rows] = await conn.execute<any[]>(
      `SELECT * FROM ${CRM.applicationApprovalSteps} WHERE id=? AND application_id=?${forUpdate ? ' FOR UPDATE' : ''}`,
      [stepId, applicationId],
    );
    return rows[0] ? step(rows[0]) : null;
  }

  /** The steps of one round of one scope. */
  async roundOf(conn: Conn, applicationId: string, scope: ScopeRef, roundNo: number): Promise<AppStep[]> {
    const w = scopeWhere(scope);
    const [rows] = await conn.execute<any[]>(
      `SELECT * FROM ${CRM.applicationApprovalSteps} WHERE application_id=? AND round_no=? AND ${w.sql} ORDER BY sort_order,code`,
      [applicationId, roundNo, ...w.args],
    );
    return rows.map(step);
  }

  async lastRoundNo(conn: Conn, applicationId: string, scope: ScopeRef): Promise<number> {
    const w = scopeWhere(scope);
    const [rows] = await conn.execute<any[]>(
      `SELECT COALESCE(MAX(round_no),0) AS n FROM ${CRM.applicationApprovalSteps} WHERE application_id=? AND ${w.sql}`,
      [applicationId, ...w.args],
    );
    return Number(rows[0].n);
  }

  async insertRound(
    conn: Conn,
    applicationId: string,
    roundNo: number,
    scope: ScopeRef,
    steps: {template: TemplateStep; status: StepStatus}[],
    by: UserId,
    picUserId: number | null = null,
  ): Promise<AppStep[]> {
    const out: AppStep[] = [];
    for (const {template: t, status} of steps) {
      const id = crypto.randomUUID();
      await conn.execute(
        `INSERT INTO ${CRM.applicationApprovalSteps}
           (id,application_id,workflow_freeze_id,round_no,code,name,scope_type,document_checklist_id,section_code,subject_id,group_code,stage_code,document_code,
            sort_order,authority_name,is_pic_marketing,approver_user_id,status,started_at,created_by)
         VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,${status === 'PENDING' ? 'CURRENT_TIMESTAMP(3)' : 'NULL'},?)`,
        [id, applicationId, t.workflowFreezeId, roundNo, t.code, t.name, scope.type, scope.checklistId ?? null, scope.sectionCode ?? null, scope.subjectId ?? null, t.groupCode, t.stageCode, t.documentCode, t.sortOrder, t.authorityName, +t.isPicMarketing, t.isPicMarketing ? picUserId : null, status, by],
      );
    }
    for (const s of await this.roundOf(conn, applicationId, scope, roundNo)) out.push(s);
    return out;
  }

  async setStatus(conn: Conn, ids: string[], status: StepStatus, by: UserId) {
    if (!ids.length) return;
    const stamps = status === 'PENDING' ? ',started_at=CURRENT_TIMESTAMP(3)' : ['APPROVED', 'REJECTED', 'CANCELLED'].includes(status) ? ',completed_at=CURRENT_TIMESTAMP(3)' : '';
    await conn.execute(`UPDATE ${CRM.applicationApprovalSteps} SET status=?${stamps},updated_by=? WHERE id IN (${ids.map(() => '?').join(',')})`, [status, by, ...ids]);
  }

  /* ---------- the decision of a step (columns of crm_application_approval_steps) ---------- */

  /** A step is closed by ONE decision: its status becomes the decision, and who / when / from where / why are kept on the step. */
  async recordDecision(conn: Conn, stepId: string, d: {userId: number; decision: 'APPROVED' | 'REJECTED'; remarks: string | null; via: 'WEB' | 'LARK'}, by: UserId) {
    await conn.execute(
      `UPDATE ${CRM.applicationApprovalSteps}
       SET status=?,completed_at=CURRENT_TIMESTAMP(3),decision=?,decided_by_user_id=?,decided_at=CURRENT_TIMESTAMP(3),decided_via=?,decision_remarks=?,updated_by=? WHERE id=?`,
      [d.decision, d.decision, d.userId, d.via, d.remarks, by, stepId],
    );
  }

  /** Steps that were approved and are opened again because their group was rejected: only the status changes, the decision and its time stay as they were. */
  async reopen(conn: Conn, ids: string[]) {
    if (!ids.length) return;
    await conn.execute(`UPDATE ${CRM.applicationApprovalSteps} SET status='REJECTED' WHERE id IN (${ids.map(() => '?').join(',')})`, ids);
  }

  /** Steps that wait (PENDING) for any of the authorities, across applications: what a person has to act on. */
  async pendingFor(authorityNames: string[], userId: number | null = null, conn: Conn = this.db.pool): Promise<{applicationId: string; stepId: string; name: string; authorityName: string}[]> {
    const marks = authorityNames.map(() => '?').join(',');
    const [rows] = await conn.query<any[]>(
      `SELECT s.application_id,s.id,s.name,s.authority_name FROM ${CRM.applicationApprovalSteps} s
       JOIN ${CRM.applications} a ON a.id=s.application_id AND a.deleted_at IS NULL
       WHERE s.status='PENDING' AND ((s.is_pic_marketing=0${authorityNames.length ? ` AND s.authority_name IN (${marks})` : ' AND 1=0'}) OR (s.is_pic_marketing=1 AND s.approver_user_id <=> ?)) ORDER BY s.started_at`,
      [...authorityNames, userId],
    );
    return rows.map(r => ({applicationId: r.application_id, stepId: r.id, name: r.name, authorityName: r.authority_name}));
  }

  /** Full PENDING step rows awaiting the user's authority or PIC Marketing assignment across live applications. */
  async pendingStepsFor(authorityNames: string[], userId: number | null = null, conn: Conn = this.db.pool): Promise<AppStep[]> {
    const marks = authorityNames.map(() => '?').join(',');
    const [rows] = await conn.query<any[]>(
      `SELECT s.* FROM ${CRM.applicationApprovalSteps} s
       JOIN ${CRM.applications} a ON a.id=s.application_id AND a.deleted_at IS NULL
       WHERE s.status='PENDING' AND ${ALIVE_SUBJECT}
         AND ((s.is_pic_marketing=0${authorityNames.length ? ` AND s.authority_name IN (${marks})` : ' AND 1=0'})
              OR (s.is_pic_marketing=1 AND s.approver_user_id <=> ?))
       ORDER BY COALESCE(s.started_at, s.updated_at) DESC, s.id`,
      [...authorityNames, userId],
    );
    return rows.map(step);
  }

  /** All PENDING step rows across live applications (used for Super Admin overview). */
  async allPendingSteps(conn: Conn = this.db.pool): Promise<AppStep[]> {
    const [rows] = await conn.query<any[]>(
      `SELECT s.* FROM ${CRM.applicationApprovalSteps} s
       JOIN ${CRM.applications} a ON a.id=s.application_id AND a.deleted_at IS NULL
       WHERE s.status='PENDING' AND ${ALIVE_SUBJECT}
       ORDER BY COALESCE(s.started_at, s.updated_at) DESC, s.id`,
    );
    return rows.map(step);
  }
}
