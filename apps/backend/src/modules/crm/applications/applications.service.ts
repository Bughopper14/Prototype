import crypto from 'node:crypto';
import {Injectable} from '@nestjs/common';
import {approverLabel, approverList, businessToday, DEED_SECTION, deedMandatoryGaps, deedNoLabel, formatCompanyName, formatDeedMandatoryError, screenOfForm, COMPANY_NAME_FIELD, validateDateInputs, validateStakeholderCapitals, validateNumberInputs, COMPARISON_SECTION, COMPARISON_PROFILES, comparisonProfileOfDocument, comparisonProfileOfSection, type ComparisonProfile} from '@liugong/shared';
import {CrmDatabase} from '../../../core/db/crm-database';
import {CRM} from '../../../core/db/crm-tables';
import {Problem, ensure} from '../../../core/domain';
import {placeholders} from '../../../core/db/placeholders';
import {APPLICATION_NUMBER_LOCK, BUSINESS_TIME_ZONE, DEED_DOCUMENT, FAP_DOCUMENT, PA_DOCUMENT, fapNumberLock} from './constants';
import {ACTIVITY_ITEM, activityFeed, deedHistory, itemOfScope, logActivity, recordActivity} from '../activity/activity-log';
import {fieldChanges, formSnapshot, legalSnapshot, regionIds, withRegionNames} from '../activity/form-changes';
import {notifyUsers} from '../activity/notifications';
import type {Actor} from '../../../core/http/session-port';
import {
  actorHasApplicationAdminView,
  actorHasAuthority,
  assertCanViewApplication,
  filterVisibleApplications,
} from './application-visibility';
import {BusinessPartnersRepository} from '../customers/business-partners.repository';
import {comparisonState} from '../fap/comparison-state';
import {DocumentsRepository} from '../documents/documents.repository';
import {FapOcrRepository} from '../fap/fap-ocr.repository';
import {PaOcrRepository} from '../preanalysis/comparison/pa-ocr.repository';
import {PaScanTracker} from '../preanalysis/comparison/pa-scan-tracker';
import {FapFreezeRepository} from '../fap/fap-freeze.repository';
import {systemValues} from '../fap/fap-diff';
import {paDocumentSections} from '../preanalysis/comparison/pa-doc-fields';
import {ApplicationFreezeRepository} from '../freeze/application-freeze.repository';
import {PreAnalysisFreezeRepository} from '../preanalysis/pre-analysis-freeze.repository';
import {readPreAnalysisForm} from '../preanalysis/store/form-reader';
import {LegalRepository} from '../fap/legal/legal.repository';
import {FapSectionsRepository, proposalCardsAfterSave} from './repositories/fap-sections.repository';
import {FinancialStatementsRepository} from './repositories/financial-statements.repository';
import {NpwpPerusahaanRepository} from './repositories/npwp-perusahaan.repository';
import {ApplicationProfileRepository} from './repositories/application-profile.repository';
import {ApplicationsRepository} from './repositories/applications.repository';
import {MasterIdLookup} from './repositories/master-ids';
import {MktPicLookup} from './mkt-pic.lookup';
import {addedAfter, comparisonFileSubmittedInRounds, submittedFiles, withFileApproval, type Round} from './workflow/file-approval';
import {deedFrozen, lockDocument, type FapStage} from './workflow/file-locks';
import {checklistStatus} from './workflow/checklist-status';
import {evaluateMandatoryRules} from './workflow/mandatory-check';
import {calculateWeightedStageProgress} from './workflow/stage-progress';
import {groupsOf, stagesOf, WorkflowConfigRepository, type WorkflowConfig} from './workflow/workflow-config.repository';
import {ApprovalsService, latestRounds, lowerOpen, scopeApproved, STATE_NAME} from '../approvals/approvals.service';
import type {AppStep, ScopeRef, TemplateStep} from '../approvals/approvals.repository';
import {userId} from '../../../core/db/user-id';
import {changedRuleBreaks, listRuleGaps, newValueRuleBreak, type RuleGap} from './workflow/business-rule-check';
import {loadAttachedRules} from '../master-data/repositories/business-rules.repository';
import {userName, userNames} from '../../../core/db/user-names';

const by = (actor: Actor) => userId(actor);
const FAP_PROFILE = COMPARISON_PROFILES[0];
const PA_PROFILE = COMPARISON_PROFILES[1];

/** Label of the "no deed approved" blocker: the dedupe of the submit blockers compares it, so it is written once. */
const NO_DEED_APPROVED_LABEL = 'No deed is approved yet';

/**
 * A financing proposal that was only copied from the customer's earlier application is not FAP work: it counts once it was edited, that is when its
 * last change is at least this many seconds after the row was made.
 */
const PROPOSAL_EDITED_SECONDS = 3;

/** The table that holds the rows of each repeating section (is_repeating in crm_master_form_sections): one approval round per row. */
const REPEATING_ROWS: Record<string, string> = {[DEED_SECTION]: CRM.fapLegalDeeds};

/** The newest of some points in time, or null when none is set. */
function latestOf(times: (Date | string | null | undefined)[]): Date | null {
  const ms = times.filter(Boolean).map(t => new Date(t as Date | string).getTime());
  return ms.length ? new Date(Math.max(...ms)) : null;
}

/**
 * The files of a document that is approved through its parent (a stage, the deeds): the approval covers the files that were there when it was
 * given, so a file uploaded after it is not approved. `again` says there is such a file.
 */
function coveredByApproval(files: any[], approvedAt: Date | string | null) {
  const at = approvedAt ? new Date(approvedAt).getTime() : NaN;
  const covered = (f: any) => f.approvalStatus === 'APPROVED' || new Date(f.createdAt).getTime() <= at;
  return {
    again: files.some(f => !covered(f)),
    files: files.map(f => (f.approvalStatus !== 'APPROVED' && covered(f) ? {...f, approvalStatus: 'APPROVED', approvedAt} : f)),
  };
}

/** An approval step row read straight from the database or domain model, in the shape the approver labels take. */
const stepApprover = (r: {
  authority_name?: string | null;
  authorityName?: string | null;
  is_pic_marketing?: unknown;
  isPicMarketing?: unknown;
}) => ({
  authorityName: r.authority_name ?? r.authorityName,
  isPicMarketing: Boolean(
    r.is_pic_marketing !== undefined && r.is_pic_marketing !== null ? Number(r.is_pic_marketing) : r.isPicMarketing,
  ),
});

/** The steps of the newest round among these (all of one scope). */
const newestRound = (steps: AppStep[]): AppStep[] => {
  const last = Math.max(0, ...steps.map(s => s.roundNo));
  return steps.filter(s => s.roundNo === last);
};

/** The levels of an approval in running order: steps with the same order are one level and are named together. */
const approvalLevels = (steps: {sortOrder: number; authorityName: string; isPicMarketing: boolean}[]) =>
  [...new Set(steps.map(s => s.sortOrder))].sort((a, b) => a - b).map(sortOrder => ({sortOrder, names: approverList(steps.filter(s => s.sortOrder === sortOrder)).replace(/, /g, ' & ')}));

const shortDate = (value: Date | string) => {
  const d = new Date(value);
  const months = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
  return `${d.getDate()} ${months[d.getMonth()]} ${d.getFullYear()}`;
};

/** Who a submit now waits for, for the audit trail. */
const waitingOn = (steps: {authorityName: string; isPicMarketing: boolean}[]) => `Waiting on ${approverList(steps)}.`;

/** What somebody wrote with a submit or a decision, marked as their words: `Note: "..."`. Empty when nothing was written. */
const quoted = (label: string, text?: string | null) => {
  const plain = String(text || '')
    .replace(/<[^>]*>/g, ' ')
    .replace(/&nbsp;/gi, ' ')
    .replace(/\s+/g, ' ')
    .trim();
  return plain ? `${label}: "${plain}"` : '';
};

/**
 * Applications on the crm_liugong design: header (crm_applications), FAP profile and primary contact, the customer
 * golden record, and the approval of its stages. Each application points at a workflow (crm_applications.workflow_freeze_id) that says
 * which stages it has, which fields and documents each stage requires, and which approval steps a stage, a group or a document has
 * (modules/approvals). An application has no stored status: what it is comes from its approval rounds.
 */
@Injectable()
export class ApplicationsService {
  constructor(
    private readonly db: CrmDatabase,
    private readonly apps: ApplicationsRepository,
    private readonly profiles: ApplicationProfileRepository,
    private readonly partners: BusinessPartnersRepository,
    private readonly approvals: ApprovalsService,
    private readonly config: WorkflowConfigRepository,
    private readonly ids: MasterIdLookup,
    private readonly fap: FapSectionsRepository,
    private readonly statements: FinancialStatementsRepository,
    private readonly legalData: LegalRepository,
    private readonly documents: DocumentsRepository,
    private readonly fapOcr: FapOcrRepository,
    private readonly paOcr: PaOcrRepository,
    private readonly paScans: PaScanTracker,
    private readonly freezes: FapFreezeRepository,
    private readonly appFreeze: ApplicationFreezeRepository,
    private readonly paFreeze: PreAnalysisFreezeRepository,
    private readonly mktPics: MktPicLookup,
    private readonly npwpPerusahaan: NpwpPerusahaanRepository,
  ) {}

  /* ---------- stages ---------- */

  /** Marks the workflow stage(s) matching `screen` (or an explicit `stageCode`) as touched (`IN_PROGRESS`). */
  async touchScreenStage(
    conn: any,
    id: string,
    screen: 'FAP' | 'PRE_ANALYSIS' | 'DOCUMENTS',
    actor: Actor,
    stageCodeHint?: string,
  ) {
    const app = await this.apps.get(id, conn ?? this.db.pool);
    if (!app) return;
    const cfg = await this.config.load(app.workflow_freeze_id);
    const targets = stageCodeHint
      ? cfg.stages.filter(s => s.code === stageCodeHint)
      : cfg.stages.filter(s => screenOfForm(s.formCode) === screen);
    const execConn = conn ?? this.db.pool;
    for (const target of targets) {
      await this.apps.saveStageProgress(execConn, id, target.code, {touch: true}, actor);
    }
  }

  /** The stage the application is at: the first one not submitted yet (a submitted stage is locked), the last one when all are. */
  private viewStage(cfg: WorkflowConfig, progress: any[]) {
    return cfg.stages.find(s => !progress.some(p => p.stage_code === s.code && p.is_locked)) ?? cfg.stages[cfg.stages.length - 1];
  }

  /**
   * Why a stage cannot be submitted yet, or null when it can. The workflow runs left to right: a stage waits until the groups of the
   * earlier steps are done (every stage done and the group's own approval approved) and until the stages of its group with a smaller
   * order are done. A stage that is already submitted cannot be submitted again.
   */
  private submitGate(cfg: WorkflowConfig, progress: any[], templates: any[], steps: AppStep[], stage: WorkflowConfig['stages'][number]): string | null {
    const row = (code: string) => progress.find((p: any) => p.stage_code === code);
    if (row(stage.code)?.submitted_at) return `${stage.name} is already submitted.`;
    for (const other of cfg.stages) {
      if (other.groupCode === stage.groupCode) {
        if (other.order < stage.order && !row(other.code)?.completed_at) return `Finish ${other.name} first.`;
        continue;
      }
      if (other.groupOrder >= stage.groupOrder) continue;
      if (!row(other.code)?.completed_at) return `Finish ${other.groupName} first.`;
    }
    for (const gcode of new Set(cfg.stages.filter(o => o.groupOrder < stage.groupOrder).map(o => o.groupCode)))
      if (!scopeApproved(templates, steps, {type: 'GROUP', groupCode: gcode})) return `${cfg.stages.find(o => o.groupCode === gcode)?.groupName} still waits for its approval.`;
    return null;
  }

  /**
   * A stage that is not done, not submitted and cannot be submitted yet (an earlier stage or group is not approved) is shown locked on
   * every screen (frontend StageLockedCard: the same three flags of `stageProgress`). Nothing may be uploaded to it or sent for approval
   * then, also not by a request that skips the screen. `detail` is the result of detailOr404.
   */
  assertStageOpen(detail: any, stageCode: string | null | undefined) {
    if (!stageCode) return;
    const sp = ((detail?.stageProgress || []) as any[]).find(p => p.stage === stageCode);
    if (sp && !sp.completed && !sp.submitted && !sp.canSubmit) throw new Problem(409, `${sp.name} is not open yet. ${sp.blockedReason ?? ''}`.trim());
  }

  /** Application id and company name, for activity and notification texts. */
  private async label(id: string) {
    const saved = await this.profiles.getProfile(id);
    const company = saved?.customer?.companyName ?? '';
    return {applicationId: id, company};
  }

  /* ---------- reads ---------- */

  /** The active users, for the PIC Marketing dropdown. */
  mktPicCandidates() {
    return this.mktPics.candidates();
  }

  async list(actor?: Actor, pendingApprovals?: {applicationId: string}[]) {
    const [rawRows, branches, categories, premises, segments, roles] = await Promise.all([
      this.apps.list(),
      this.ids.codes('branch'),
      this.ids.codes('businessCategory'),
      this.ids.codes('premiseStatus'),
      this.ids.codes('industrySegment'),
      this.ids.codes('businessRole'),
    ]);
    const rows = await filterVisibleApplications(this.db.pool, actor, rawRows);
    if (!rows.length) return [];
    const appIds = rows.map((r: any) => r.id);
    const [financing, deedApprovals, docCounts, [progress]] = await Promise.all([
      this.fap.financingSummary(appIds),
      this.legalData.approvalCounts(appIds),
      this.documents.counts(appIds),
      this.apps.pool.query<any[]>(
        `SELECT application_id,stage_code,is_locked,submitted_at,completed_at,approval_status,decided_by,updated_by FROM ${CRM.applicationStageProgress} WHERE application_id IN (${placeholders(rows.length)})`,
        appIds,
      ),
    ]);
    // grouped once: a filter per application over every progress row is quadratic (1.3 s at 5,000 applications, 19 s at 20,000)
    const progressOf = new Map<string, any[]>();
    for (const p of progress as any[]) progressOf.set(p.application_id, [...(progressOf.get(p.application_id) ?? []), p]);
    const states = await this.approvals.statesFor(rows.map((r: any) => ({id: r.id, workflow_freeze_id: r.workflow_freeze_id})));
    const picNames = await this.mktPics.names(rows.map((r: any) => r.mkt_pic_id));
    const mine = new Set((pendingApprovals ?? (actor ? await this.approvals.inbox(actor) : [])).map((x: any) => x.applicationId));
    const marks = placeholders(appIds.length);
    const [allSteps, [fapActivityRows], [preActivityRows], [mandatoryDocRows], [sectionDocRows], [deedRows], compHolds] = appIds.length
      ? await Promise.all([
          this.approvals.repo.stepsOfMany(appIds),
          this.apps.pool.query<any[]>(
            `SELECT DISTINCT application_id FROM (
               SELECT application_id FROM ${CRM.fapPrimaryContacts} WHERE application_id IN (${marks})
               UNION ALL
               SELECT application_id FROM ${CRM.fapProjectContracts} WHERE deleted_at IS NULL AND application_id IN (${marks})
               UNION ALL
               SELECT application_id FROM ${CRM.fapBankFacilities} WHERE deleted_at IS NULL AND application_id IN (${marks})
               UNION ALL
               SELECT application_id FROM ${CRM.fapFinancingProposals} WHERE is_active=1 AND TIMESTAMPDIFF(SECOND,created_at,updated_at)>=${PROPOSAL_EDITED_SECONDS} AND application_id IN (${marks})
               UNION ALL
               SELECT application_id FROM ${CRM.fapFinancialStatements} WHERE is_active=1 AND application_id IN (${marks})
               UNION ALL
               SELECT application_id FROM ${CRM.fapLegalDeeds} WHERE deleted_at IS NULL AND application_id IN (${marks})
             ) AS touched_fap`,
            [...appIds, ...appIds, ...appIds, ...appIds, ...appIds, ...appIds],
          ),
          this.apps.pool.query<any[]>(
            `SELECT DISTINCT application_id FROM ${CRM.preanalysisForms} WHERE updated_by IS NOT NULL AND application_id IN (${marks})`,
            appIds,
          ),
          this.apps.pool.query<any[]>(
            `SELECT 
               c.id as checklist_id,
               c.application_id,
               c.stage_code,
               COALESCE(t.code, c.document_code, CONCAT('CUSTOM_', LEFT(c.id, 8))) as code,
               COALESCE(t.name, o.custom_name, c.document_code, 'Document') as name,
               COALESCE(o.is_mandatory, sd.is_mandatory, 0) as is_mandatory,
               c.status as checklist_status,
               c.approval_status as checklist_approval_status,
               c.decided_by as checklist_decided_by,
               (SELECT COUNT(*) FROM ${CRM.applicationDocumentFiles} f WHERE f.checklist_id = c.id AND f.deleted_at IS NULL AND f.is_active=1) as files_count
             FROM ${CRM.applicationDocumentChecklists} c
             LEFT JOIN ${CRM.masterDocumentTypes} t ON t.id = c.document_type_id
             LEFT JOIN ${CRM.applicationDocumentOverrides} o ON o.id = c.override_id
             LEFT JOIN ${CRM.frozenWorkflowStageDocuments} sd ON sd.workflow_freeze_id = c.workflow_freeze_id AND sd.stage_code = c.stage_code AND (sd.document_type_id = c.document_type_id OR (c.document_type_id IS NULL AND sd.document_code = c.document_code))
             WHERE c.application_id IN (${marks})
             ORDER BY COALESCE(o.is_mandatory, sd.is_mandatory, 0) DESC, COALESCE(t.sort_order, 1000) ASC, c.created_at ASC`,
            appIds,
          ),
          this.apps.pool.query<any[]>(
            `SELECT m.target_code, t.code
             FROM ${CRM.masterMappingDocuments} m
             JOIN ${CRM.masterDocumentTypes} t ON t.code = m.document_code
             WHERE m.target_type = 'SECTION'
             ORDER BY t.sort_order ASC`,
          ),
          this.apps.pool.query<any[]>(
            `SELECT id, deed_number FROM ${CRM.fapLegalDeeds} WHERE application_id IN (${marks}) AND deleted_at IS NULL`,
            appIds,
          ),
          this.documents.comparisonHolds(),
        ])
      : [[], [[]], [[]], [[]], [[]], [[]], new Map<string, 'WAITING_COMPARISON' | 'REJECTED'>()];
    const deedNumberById = new Map<string, string>(
      (deedRows as any[])
        .filter(row => row.deed_number != null && String(row.deed_number).trim() !== '')
        .map(row => [String(row.id), String(row.deed_number).trim().replace(/^no\.?\s*/i, '')]),
    );
    const sectionDocCodes = new Map<string, string[]>();
    for (const row of sectionDocRows as any[]) {
      const targetCode = String(row.target_code);
      const docCode = String(row.code);
      sectionDocCodes.set(targetCode, [...(sectionDocCodes.get(targetCode) ?? []), docCode]);
    }
    const fapActivityApps = new Set<string>((fapActivityRows as any[]).map(x => String(x.application_id)));
    const preActivityApps = new Set<string>((preActivityRows as any[]).map(x => String(x.application_id)));
    const stepsByApp = new Map<string, any[]>();
    for (const s of allSteps) {
      stepsByApp.set(s.applicationId, [...(stepsByApp.get(s.applicationId) ?? []), s]);
    }
    const deciderName = await userNames([
      ...allSteps.map((s: AppStep) => s.decidedByUserId),
      ...(progress as any[]).map(p => p.decided_by),
      ...(mandatoryDocRows as any[]).map(d => d.checklist_decided_by),
    ]);
    const deciderLabel = (step: AppStep) => {
      const who = step.decidedByUserId ? deciderName(step.decidedByUserId) : null;
      return who || approverLabel(step.authorityName, step.isPicMarketing);
    };
    const activeFreezeId = await this.config.activeFreezeId().catch(() => null);
    const configs = new Map<string, WorkflowConfig>();
    for (const code of new Set<string>(rows.map((r: any) => r.workflow_freeze_id).filter(Boolean))) {
      try {
        configs.set(code, await this.config.load(code));
      } catch {
        // Safe fallback for list view
      }
    }
    if (activeFreezeId && !configs.has(activeFreezeId)) {
      try {
        configs.set(activeFreezeId, await this.config.load(activeFreezeId));
      } catch {}
    }

    // The approval levels of each workflow in use, for the stages that have no round yet
    const templatesOfFreeze = new Map<string, TemplateStep[]>();
    for (const freezeId of configs.keys()) templatesOfFreeze.set(freezeId, await this.approvals.repo.templatesOf(freezeId));

    // Mandatory docs already loaded in parallel above for user-name resolution and per-stage mapping

    const mandatoryDocsMap = new Map<string, any[]>();
    for (const d of mandatoryDocRows) {
      const normStage = (d.stage_code || '').toUpperCase().replace(/[-_ ]/g, '');
      const key = `${d.application_id}:${normStage}`;
      mandatoryDocsMap.set(key, [...(mandatoryDocsMap.get(key) ?? []), d]);
    }

    return rows.map(r => {
      const state = states.get(r.id) ?? 'IN_PROGRESS';
      const cfg = configs.get(r.workflow_freeze_id) ?? (activeFreezeId ? configs.get(activeFreezeId) : null);
      const view = cfg
        ? this.viewStage(cfg, progressOf.get(r.id) ?? [])
        : null;
      const appSteps = stepsByApp.get(r.id) ?? [];
      const latestAppSteps = [...latestRounds(appSteps).values()].flat();
      const appProgress = progressOf.get(r.id) ?? [];
      // Work on the FAP stage is data that only the FAP screens hold (PIC, projects, banks, proposal, statements, deeds), an uploaded signed FAP, or a locked form.
      // Not the company profile (it is saved when the application is created) and not the FAP number (Pre-analysis asks for it too): starting with
      // Pre-analysis leaves the FAP stage "Not started".
      const hasFapWork = !!Number(r.is_fap_doc_uploaded) || !!Number(r.is_fap_form_locked) || fapActivityApps.has(r.id);
      const hasPreWork = preActivityApps.has(r.id);
      const stages = (cfg?.stages ?? []).map((st: any, idx: number) => {
        const p = appProgress.find((x: any) => x.stage_code === st.code);
        const rawName = st.name || st.code;
        const displayName = rawName
          .replace(/[-_ ]?STAGE$/i, '')
          .replace(/^PRE-?ANALYSIS$/i, 'Pre-analysis');

        const normCode = (st.code || '').toUpperCase().replace(/[-_ ]/g, '');
        const normName = (rawName || '').toUpperCase().replace(/[-_ ]/g, '');
        const matchedDocs = mandatoryDocsMap.get(`${r.id}:${normCode}`)
          || mandatoryDocsMap.get(`${r.id}:${normName}`)
          || [];
        const hasStageDocs = matchedDocs.some(
          (d: any) => Number(d.files_count || 0) > 0 || (d.checklist_approval_status && d.checklist_approval_status !== 'NOT_STARTED'),
        );
        const screen = st.formCode
          ? screenOfForm(st.formCode)
          : normCode.includes('PRE') || normName.includes('PRE')
            ? 'PRE_ANALYSIS'
            : normCode.includes('FAP') || normName.includes('FAP')
              ? 'FAP'
              : 'DOCUMENTS';
        const hasStageWork =
          Boolean(p?.is_locked) ||
          p?.updated_by != null ||
          hasStageDocs ||
          (screen === 'FAP' && hasFapWork) ||
          (screen === 'PRE_ANALYSIS' && hasPreWork);

        // Approval of the stage: the steps of its newest round, or before the first submit the levels of the workflow. Nothing about
        // who approves is written here: it all comes from the approval layer of the application's workflow.
        const rounds = newestRound(appSteps.filter((s: AppStep) => s.scope === 'STAGE' && s.stageCode === st.code));
        const levels = approvalLevels(
          rounds.length ? rounds : (templatesOfFreeze.get(r.workflow_freeze_id) ?? []).filter(t => t.scope === 'STAGE' && t.stageCode === st.code),
        );
        const groupRound = newestRound(appSteps.filter((s: AppStep) => s.scope === 'GROUP' && s.groupCode === st.groupCode));

        const stageLatestSteps = latestAppSteps.filter((s: AppStep) => s.stageCode === st.code);
        const rejectedChildStep = stageLatestSteps.find((s: AppStep) => s.status === 'REJECTED' && s.decision === 'REJECTED');
        const hasRejectedChild =
          Boolean(rejectedChildStep) ||
          stageLatestSteps.some((s: AppStep) => s.status === 'REJECTED') ||
          matchedDocs.some((d: any) => d.checklist_status === 'REJECTED' || d.checklist_approval_status === 'REJECTED');

        let status: 'APPROVED' | 'WAITING_APPROVAL' | 'NEEDS_CHANGES' | 'IN_PROGRESS' | 'NOT_STARTED' = 'NOT_STARTED';
        // the stored state of the stage decides; also surface NEEDS_CHANGES if any document/section under the stage is currently rejected
        if (p?.completed_at || p?.approval_status === 'APPROVED') {
          status = 'APPROVED';
        } else if ((p?.approval_status === 'REJECTED' && !p?.submitted_at) || hasRejectedChild) {
          status = 'NEEDS_CHANGES';
        } else if (p?.submitted_at) {
          status = 'WAITING_APPROVAL';
        } else if (hasStageWork) {
          status = 'IN_PROGRESS';
        }

        const freezeTemplates = templatesOfFreeze.get(r.workflow_freeze_id) ?? [];
        const hasStageApproval = freezeTemplates.some(t => t.scope === 'STAGE' && t.stageCode === st.code);
        const stageApproved = Boolean(p?.completed_at || p?.approval_status === 'APPROVED');
        const stepRejected = (steps: any[]) => steps.some((s: any) => s.status === 'REJECTED' && s.decision !== 'APPROVED');
        const stepApproved = (steps: any[]) => steps.length > 0 && steps.every((s: any) => s.status === 'APPROVED');
        const stepWaiting = (steps: any[]) => steps.length > 0 && !stepRejected(steps) && !stepApproved(steps);

        const mandatoryDocs = matchedDocs.map((d: any) => {
          const filesCount = Number(d.files_count || 0);
          const isMandatory = Number(d.is_mandatory) === 1;
          const held = compHolds.get(d.checklist_id);
          const hasOwnApproval = freezeTemplates.some(
            t => t.scope === 'DOCUMENT' && t.stageCode === d.stage_code && t.documentCode === d.code,
          );
          const compProfile = comparisonProfileOfDocument(d.code);
          const hasCompApproval = compProfile
            ? freezeTemplates.some(t => t.scope === 'SECTION' && t.sectionCode === compProfile.section)
            : false;
          const docRound = newestRound(
            appSteps.filter((s: AppStep) => s.scope === 'DOCUMENT' && s.checklistId === d.checklist_id),
          );
          const compRound = compProfile
            ? newestRound(appSteps.filter((s: AppStep) => s.scope === 'SECTION' && s.sectionCode === compProfile.section))
            : [];

          let docStatus:
            | 'Uploaded'
            | 'Not uploaded'
            | 'Rejected'
            | 'Optional'
            | 'Approved'
            | 'In approval'
            | 'Ready to submit'
            | 'Submitted' = 'Not uploaded';

          if (filesCount === 0) {
            docStatus = isMandatory ? 'Not uploaded' : 'Optional';
          } else if (
            held === 'REJECTED' ||
            d.checklist_status === 'REJECTED' ||
            d.checklist_approval_status === 'REJECTED' ||
            stepRejected(docRound) ||
            stepRejected(compRound)
          ) {
            docStatus = 'Rejected';
          } else if (
            held === 'WAITING_COMPARISON' ||
            stepWaiting(docRound) ||
            d.checklist_approval_status === 'IN_APPROVAL' ||
            stepWaiting(compRound) ||
            (!hasOwnApproval && !hasCompApproval && p?.submitted_at && !stageApproved && hasStageApproval)
          ) {
            docStatus = 'In approval';
          } else if (
            d.checklist_approval_status === 'APPROVED' ||
            stepApproved(docRound) ||
            stepApproved(compRound) ||
            (!hasOwnApproval && !hasCompApproval && stageApproved)
          ) {
            docStatus = 'Approved';
          } else if (hasOwnApproval || hasCompApproval) {
            docStatus = 'Ready to submit';
          } else if (d.checklist_status === 'SUBMITTED' || (!hasOwnApproval && !hasCompApproval && p?.submitted_at)) {
            docStatus = 'Submitted';
          } else {
            docStatus = 'Uploaded';
          }

          return {
            code: d.code,
            name: d.name,
            isMandatory,
            status: docStatus,
            isUploaded: filesCount > 0 && docStatus !== 'Rejected',
          };
        });

        const requiredDocs = mandatoryDocs.filter((d: any) => d.isMandatory);
        const requiredCount = requiredDocs.length;
        const uploadedCount = requiredDocs.filter((d: any) => d.isUploaded).length;

        // Owner: PIC department
        const picDept = picNames.get(Number(r.mkt_pic_id))?.deptName;
        const picDeptCode = picNames.get(Number(r.mkt_pic_id))?.deptCode;
        const owner = picDept ? (picDeptCode ? `${picDept} (${picDeptCode})` : picDept) : st.departmentCode || '-';

        const approval = levels.length ? levels.map(l => l.names).join(', then ') : 'No approval';
        const firstApprover = levels[0]?.names;

        let returnedBy: string | undefined = undefined;
        let returnAction: string | undefined = undefined;
        let approvedBy: string | undefined = undefined;
        let approvalSummary: string | undefined = undefined;
        let approvedOn: string | undefined = undefined;
        let waiting: string | undefined = undefined;

        if (status === 'APPROVED') {
          const decidedApprovals = rounds.filter(s => s.decision === 'APPROVED');
          const groupApprovals = groupRound.filter(s => s.decision === 'APPROVED');
          const actualApprovers = decidedApprovals.length
            ? [...new Set(decidedApprovals.map(deciderLabel))]
            : groupApprovals.length
              ? [...new Set(groupApprovals.map(deciderLabel))]
              : p?.decided_by && deciderName(p.decided_by)
                ? [deciderName(p.decided_by)!]
                : [];
          approvalSummary = levels.length ? `All ${levels.length} level${levels.length === 1 ? '' : 's'} completed` : 'No approval needed';
          approvedBy = actualApprovers.length ? actualApprovers.join(', ') : levels.length ? approval : '-';
          if (p?.completed_at) approvedOn = shortDate(p.completed_at);
        } else if (status === 'NEEDS_CHANGES') {
          // rejected on the stage itself, opened again by group rejection, or rejected on a document/section under this stage
          const own = rounds.find(s => s.status === 'REJECTED' && s.decision === 'REJECTED');
          const ofGroup = groupRound.find(s => s.status === 'REJECTED' && s.decision === 'REJECTED');
          const rejectedDoc = matchedDocs.find(
            (d: any) => d.checklist_status === 'REJECTED' || d.checklist_approval_status === 'REJECTED',
          );
          const rejectedItemCode = rejectedChildStep
            ? (() => {
                if (rejectedChildStep.scope === 'DOCUMENT') {
                  const matched = rejectedChildStep.checklistId
                    ? matchedDocs.find((d: any) => d.checklist_id === rejectedChildStep.checklistId)
                    : null;
                  return matched?.code || rejectedChildStep.documentCode || null;
                }
                if (rejectedChildStep.scope === 'SECTION' && rejectedChildStep.sectionCode) {
                  const mappedCodes = sectionDocCodes.get(rejectedChildStep.sectionCode) ?? [];
                  if (rejectedChildStep.sectionCode === DEED_SECTION && mappedCodes.includes(DEED_DOCUMENT)) {
                    const deedNo = rejectedChildStep.subjectId
                      ? deedNumberById.get(String(rejectedChildStep.subjectId))
                      : '';
                    return deedNo ? `DEED ${deedNoLabel(deedNo)}` : 'DEED';
                  }
                  return mappedCodes[0] || rejectedChildStep.sectionCode;
                }
                return rejectedChildStep.documentCode || null;
              })()
            : null;
          if (own) returnedBy = `${deciderLabel(own)}, level ${approvalLevels(rounds).findIndex(l => l.sortOrder === own.sortOrder) + 1}`;
          else if (ofGroup) returnedBy = `${deciderLabel(ofGroup)}, group approval`;
          else if (rejectedChildStep) {
            returnedBy = `${deciderLabel(rejectedChildStep)} (${rejectedItemCode || 'item rejected'})`;
          } else if (rejectedDoc) {
            const who = rejectedDoc.checklist_decided_by ? deciderName(rejectedDoc.checklist_decided_by) : null;
            returnedBy = who ? `${who} (${rejectedDoc.code})` : rejectedDoc.code;
          } else if (p?.decided_by) returnedBy = deciderName(p.decided_by) || undefined;
          returnAction = `${owner} revises & resubmits`;
        } else if (status === 'WAITING_APPROVAL') {
          const open = rounds.filter(s => s.status === 'PENDING');
          if (open.length) {
            const at = levels.findIndex(l => l.sortOrder === open[0].sortOrder) + 1;
            waiting = `Waiting on ${approverList(open)}, level ${at} of ${levels.length}`;
          }
        }

        // what the workflow says about submitting this stage now (the same rule as the Submit button), not a fixed text
        const gate = cfg ? this.submitGate(cfg, appProgress, templatesOfFreeze.get(r.workflow_freeze_id) ?? [], appSteps, st) : null;
        const canStart = gate ?? 'Can be submitted now';

        return {
          code: st.code,
          name: displayName || rawName,
          fullName: rawName,
          groupCode: st.groupCode || st.code,
          groupOrder: st.groupOrder ?? idx + 1,
          status,
          locked: Boolean(p?.is_locked),
          owner,
          approval,
          firstApprover,
          waiting,
          canStart,
          returnedBy,
          returnAction,
          approvedBy,
          approvalSummary,
          approvedOn,
          mandatoryDocs,
          requiredCount,
          uploadedCount,
        };
      });

      // Only expose the stages of the current active workflow step/group:
      // first group whose stages are not all APPROVED (or whose group approval is still pending),
      // falling back to the final group when all steps are approved.
      const orderedGroupCodes: string[] = [];
      for (const s of [...stages].sort((a, b) => a.groupOrder - b.groupOrder)) {
        if (!orderedGroupCodes.includes(s.groupCode)) orderedGroupCodes.push(s.groupCode);
      }
      const activeGroupCode =
        orderedGroupCodes.find(gcode => {
          const groupStages = stages.filter(s => s.groupCode === gcode);
          const allStagesApproved = groupStages.every(s => s.status === 'APPROVED');
          // the newest round counts; a group with an approval in the workflow is not done before that round exists
          const groupSteps = newestRound(appSteps.filter((st: AppStep) => st.scope === 'GROUP' && st.groupCode === gcode));
          const hasGroupApproval = (templatesOfFreeze.get(r.workflow_freeze_id) ?? []).some(t => t.scope === 'GROUP' && t.groupCode === gcode);
          const groupApprovalDone = !hasGroupApproval || (groupSteps.length > 0 && groupSteps.every((st: AppStep) => st.status === 'APPROVED'));
          return !allStagesApproved || !groupApprovalDone;
        }) ?? orderedGroupCodes[orderedGroupCodes.length - 1];
      const visibleStages = activeGroupCode ? stages.filter(s => s.groupCode === activeGroupCode) : stages;
      const allNotStarted = stages.length > 0 && stages.every(s => s.status === 'NOT_STARTED');
      const effectiveStatus = state === 'IN_PROGRESS' && allNotStarted ? 'NOT_STARTED' : state;

      return {
        id: r.id,
        workflow_freeze_id: r.workflow_freeze_id ?? null,
        created_by: r.created_by ? Number(r.created_by) : null,
        stages: visibleStages,
        application_number: r.application_number ?? null,
        applicationNumber: r.application_number ?? null,
        business_partner_id: r.business_partner_id,
        customer_category: r.customer_category,
        application_date: r.application_date,
        fap_number: r.fap_registration_number ?? null,
        has_fap_number: !!r.fap_registration_number,
        company_name: r.company_name,
        company_type: categories.get(r.business_category_id) ?? null,
        nib: r.nib,
        nib_date: r.nib_date,
        npwp: r.npwp,
        establishment_act_no: r.establishment_act_no,
        establishment_date: r.establishment_date,
        branch_code: branches.get(r.branch_id) ?? null,
        mkt_pic_id: r.mkt_pic_id ? Number(r.mkt_pic_id) : null,
        mkt_pic_name: picNames.get(Number(r.mkt_pic_id))?.name ?? null,
        mkt_pic_dept_id: picNames.get(Number(r.mkt_pic_id))?.deptId ?? null,
        mkt_pic_dept_code: picNames.get(Number(r.mkt_pic_id))?.deptCode ?? null,
        mkt_pic_dept_name: picNames.get(Number(r.mkt_pic_id))?.deptName ?? null,
        mktPicId: r.mkt_pic_id ? Number(r.mkt_pic_id) : null,
        mktPicName: picNames.get(Number(r.mkt_pic_id))?.name ?? null,
        mktPicDeptCode: picNames.get(Number(r.mkt_pic_id))?.deptCode ?? null,
        company_full_address: r.company_full_address,
        companyFullAddress: r.company_full_address,
        company_address: r.company_address,
        companyAddress: r.company_address,
        city: r.city_id,
        province: r.province_id,
        experience_years: r.experience_years,
        experience_months: r.experience_months,
        status: effectiveStatus,
        status_name: effectiveStatus === 'NOT_STARTED' ? 'Not started' : STATE_NAME[state],
        workflow_stage: view?.code ?? null,
        pending_for_me: mine.has(r.id),
        phone_fax: r.phone_fax,
        email: r.company_email,
        website: r.website,
        main_business: r.main_business,
        location_status: premises.get(r.premise_status_id) ?? null,
        repayment_source: r.repayment_source,
        latest_deed_no: r.latest_deed_no,
        latest_deed_date: r.latest_deed_date,
        industry_segment: segments.get(r.industry_segment_id) ?? null,
        business_role: roles.get(r.business_role_id) ?? null,
        asset_summary_he_liu_gong: r.asset_he_liugong,
        asset_summary_truck_liu_gong: r.asset_truck_liugong,
        asset_summary_he_non_liu_gong: r.asset_he_non_liugong,
        asset_summary_truck_non_liu_gong: r.asset_truck_non_liugong,
        created_at: r.created_at,
        updated_at: r.updated_at,
        stage: view?.code ?? null,
        stage_name: view?.name ?? null,
        financing_value: financing.get(r.id)?.financingValue ?? null,
        tenor_months: financing.get(r.id)?.tenorMonths ?? null,
        financing_method: financing.get(r.id)?.financingMethod ?? null,
        // Deeds in approval and rejected deeds
        deeds_in_approval: deedApprovals.get(r.id)?.inApproval ?? 0,
        deeds_rejected: deedApprovals.get(r.id)?.rejected ?? 0,
        approved_docs: docCounts.get(r.id)?.approved ?? 0,
        total_docs: docCounts.get(r.id)?.total ?? 0,
      };
    });
  }

  // Typed loosely on purpose: the legal / documents / fap modules read many nested fields of it.
  async detail(id: string, actor?: Actor): Promise<any> {
    const app = await this.apps.get(id);
    if (!app) return null;
    if (actor) await assertCanViewApplication(this.db.pool, actor, app);
    const [cfg, saved, pic, progress, loadedChecks, raw] = await Promise.all([
      this.config.load(app.workflow_freeze_id),
      this.profiles.getProfile(id),
      this.profiles.getContact(id),
      this.apps.stageProgress(id),
      this.documents.read(id),
      this.approvals.raw(id, app.workflow_freeze_id),
    ]);
    let documentChecks = loadedChecks;
    // names of what an approval is about (a group, a stage, a section and its row, a document), for the approval panel
    const [[sectionRows], [deedRows], docMappings] = await Promise.all([
      this.db.pool.query<any[]>(`SELECT code,name FROM ${CRM.masterFormSections}`),
      this.db.pool.query<any[]>(`SELECT id,deed_number,approval_status,decided_at FROM ${CRM.fapLegalDeeds} WHERE application_id=? AND deleted_at IS NULL`, [id]),
      this.documents.mappings(),
    ]);
    const sectionNames = new Map<string, string>(sectionRows.map(r => [r.code, r.name]));
    const rowNames = new Map<string, string>(deedRows.map(r => [r.id, `Deed ${r.deed_number}`]));
    const scopeName = (sc: ScopeRef) =>
      sc.type === 'GROUP'
        ? `Group ${cfg.stages.find(x => x.groupCode === sc.groupCode)?.groupName ?? ''}`.trim()
        : sc.type === 'STAGE'
          ? `Stage ${cfg.stages.find(x => x.code === sc.stageCode)?.name ?? ''}`.trim()
          : sc.type === 'SECTION'
            ? `Section ${sectionNames.get(sc.sectionCode ?? '') ?? sc.sectionCode ?? ''}${sc.subjectId ? ` - ${rowNames.get(sc.subjectId) ?? 'row'}` : ''}`.trim()
            : `Document ${(documentChecks as any[]).find(d => d.id === sc.checklistId)?.documentName ?? ''}`.trim();
    const approval = await this.approvals.view(id, app.workflow_freeze_id, actor, scopeName, g => cfg.stages.filter(x => x.groupCode === g).map(x => x.code));
    // A document the workflow wants approved: how far its approval is, and whether it can be asked for now (it needs a file).
    // When a document has NO approval layer of its own, check crm_master_mapping_documents to inherit approval view from its parent FORM or SECTION.
    const documentsWithApproval = (documentChecks as any[]).map(d => {
      const wanted = raw.templates.filter(t => t.scope === 'DOCUMENT' && !!d.documentCode && t.stageCode === d.stageCode && t.documentCode === d.documentCode);
      const shownStatus = (x?: {status: string; reopened: boolean}) => (!x ? 'NOT_STARTED' : x.status);
      if (!wanted.length) {
        const mapping = d.documentCode ? docMappings.get(String(d.documentCode).toUpperCase()) : undefined;
        if (!mapping || !mapping.inheritApproval) return {...d, approval: null};

        if (mapping.targetType === 'FORM') {
          const targetStage = cfg.stages.find(s => s.formCode === mapping.targetCode);
          if (!targetStage) return {...d, approval: null};
          const stageTemplates = raw.templates.filter(t => t.scope === 'STAGE' && t.stageCode === targetStage.code);
          const stageRound = approval.current.find(c => c.scope === 'STAGE' && c.stageCode === targetStage.code);
          const sp = progress.find((p: any) => p.stage_code === targetStage.code);
          if (!stageTemplates.length && !sp?.completed_at) return {...d, approval: null, linkedTo: targetStage.name || mapping.targetCode};
          const parentState =
            sp?.completed_at || (stageRound && stageRound.steps.length > 0 && stageRound.steps.every(x => x.status === 'APPROVED'))
              ? 'APPROVED'
              : stageRound?.steps.some(x => x.status === 'REJECTED')
                ? 'REJECTED'
                : stageRound?.steps.some(x => x.status === 'PENDING' || x.status === 'WAITING')
                  ? 'IN_APPROVAL'
                  : 'NOT_STARTED';
          const inherited =
            parentState === 'APPROVED'
              ? coveredByApproval(d.files || [], sp?.completed_at || latestOf((stageRound?.steps || []).map(x => x.completedAt)))
              : {files: d.files || [], again: false};
          // a file added after the rejection has not been asked for yet
          const afterRejection = parentState === 'REJECTED' && addedAfter(d.files || [], stageRound);
          const state = inherited.again || afterRejection ? 'NOT_STARTED' : parentState;
          const steps = stageTemplates.map(t => {
            const matched = inherited.again || afterRejection ? undefined : stageRound?.steps.find(x => x.code === t.code);
            return {
              id: matched?.id || t.id,
              code: t.code,
              name: t.name,
              authority: t.authorityName,
              authorityName: t.authorityName,
              order: t.sortOrder,
              status: shownStatus(matched),
              reopened: !!matched?.reopened,
              reopenedBy: matched?.reopenedBy ?? null,
              decisions: matched?.decisions || [],
              startedAt: matched?.startedAt ?? null,
            };
          });
          return {
            ...d,
            approvalStatus: state === 'APPROVED' ? 'APPROVED' : d.approvalStatus,
            files: inherited.files,
            approval: {
              steps,
              state,
              reopened: false,
              again: inherited.again,
              afterRejection,
              canRequest: false,
              inheritedFrom: {type: 'FORM', code: mapping.targetCode, label: targetStage.name || mapping.targetCode},
            },
          };
        }

        if (mapping.targetType === 'SECTION') {
          const secTemplates = raw.templates.filter(t => t.scope === 'SECTION' && t.sectionCode === mapping.targetCode);
          const secLabel = sectionNames.get(mapping.targetCode) || mapping.targetCode;
          if (!secTemplates.length) return {...d, approval: null, linkedTo: secLabel};
          let state: 'NOT_STARTED' | 'IN_APPROVAL' | 'APPROVED' | 'REJECTED' = 'NOT_STARTED';
          let latestApprovedAt: Date | null = null;
          let secRound = approval.current.find(c => c.scope === 'SECTION' && c.sectionCode === mapping.targetCode && !c.subjectId);

          if (mapping.targetCode === DEED_SECTION) {
            const statuses = deedRows.map(r => String(r.approval_status || 'NOT_STARTED').toUpperCase());
            if (statuses.length > 0 && statuses.every(s => s === 'APPROVED')) {
              state = 'APPROVED';
              latestApprovedAt = latestOf(deedRows.map(r => r.decided_at));
            } else if (statuses.some(s => s === 'REJECTED')) {
              state = 'REJECTED';
            } else if (statuses.some(s => s === 'IN_APPROVAL')) {
              state = 'IN_APPROVAL';
            }
            const deedRounds = approval.current.filter(c => c.scope === 'SECTION' && c.sectionCode === DEED_SECTION);
            secRound =
              (state === 'REJECTED' &&
                (deedRounds.find(c => c.steps.some(x => x.status === 'REJECTED' && !x.reopened)) ||
                  deedRounds.find(c => c.steps.some(x => x.status === 'REJECTED')))) ||
              (state === 'IN_APPROVAL' && deedRounds.find(c => c.steps.some(x => x.status === 'PENDING' || x.status === 'WAITING'))) ||
              deedRounds[deedRounds.length - 1];
          } else if (secRound) {
            state = secRound.steps.some(x => x.status === 'REJECTED')
              ? 'REJECTED'
              : secRound.steps.every(x => x.status === 'APPROVED')
                ? 'APPROVED'
                : 'IN_APPROVAL';
          }

          // Deeds approve their documents from outside: only the files that were there then count. Any other section stores the decision on the
          // document and its files (see decide), so a document that is no longer APPROVED got a new file after the approval.
          let inherited: {files: any[]; again: boolean} = {files: d.files || [], again: false};
          if (state === 'APPROVED')
            inherited =
              mapping.targetCode === DEED_SECTION ? coveredByApproval(d.files || [], latestApprovedAt) : {files: d.files || [], again: d.approvalStatus !== 'APPROVED'};
          if (inherited.again) state = 'NOT_STARTED';
          const rejectedRounds = approval.current.filter(c => c.scope === 'SECTION' && c.sectionCode === mapping.targetCode && c.steps.some(x => x.status === 'REJECTED'));
          const afterRejection = state === 'REJECTED' && rejectedRounds.some(r => addedAfter(d.files || [], r));
          if (afterRejection) state = 'NOT_STARTED';

          const steps = secTemplates.map(t => {
            const matched = inherited.again || afterRejection ? undefined : secRound?.steps.find(x => x.code === t.code);
            return {
              id: matched?.id || t.id,
              code: t.code,
              name: t.name,
              authority: t.authorityName,
              authorityName: t.authorityName,
              order: t.sortOrder,
              status: state === 'APPROVED' ? 'APPROVED' : shownStatus(matched),
              reopened: !!matched?.reopened,
              reopenedBy: matched?.reopenedBy ?? null,
              decisions: matched?.decisions || [],
              startedAt: matched?.startedAt ?? null,
            };
          });
          return {
            ...d,
            approvalStatus: state === 'APPROVED' ? 'APPROVED' : d.approvalStatus,
            files: inherited.files,
            approval: {
              steps,
              state,
              reopened: false,
              again: inherited.again,
              afterRejection,
              canRequest: false,
              inheritedFrom: {type: 'SECTION', code: mapping.targetCode, label: secLabel},
            },
          };
        }

        return {...d, approval: null};
      }
      const round = approval.current.find(c => c.scope === 'DOCUMENT' && c.checklistId === d.id);
      // The checklist document is one bundle: a file added after its approval resets approvalStatus to NOT_STARTED, so the finished round no longer counts.
      const again = !!round && d.approvalStatus !== 'APPROVED' && round.steps.every(x => x.status === 'APPROVED');
      // a new file takes the document back to not started: the rejection of the finished round was about the earlier file
      const finished = !!round && !round.steps.some(x => x.status === 'PENDING' || x.status === 'WAITING');
      const afterRejection = !again && finished && d.approvalStatus === 'NOT_STARTED';
      const fresh = again || afterRejection;
      const reopened = !fresh && !!round && round.steps.some(x => x.reopened) && !round.steps.some(x => x.status === 'REJECTED' && !x.reopened);
      const state = !round || fresh ? 'NOT_STARTED' : round.steps.some(x => x.status === 'REJECTED') ? 'REJECTED' : round.steps.every(x => x.status === 'APPROVED') ? 'APPROVED' : 'IN_APPROVAL';
      const steps = wanted.map(t => {
        const matched = fresh ? undefined : round?.steps.find(x => x.code === t.code);
        return {
          id: matched?.id || t.id,
          code: t.code,
          name: t.name,
          authority: t.authorityName,
          authorityName: t.authorityName,
          order: t.sortOrder,
          status: shownStatus(matched),
          reopened: !!matched?.reopened,
          reopenedBy: matched?.reopenedBy ?? null,
          decisions: matched?.decisions || [],
          startedAt: matched?.startedAt ?? null,
        };
      });
      // With the Document Comparison approval also in the workflow, the FAP document shows as approved only after that one too. Only what is shown
      // changes: the stored status stays APPROVED, it is what lets the comparison be asked for.
      const cmpProfile = comparisonProfileOfDocument(d.documentCode);
      const comparison = cmpProfile && d.approvalStatus === 'APPROVED' ? this.comparisonApproval(raw.templates, approval.current, d, cmpProfile) : null;
      if (comparison && comparison.state !== 'APPROVED') {
        const rejected = comparison.state === 'REJECTED' || comparison.state === 'REOPENED';
        return {
          ...d,
          approvalStatus: rejected ? 'REJECTED' : 'WAITING_COMPARISON',
          approval: {
            steps,
            state: rejected ? 'REJECTED' : 'WAITING',
            reopened: false,
            again: false,
            canRequest: false,
            waitingFor: sectionNames.get(cmpProfile!.section) || cmpProfile!.section,
            // the levels of that approval, so the document view shows who is asked and why it was returned
            waitingSteps: approval.current.find(c => c.scope === 'SECTION' && c.sectionCode === cmpProfile!.section && !c.subjectId)?.steps || [],
          },
        };
      }
      return {...d, approval: {steps, state, reopened, again, afterRejection, canRequest: (d.files || []).length > 0 && (state === 'NOT_STARTED' || state === 'REJECTED')}};
    });
    const view = this.viewStage(cfg, progress);
    const fapStageCode = cfg.stages.find(s => screenOfForm(s.formCode) === 'FAP')?.code;
    const fapStageProgress: any = progress.find((p: any) => p.stage_code === fapStageCode);
    const paStageCode = cfg.stages.find(s => screenOfForm(s.formCode) === 'PRE_ANALYSIS')?.code;
    const fapDocument = (documentChecks as any[]).find(d => d.documentCode === FAP_DOCUMENT);
    const paDocument = (documentChecks as any[]).find(d => d.documentCode === PA_DOCUMENT);
    const paStageProgress: any = progress.find((p: any) => p.stage_code === paStageCode);
    const paSubmit = await this.paSubmitState(id, raw.templates, paDocument, progress.find((p: any) => p.stage_code === paStageCode));
    const fapSubmit = await this.fapSubmitState(id, raw.templates, fapDocument, fapStageProgress);
    const customer: Record<string, any> = {...(saved?.customer || {}), id: app.business_partner_id};
    const profile = {
      ...(saved?.profile || {}),
      branchCode: await this.ids.codeOf('branch', app.branch_id),
      customerStatus: app.customer_category,
      customerCategory: app.customer_category,
    };
    const legal = await this.legalData.read(id);
    // who the PIC Marketing is (name from the users module), for the heading of the application
    const picUser = app.mkt_pic_id ? (await this.mktPics.names([app.mkt_pic_id])).get(Number(app.mkt_pic_id)) : undefined;
    // Approval history of each deed comes from the activity log (DEED_* rows).
    const history = await deedHistory(id);
    for (const d of legal.deeds as any[]) d.approvalHistory = history.get(d.id) || [];
    const fapStage = {locked: !!Number(app.is_fap_form_locked), lockedAt: fapStageProgress?.submitted_at ?? null, closed: !!fapStageProgress?.completed_at};
    for (const d of legal.deeds as any[]) d.frozen = deedFrozen(d, fapStage);
    const firstStage = cfg.stages[0];
    const firstLocked = progress.some((p: any) => p.stage_code === firstStage?.code && p.is_locked);
    const ocrComparison = await this.fapOcr.read(id);
    const [fapData, stmtData, npwpPerusahaan, [paTouchedRows], [proposalEditedRows]] = await Promise.all([
      this.fap.read(id),
      this.statements.read(id),
      this.npwpPerusahaan.getByApplicationId(id),
      this.apps.pool.query<any[]>(
        `SELECT updated_by,is_preanalysis_form_locked FROM ${CRM.preanalysisForms} WHERE application_id=? LIMIT 1`,
        [id],
      ),
      this.apps.pool.query<any[]>(
        `SELECT 1 FROM ${CRM.fapFinancingProposals} WHERE application_id=? AND is_active=1 AND TIMESTAMPDIFF(SECOND,created_at,updated_at)>=${PROPOSAL_EDITED_SECONDS} LIMIT 1`,
        [id],
      ),
    ]);
    const paStage = {locked: !!Number(paTouchedRows[0]?.is_preanalysis_form_locked), lockedAt: paStageProgress?.submitted_at ?? null, closed: !!paStageProgress?.completed_at};
    const comparisonLocked = this.comparisonLocked(raw.templates, approval.current, fapDocument, fapSubmit, fapStage.closed);
    const paComparisonLocked = !!Number(paTouchedRows[0]?.is_preanalysis_form_locked) || this.comparisonLocked(raw.templates, approval.current, paDocument, paSubmit, paStage.closed, PA_PROFILE);
    const allRounds = [...approval.history, ...approval.current];
    const [comparisonReviewLocked, paComparisonReviewLocked] = await Promise.all([
      this.isComparisonFileSubmitted(fapDocument, fapStageCode, allRounds, FAP_PROFILE, comparisonLocked),
      this.isComparisonFileSubmitted(paDocument, paStageCode, allRounds, PA_PROFILE, paComparisonLocked),
    ]);
    const hasAnyWork =
      progress.some((p: any) => p.updated_by != null || p.is_locked || p.submitted_at || p.completed_at) ||
      documentsWithApproval.some((d: any) => (d.files || []).length > 0 || (d.approvalStatus && d.approvalStatus !== 'NOT_STARTED')) ||
      (legal.deeds || []).length > 0 ||
      pic !== null ||
      !!Number(app.is_fap_doc_uploaded) ||
      !!Number(app.is_fap_form_locked) ||
      (fapData.projects || []).length > 0 ||
      (fapData.bankReferences || []).length > 0 ||
      proposalEditedRows.length > 0 ||
      (stmtData.financialStatements || []).length > 0 ||
      paTouchedRows[0]?.updated_by != null;
    const effectiveState = approval.state === 'IN_PROGRESS' && !hasAnyWork ? 'NOT_STARTED' : approval.state;
    const effectiveStateName = effectiveState === 'NOT_STARTED' ? 'Not started' : approval.stateName;
    return {
      ...profile,
      id: app.id,
      applicationNumber: app.application_number ?? null,
      application_number: app.application_number ?? null,
      companyName: customer.companyName ?? null,
      customerId: app.business_partner_id,
      customer,
      establishmentActNo: customer.establishmentActNo ?? null,
      establishmentDate: customer.establishmentDate ?? null,
      nibDate: customer.nibDate ?? null,
      fapNumber: app.fap_registration_number ?? null,
      mktPicId: app.mkt_pic_id ?? null,
      mktPicName: picUser?.name || null,
      applicationDate: app.application_date,
      createdAt: app.created_at,
      updatedAt: app.updated_at,
      status: effectiveState,
      statusName: effectiveStateName,
      stage: view?.code ?? null,
      stageName: view?.name ?? null,
      // The workflow (stages, required fields, documents) this application runs in; fixed when it was created.
      workflow: {id: cfg.id, name: cfg.name, freezeVersion: cfg.freezeVersion, groups: groupsOf(cfg), stages: stagesOf(cfg)},
      workflowStage: view ? {code: view.code, name: view.name} : null,
      // The approval layer: the state, the newest round of every group / stage / document with who can act, and the older rounds.
      approval,
      // The places of this application that have an approval in the workflow (a section, a document...): a screen that shows one of them
      // (an ApprovalSlot) looks itself up here by its code.
      approvalPlaces: await this.approvalPlaces(app.workflow_freeze_id),
      // only submitting the stage that shows the FAP form locks it (a rejection opens it again); the approval of a document does not
      fapFormLocked: !!Number(app.is_fap_form_locked),
      // once approved nothing new goes to the Document Comparison or Legal either
      fapStageApproved: fapStage.closed,
      comparisonApproval: this.comparisonApproval(raw.templates, approval.current, fapDocument),
      comparisonLocked,
      comparisonReviewLocked,
      paComparisonApproval: this.comparisonApproval(raw.templates, approval.current, paDocument, PA_PROFILE),
      mktPic: app.mkt_pic_id ? {id: Number(app.mkt_pic_id), ...(picUser ?? {name: '', username: ''})} : null,
      createdBy: await userName(app.created_by),
      legal,
      pic,
      npwpPerusahaan,
      stakeholders:
        legal.deeds.find((d: any) => d.id === legal.selectedDeedId)?.stakeholders || legal.deeds[0]?.stakeholders || [],
      ...fapData,
      ...stmtData,
      fapSubmit,
      paSubmit,
      // the signed Pre-analysis stays as it is once it was handed in: the stage was submitted or approved, its approval runs or is done, or it was submitted without one
      // the Pre-analysis stage is submitted (a rejection opens it again) / approved: no new signed paper then, the same as the FAP
      paFormLocked: paStage.locked,
      paStageApproved: paStage.closed,
      paComparisonLocked,
      paComparisonReviewLocked,
      // what was submitted is locked: each file says whether it can still be removed, the document whether its file can be replaced
      documentChecks: this.withoutFileNotApproved(
        this.fileApprovals(
          this.lockDocuments(documentsWithApproval, {cfg, progress, raw, rounds: approval.current, docMappings, legal, fapStageProgress, fapSubmit, fapStage, paSubmit, paStage}),
          {cfg, approval, legal},
        ),
      ).map(d => ({...d, status: checklistStatus(d), ...this.uploadRule(docMappings.get(String(d.documentCode || '').toUpperCase()), sectionNames)})),
      // Every stage with where it stands and whether it can be submitted now (and if not, why).
      stageProgress: cfg.stages.map(st => {
        const p = progress.find((x: any) => x.stage_code === st.code);
        const blocked = this.submitGate(cfg, progress, raw.templates, raw.steps, st);
        return {stage: st.code, name: st.name, group: st.groupName, groupCode: st.groupCode, locked: !!p?.is_locked, submitted: !!p?.submitted_at, completed: !!p?.completed_at, canSubmit: blocked === null, blockedReason: blocked};
      }),
      submitLock: {
        ocrComparison,
        remarks: ocrComparison?.remarks ?? null,
        isLocked: app.is_fap_doc_uploaded ? 0 : 1,
        fapDocUploaded: app.is_fap_doc_uploaded ? 1 : 0,
        stage: firstLocked && cfg.stages[1] ? cfg.stages[1].code : firstStage?.code,
      },
      // Every decision of every round, oldest first (the Activity / approval history of the screen).
      approvalLogs: [...approval.history, ...approval.current]
        .flatMap(c => c.steps.flatMap(st => st.decisions.map(d => ({id: `${st.id}-${d.by}`, actionTimestamp: d.decidedAt, actionBy: d.by, action: d.decision, step: st.name, round: c.roundNo, comments: d.remarks, via: d.via}))))
        .sort((x, y) => new Date(x.actionTimestamp).getTime() - new Date(y.actionTimestamp).getTime()),
    };
  }

  /** Synchronizes checklist row statuses inside an active transaction before freezing an application snapshot. */
  private async syncChecklistStatusInTx(conn: any, id: string) {
    const [rows] = await conn.query(
      `SELECT c.id, c.approval_status,
              EXISTS(SELECT 1 FROM ${CRM.applicationDocumentFiles} f WHERE f.checklist_id = c.id AND f.deleted_at IS NULL AND f.is_active = 1) AS has_file,
              EXISTS(SELECT 1 FROM ${CRM.applicationStageProgress} sp WHERE sp.application_id = c.application_id AND sp.stage_code = c.stage_code AND (sp.submitted_at IS NOT NULL OR sp.completed_at IS NOT NULL)) AS stage_submitted
       FROM ${CRM.applicationDocumentChecklists} c
       WHERE c.application_id = ?`,
      [id],
    );
    const docs = (rows as any[]).map(r => {
      const appSt = String(r.approval_status || '').toUpperCase();
      const status = !Number(r.has_file)
        ? 'PENDING'
        : appSt === 'REJECTED'
          ? 'UPLOADED'
          : appSt === 'APPROVED'
            ? 'APPROVED'
            : appSt === 'IN_APPROVAL' || Number(r.stage_submitted)
              ? 'SUBMITTED'
              : 'UPLOADED';
      return {id: String(r.id), status};
    });
    await this.documents.saveStatuses(id, docs, conn);
  }

  /** Brings the stored status of the checklist rows in line with what the detail shows (see workflow/checklist-status). Never fails the caller. */
  async syncChecklistStatus(id: string, known?: {documentChecks?: any[]}) {
    try {
      // a handler that already returned the detail of the application gives it here: no second read
      const detail = known?.documentChecks ? known : await this.detail(id);
      if (detail) await this.documents.saveStatuses(id, detail.documentChecks);
    } catch (e) {
      console.error('Checklist status not updated:', (e as Error).message);
    }
  }

  /** 404 when the application does not exist: the cheap check for routes that poll (the full `detail` runs dozens of queries). */
  async assertExists(id: string): Promise<void> {
    ensure(await this.apps.get(id), 'Application not found', 404);
  }

  async detailOr404(id: string, actor?: Actor): Promise<any> {
    const application = await this.detail(id, actor);
    ensure(application, 'Application not found', 404);
    return application;
  }

  async getNpwpPerusahaan(id: string, actor?: Actor) {
    const app = await this.apps.get(id);
    ensure(app, 'Application not found', 404);
    if (actor) await assertCanViewApplication(this.db.pool, actor, app);
    return (await this.npwpPerusahaan.getByApplicationId(id)) ?? null;
  }

  async saveNpwpPerusahaan(id: string, body: Record<string, any>, actor: Actor) {
    const app = await this.apps.get(id);
    ensure(app, 'Application not found', 404);
    await assertCanViewApplication(this.db.pool, actor, app);
    this.assertFapFormOpen(app);
    const saved = await this.db.transaction(async conn => {
      const row = await this.npwpPerusahaan.upsertForApplication(id, body, by(actor), conn);
      if (row?.npwpNumber) {
        await conn.execute(
          `UPDATE ${CRM.fapApplicationProfiles}
           SET npwp = COALESCE(NULLIF(TRIM(npwp), ''), ?), updated_by = ?, updated_at = CURRENT_TIMESTAMP(3)
           WHERE application_id = ?`,
          [row.npwpNumber, by(actor), id],
        );
      }
      await this.touchScreenStage(conn, id, 'FAP', actor);
      await this.apps.touch(conn, id, by(actor));
      return row;
    });
    await recordActivity(
      {
        applicationId: id,
        ...ACTIVITY_ITEM.form,
        actionType: 'UPDATE',
        title: `Saved Company NPWP${saved?.npwpNumber ? `: ${saved.npwpNumber}` : ''}`,
        details: [saved?.companyName, saved?.registeredDate ? `Registered ${saved.registeredDate}` : null].filter(Boolean).join(', ') || 'Updated company NPWP',
      },
      actor,
    );
    return saved;
  }

  marketingPics() {
    return this.mktPics.directory();
  }

  usersAndDepartments() {
    return this.mktPics.usersAndDepartments();
  }

  /** Bulk-update Marketing PIC for selected applications, log activity, and notify the new PIC. */
  async bulkChangePic(applicationIds: string[], mktPicId: number, actor: Actor) {
    const ids = [...new Set(applicationIds)];
    const pic = (await this.mktPics.names([mktPicId])).get(mktPicId);
    ensure(pic, 'Selected Marketing PIC was not found');
    ensure((await this.mktPics.candidates()).some(c => c.id === mktPicId), 'The selected user does not have permission to edit applications.');

    const idMarks = placeholders(ids.length);
    // the old PIC is read and the new one written in one transaction; the activity and the notifications follow after the commit
    const existing = await this.db.transaction(async conn => {
      const [rows] = await conn.query<any[]>(
        `SELECT a.id, a.application_number, a.workflow_freeze_id, a.created_by, a.mkt_pic_id, p.company_name
         FROM ${CRM.applications} a
         LEFT JOIN ${CRM.fapApplicationProfiles} p ON p.application_id = a.id
         WHERE a.id IN (${idMarks}) AND a.deleted_at IS NULL FOR UPDATE OF a`,
        ids,
      );
      ensure(rows.length > 0, 'No matching applications found');
      const visible = await filterVisibleApplications(conn as any, actor, rows);
      ensure(visible.length === rows.length, 'You do not have permission to view or reassign one or more selected applications.', 403);
      await conn.execute(
        `UPDATE ${CRM.applications}
         SET mkt_pic_id = ?, updated_by = ?, updated_at = CURRENT_TIMESTAMP(3)
         WHERE id IN (${idMarks}) AND deleted_at IS NULL`,
        [mktPicId, by(actor), ...ids],
      );
      await conn.execute(
        `UPDATE ${CRM.applicationApprovalSteps}
         SET approver_user_id = ?, updated_by = ?, updated_at = CURRENT_TIMESTAMP(3)
         WHERE application_id IN (${idMarks})
           AND is_pic_marketing = 1
           AND status IN ('WAITING', 'PENDING')`,
        [mktPicId, by(actor), ...ids],
      );
      return rows;
    });

    const oldIds = existing.map((r: any) => r.mkt_pic_id).filter(Boolean);
    const oldNames = oldIds.length ? await this.mktPics.names(oldIds) : new Map();
    const newPicLabel = pic.name || pic.username;
    const assignedBy = actor.name || actor.username || 'Team member';
    for (const app of existing) {
      if (Number(app.mkt_pic_id) === mktPicId) continue;
      const prevPic = app.mkt_pic_id ? oldNames.get(Number(app.mkt_pic_id)) : null;
      const prevLabel = prevPic ? prevPic.name || prevPic.username : 'Unassigned';
      const companyLabel = app.company_name ? ` (${app.company_name})` : '';
      await recordActivity(
        {
          applicationId: app.id,
          ...ACTIVITY_ITEM.form,
          actionType: 'UPDATE',
          title: `Changed Marketing PIC to ${newPicLabel}`,
          details: `Marketing PIC updated from ${prevLabel} to ${newPicLabel} for ${app.application_number}${companyLabel}.`,
          changes: [{label: 'Marketing PIC', oldValue: prevLabel, newValue: newPicLabel}],
        },
        actor,
      );
      // Notify only the newly assigned Marketing PIC (nobody else).
      await notifyUsers([mktPicId], actor, {
        applicationId: app.id,
        type: 'PIC',
        action: 'INFO',
        title: `Assigned as Marketing PIC: ${app.application_number}`,
        message: `${app.company_name ? `${app.company_name} - ` : ''}${app.application_number} has been assigned to you as Marketing PIC by ${assignedBy}`,
      });
      const pendingPicSteps = (await this.approvals.repo.stepsOf(app.id)).filter(
        s => s.isPicMarketing && s.status === 'PENDING' && s.approverUserId === mktPicId,
      );
      if (pendingPicSteps.length) {
        await this.approvals.notifyPending(pendingPicSteps, actor, {
          applicationId: app.id,
          company: app.company_name || '',
        });
      }
    }

    return {
      updatedCount: existing.length,
      mktPicId,
      mktPicName: newPicLabel,
    };
  }

  /** Aggregated Inbox across all applications (Document checklist, Submit, Approvals) backed by existing tables. */
  async inboxOverview(actor: Actor) {
    // the pending approvals are read once and given to the list (it marks the applications that wait for this user)
    const pendingApprovals = await this.approvals.inbox(actor);
    const appRows = await this.list(actor, pendingApprovals);

    const appMap = new Map<string, any>();
    for (const a of appRows) appMap.set(a.id, a);
    const appIds = appRows.map(a => a.id);
    const freezeIds = [...new Set(appRows.map(a => a.workflow_freeze_id).filter((id): id is string => Boolean(id)))];

    // 1. Document checklist rows & files across visible applications
    const [checklistRows] = appIds.length
      ? await this.apps.pool.query<any[]>(
          `SELECT c.id, c.application_id, c.workflow_freeze_id, c.stage_code, c.document_code,
                  COALESCE(t.code, c.document_code, CONCAT('CUSTOM_', LEFT(c.id, 8))) AS code,
                  COALESCE(t.name, o.custom_name, c.document_code) AS name,
                  COALESCE(s.name, c.stage_code) AS stage_name,
                  c.assigned_role,
                  COALESCE(o.is_mandatory, sd.is_mandatory, 0) AS is_mandatory,
                  c.status, c.approval_status, c.approval_remarks, c.decided_by, c.decided_at, c.created_at
           FROM ${CRM.applicationDocumentChecklists} c
           JOIN ${CRM.applications} a ON a.id = c.application_id AND a.deleted_at IS NULL
           LEFT JOIN ${CRM.masterDocumentTypes} t ON t.id = c.document_type_id
           LEFT JOIN ${CRM.applicationDocumentOverrides} o ON o.id = c.override_id
           LEFT JOIN ${CRM.frozenWorkflowStageDocuments} sd
                  ON sd.workflow_freeze_id = c.workflow_freeze_id AND sd.stage_code = c.stage_code AND sd.document_code = c.document_code
           LEFT JOIN ${CRM.frozenWorkflowStages} s
                  ON s.workflow_freeze_id = c.workflow_freeze_id AND s.code = c.stage_code
           WHERE c.application_id IN (${placeholders(appIds.length)})
           ORDER BY COALESCE(t.sort_order, 100000), c.created_at, c.id`,
          appIds,
        )
      : [[]];

    const [fileRows] = appIds.length
      ? await this.apps.pool.query<any[]>(
          `SELECT f.id, f.checklist_id, f.application_id, f.file_name, f.original_file_name,
                  f.file_size, f.mime_type, f.uploaded_by, f.uploaded_at, f.created_at
           FROM ${CRM.applicationDocumentFiles} f
           JOIN ${CRM.applications} a ON a.id = f.application_id AND a.deleted_at IS NULL
           WHERE f.deleted_at IS NULL AND f.is_active=1 AND f.application_id IN (${placeholders(appIds.length)})
           ORDER BY f.uploaded_at ASC, f.created_at ASC, f.id ASC`,
          appIds,
        )
      : [[]];

    const [docApprovalAssignments] = freezeIds.length
      ? await this.apps.pool.query<any[]>(
          `SELECT a.workflow_freeze_id, a.scope_type, a.stage_code, a.section_code, a.document_code,
                  l.id AS level_id, l.authority_name
           FROM ${CRM.frozenWorkflowApprovalAssignments} a
           LEFT JOIN ${CRM.frozenApprovalLevels} l ON l.approval_freeze_id = a.approval_freeze_id
           WHERE a.scope_type IN ('DOCUMENT', 'STAGE', 'SECTION')
             AND a.workflow_freeze_id IN (${placeholders(freezeIds.length)})`,
          freezeIds,
        )
      : [[]];
    const docApprovalSet = new Set<string>();
    const configuredLevelIds = new Map<string, Set<string>>();
    const approvalAuthsByKey = new Map<string, Set<string>>();
    const addApprovalMeta = (key: string, levelId: unknown, authorityName: unknown) => {
      if (levelId) {
        let levels = configuredLevelIds.get(key);
        if (!levels) {
          levels = new Set<string>();
          configuredLevelIds.set(key, levels);
        }
        levels.add(String(levelId));
      }
      const auth = String(authorityName || '').trim();
      if (auth) {
        let auths = approvalAuthsByKey.get(key);
        if (!auths) {
          auths = new Set<string>();
          approvalAuthsByKey.set(key, auths);
        }
        auths.add(auth);
      }
    };
    for (const r of docApprovalAssignments) {
      if (r.scope_type === 'DOCUMENT') {
        const k = `${r.workflow_freeze_id}:${r.stage_code}:${r.document_code}`;
        docApprovalSet.add(k);
        addApprovalMeta(`DOC:${k}`, r.level_id, r.authority_name);
      } else if (r.scope_type === 'STAGE') {
        const k = `${r.workflow_freeze_id}:${r.stage_code}`;
        addApprovalMeta(`STAGE:${k}`, r.level_id, r.authority_name);
      } else if (r.scope_type === 'SECTION' && r.section_code) {
        const k = `${r.workflow_freeze_id}:${r.stage_code}:${r.section_code}`;
        addApprovalMeta(`SECTION:${k}`, r.level_id, r.authority_name);
      }
    }
    const configuredLevelCount = new Map<string, number>();
    for (const [k, ids] of configuredLevelIds.entries()) {
      configuredLevelCount.set(k, ids.size);
    }

    // Fetch approval steps across visible applications to compute approval progress % per document/stage
    const [allApprovalSteps] = appIds.length
      ? await this.apps.pool.query<any[]>(
          `SELECT s.application_id, s.scope_type, s.stage_code, s.document_checklist_id, s.status, s.round_no
           FROM ${CRM.applicationApprovalSteps} s
           JOIN ${CRM.applications} a ON a.id = s.application_id AND a.deleted_at IS NULL
           WHERE s.status <> 'CANCELLED' AND s.application_id IN (${placeholders(appIds.length)})
           ORDER BY s.round_no DESC, s.sort_order ASC`,
          appIds,
        )
      : [[]];

    const docStepProgress = new Map<string, {round: number; approved: number; total: number}>();
    const stageStepProgress = new Map<string, {round: number; approved: number; total: number}>();
    for (const st of allApprovalSteps) {
      const round = Number(st.round_no || 1);
      if (st.scope_type === 'DOCUMENT' && st.document_checklist_id) {
        const key = `${st.application_id}:${st.document_checklist_id}`;
        const cur = docStepProgress.get(key);
        if (!cur || round > cur.round) {
          docStepProgress.set(key, {round, approved: st.status === 'APPROVED' ? 1 : 0, total: 1});
        } else if (round === cur.round) {
          cur.total += 1;
          if (st.status === 'APPROVED') cur.approved += 1;
        }
      } else if (st.scope_type === 'STAGE' && st.stage_code) {
        const key = `${st.application_id}:${st.stage_code}`;
        const cur = stageStepProgress.get(key);
        if (!cur || round > cur.round) {
          stageStepProgress.set(key, {round, approved: st.status === 'APPROVED' ? 1 : 0, total: 1});
        } else if (round === cur.round) {
          cur.total += 1;
          if (st.status === 'APPROVED') cur.approved += 1;
        }
      }
    }

    const [rejectedDeedRows] = appIds.length
      ? await this.apps.pool.query<any[]>(
          `SELECT d.id, d.application_id, d.deed_type, d.deed_number, d.approval_remarks, d.decided_by, d.decided_at, d.created_at
           FROM ${CRM.fapLegalDeeds} d
           JOIN ${CRM.applications} a ON a.id = d.application_id AND a.deleted_at IS NULL
           WHERE d.deleted_at IS NULL AND d.approval_status = 'REJECTED' AND d.application_id IN (${placeholders(appIds.length)})
           ORDER BY d.created_at ASC, d.id ASC`,
          appIds,
        )
      : [[]];

    const who = await userNames([
      ...checklistRows.map(r => r.decided_by),
      ...fileRows.map(r => r.uploaded_by),
      ...rejectedDeedRows.map(d => d.decided_by),
    ]);
    const rejectedDeedsByApp = new Map<string, any[]>();
    for (const d of rejectedDeedRows) {
      const typeLabel = String(d.deed_type || '').toUpperCase() === 'AMENDMENT' ? 'Amendment deed' : 'Establishment deed';
      const title = d.deed_number ? `${typeLabel} ${deedNoLabel(d.deed_number)}` : typeLabel;
      const item = {
        id: d.id,
        applicationId: d.application_id,
        deedType: d.deed_type,
        deedNumber: d.deed_number || null,
        title,
        approvalRemarks: d.approval_remarks ?? null,
        decidedBy: who(d.decided_by),
        decidedAt: d.decided_at ?? d.created_at ?? null,
      };
      rejectedDeedsByApp.set(d.application_id, [...(rejectedDeedsByApp.get(d.application_id) ?? []), item]);
    }
    const latestFileByChecklist = new Map<string, any>();
    for (const f of fileRows) {
      latestFileByChecklist.set(f.checklist_id, {
        id: f.id,
        fileName: f.original_file_name || f.file_name,
        storedFileName: f.file_name,
        fileSize: Number(f.file_size || 0),
        mimeType: f.mime_type,
        uploadedBy: who(f.uploaded_by),
        createdAt: f.uploaded_at || f.created_at,
      });
    }

    const holds = await this.documents.comparisonHolds();
    const [inboxMappings, [inboxSections]] = await Promise.all([
      this.documents.mappings(),
      this.db.pool.query<any[]>(`SELECT code,name FROM ${CRM.masterFormSections}`),
    ]);
    const inboxSectionNames = new Map<string, string>(inboxSections.map((r: any) => [r.code, r.name]));
    const isAppAdmin = actorHasApplicationAdminView(actor);
    const actorUserId = Number.isInteger(actor.portalUserId) && Number(actor.portalUserId) > 0 ? Number(actor.portalUserId) : null;
    const actorAuthSet = new Set((actor.authorities || []).map(a => String(a || '').trim()).filter(Boolean));
    const isOwnerOrPic = (app: any) =>
      actorUserId !== null && (Number(app.created_by) === actorUserId || Number(app.mkt_pic_id) === actorUserId);
    const hasAnyApprovalAuth = (key: string) => {
      const auths = approvalAuthsByKey.get(key);
      if (!auths) return false;
      for (const auth of auths) if (actorAuthSet.has(auth)) return true;
      return false;
    };
    const canSeeChecklistDoc = (d: any, app: any, mapping: any, hasOwnApproval: boolean) => {
      if (isAppAdmin || isOwnerOrPic(app)) return true;
      if (hasOwnApproval) {
        return hasAnyApprovalAuth(`DOC:${d.workflow_freeze_id}:${d.stage_code}:${d.document_code || d.code}`);
      }
      if (mapping?.inheritApproval && mapping.targetType === 'SECTION' && mapping.targetCode) {
        return hasAnyApprovalAuth(`SECTION:${d.workflow_freeze_id}:${d.stage_code}:${mapping.targetCode}`);
      }
      if (mapping?.inheritApproval && mapping.targetType === 'FORM') {
        return hasAnyApprovalAuth(`STAGE:${d.workflow_freeze_id}:${d.stage_code}`);
      }
      return false;
    };
    const canSeeRejectedDeeds = (app: any) => {
      if (isAppAdmin || isOwnerOrPic(app) || actorAuthSet.has('CRM_LEGAL_EDIT')) return true;
      return (app.stages || []).some((s: any) =>
        hasAnyApprovalAuth(`SECTION:${app.workflow_freeze_id}:${s.code}:LEGAL-DEEDS-AMENDMENTS`),
      );
    };

    const docsByApp = new Map<string, any[]>();
    for (const d of checklistRows) {
      const held = holds.get(d.id);
      const app = appMap.get(d.application_id);
      if (!app) continue;
      const docCodeUpper = String(d.code || '').toUpperCase();
      const isCustomDoc = !d.document_code && docCodeUpper.startsWith('CUSTOM_');
      const mapping = isCustomDoc ? undefined : inboxMappings.get(docCodeUpper);
      const hasOwnApproval = !isCustomDoc && docApprovalSet.has(`${d.workflow_freeze_id}:${d.stage_code}:${d.document_code || d.code}`);
      if (!canSeeChecklistDoc(d, app, mapping, hasOwnApproval)) continue;

      const list = docsByApp.get(d.application_id) || [];
      const currentFile = latestFileByChecklist.get(d.id) || null;
      const stageObj = (app.stages || []).find((s: any) => s.code === d.stage_code) || null;
      const stageStatus = stageObj?.status || null;
      const stageLocked = !!stageObj?.locked;

      const docProg = docStepProgress.get(`${d.application_id}:${d.id}`);
      const stProg = stageStepProgress.get(`${d.application_id}:${d.stage_code}`);
      const prog = hasOwnApproval ? docProg : stProg;
      const fallbackLevels = hasOwnApproval
        ? configuredLevelCount.get(`DOC:${d.workflow_freeze_id}:${d.stage_code}:${d.document_code || d.code}`) || 0
        : configuredLevelCount.get(`STAGE:${d.workflow_freeze_id}:${d.stage_code}`) || 0;

      const approvalProgress = isCustomDoc
        ? null
        : prog && prog.total > 0
          ? {
              approved: prog.approved,
              total: prog.total,
              percent: Math.round((prog.approved / prog.total) * 100),
            }
          : d.approval_status === 'APPROVED' || (!hasOwnApproval && stageStatus === 'APPROVED')
            ? {approved: Math.max(1, fallbackLevels), total: Math.max(1, fallbackLevels), percent: 100}
            : fallbackLevels > 0
              ? {approved: 0, total: fallbackLevels, percent: 0}
              : null;

      list.push({
        id: d.id,
        applicationId: d.application_id,
        documentCode: d.code,
        documentName: d.name,
        stageCode: d.stage_code,
        stageName: d.stage_name || d.stage_code,
        stageStatus,
        stageLocked,
        assignedRole: d.assigned_role || '-',
        isMandatory: !!d.is_mandatory,
        status: d.status,
        // held by the Document Comparison: the decision stored on the row is the document's own approval, which says nothing about that
        approvalStatus: held ?? d.approval_status,
        approvalRemarks: held ? null : d.approval_remarks ?? null,
        decidedBy: held ? null : who(d.decided_by),
        decidedAt: held ? null : d.decided_at ?? null,
        createdAt: d.created_at,
        currentFile,
        hasOwnApproval,
        approvalProgress: held ? null : approvalProgress,
        heldByComparison: !!held,
        ...this.uploadRule(inboxMappings.get(String(d.code || '').toUpperCase()), inboxSectionNames),
      });
      docsByApp.set(d.application_id, list);
    }

    const documentChecklist: any[] = [];
    let totalActionDocs = 0;

    for (const app of appRows) {
      const docs = docsByApp.get(app.id) || [];
      const rejectedDeeds = canSeeRejectedDeeds(app) ? rejectedDeedsByApp.get(app.id) || [] : [];
      const toFixCount = docs.filter(d => d.approvalStatus === 'REJECTED').length + rejectedDeeds.length;
      const missingCount = docs.filter(d => d.status === 'PENDING' && d.approvalStatus !== 'REJECTED').length;
      const readyCount = docs.filter(
        d => d.status !== 'PENDING' && d.approvalStatus !== 'APPROVED' && d.approvalStatus !== 'REJECTED',
      ).length;
      const uploadedCount = docs.filter(d => d.status !== 'PENDING').length;

      if (toFixCount === 0 && missingCount === 0 && readyCount === 0) continue;

      const activeStage =
        (app.stages || []).find((s: any) => s.status === 'NEEDS_CHANGES' || s.status === 'IN_PROGRESS') ||
        (app.stages || [])[0] ||
        null;

      const sortedDocs = [...docs].sort((a, b) => {
        const rank = (x: any) =>
          x.approvalStatus === 'REJECTED' ? 0 : x.status === 'PENDING' ? 1 : x.approvalStatus !== 'APPROVED' ? 2 : 3;
        return rank(a) - rank(b);
      });

      totalActionDocs += toFixCount + missingCount;
      documentChecklist.push({
        id: app.id,
        applicationNumber: app.application_number,
        companyName: app.company_name || 'Untitled',
        branchCode: app.branch_code || '',
        mktPicName: app.mkt_pic_name || (app.mkt_pic_id ? `User #${app.mkt_pic_id}` : '–'),
        stageCode: activeStage?.code || '',
        stageName: activeStage?.name || '',
        createdAt: app.created_at,
        updatedAt: app.updated_at || app.created_at,
        uploadedCount,
        totalCount: docs.length,
        toFixCount,
        missingCount,
        readyCount,
        docs: sortedDocs,
        rejectedDeeds,
      });
    }

    // 2. Submit tab: applications with unlocked stages in IN_PROGRESS or NEEDS_CHANGES (or ready documents)
    const canSubmitWorkflow = isAppAdmin || actorHasAuthority(actor, 'CRM_WORKFLOW_SUBMIT');
    const submitApps: any[] = [];
    if (canSubmitWorkflow) {
      for (const app of appRows) {
        const stages =
          isAppAdmin || isOwnerOrPic(app)
            ? (app.stages || []).filter(
                (s: any) => !s.locked && (s.status === 'IN_PROGRESS' || s.status === 'NEEDS_CHANGES'),
              )
            : [];
        const docsReadyForApproval = (docsByApp.get(app.id) || []).filter(
          d => d.hasOwnApproval && !d.heldByComparison && d.status !== 'PENDING' && (d.approvalStatus === 'NOT_STARTED' || d.approvalStatus === 'REJECTED'),
        );
        if (stages.length === 0 && docsReadyForApproval.length === 0) continue;
        submitApps.push({
          id: app.id,
          applicationNumber: app.application_number,
          companyName: app.company_name || 'Untitled',
          branchCode: app.branch_code || '',
          mktPicName: app.mkt_pic_name || (app.mkt_pic_id ? `User #${app.mkt_pic_id}` : '–'),
          createdAt: app.created_at,
          updatedAt: app.updated_at || app.created_at,
          stages,
          docsReadyForApproval,
        });
      }
    }

    // 3. Approvals tab: pending approval steps waiting for actor
    const stepIds = pendingApprovals.map((p: any) => p.stepId).filter(Boolean);
    const stepMetaMap = new Map<string, any>();
    if (stepIds.length > 0) {
      const ph = placeholders(stepIds.length);
      const [metaRows] = await this.apps.pool.query<any[]>(
        `SELECT id, scope_type, stage_code, section_code, subject_id, document_checklist_id, document_code, started_at, round_no
         FROM ${CRM.applicationApprovalSteps}
         WHERE id IN (${ph})`,
        stepIds,
      );
      for (const m of metaRows) stepMetaMap.set(m.id, m);
    }

    const approvalsByApp = new Map<string, any>();
    for (const p of pendingApprovals) {
      const app = appMap.get(p.applicationId);
      if (!app) continue;
      const meta = stepMetaMap.get(p.stepId) || {};
      let entry = approvalsByApp.get(p.applicationId);
      if (!entry) {
        entry = {
          id: app.id,
          applicationNumber: app.application_number,
          companyName: app.company_name || 'Untitled',
          branchCode: app.branch_code || '',
          mktPicName: app.mkt_pic_name || (app.mkt_pic_id ? `User #${app.mkt_pic_id}` : '–'),
          createdAt: app.created_at,
          updatedAt: app.updated_at || app.created_at,
          steps: [],
        };
        approvalsByApp.set(p.applicationId, entry);
      }
      entry.steps.push({
        stepId: p.stepId,
        name: p.name,
        authorityName: p.authorityName,
        scopeType: meta.scope_type || 'STAGE',
        stageCode: meta.stage_code || null,
        sectionCode: meta.section_code || null,
        subjectId: meta.subject_id || null,
        checklistId: meta.document_checklist_id || null,
        documentCode: meta.document_code || null,
        startedAt: meta.started_at || app.updated_at || app.created_at,
        roundNo: meta.round_no || 1,
      });
    }

    const approvalApps = Array.from(approvalsByApp.values());
    const approvalsCount = approvalApps.reduce((n, a) => n + a.steps.length, 0);

    return {
      documentChecklist,
      submitApps,
      approvalApps,
      counts: {
        documentChecklist: totalActionDocs,
        submit: submitApps.length,
        approvals: approvalsCount,
        total: totalActionDocs + submitApps.length + approvalsCount,
      },
    };
  }

  /* ---------- writes ---------- */

  /**
   * Where this workflow has an approval (a document, a section, a stage, a group), with the name of the approval and its levels (who approves,
   * in order; rows of one level approve together). The screens show it before anything is submitted.
   */
  private async approvalPlaces(workflowFreezeId: string) {
    const [rows] = await this.db.pool.query<any[]>(
      `SELECT a.id,a.scope_type,a.stage_code,a.group_code,a.section_code,a.document_code,a.approval_code,f.name AS approval_name,l.level_no,l.authority_name,l.is_pic_marketing
       FROM ${CRM.frozenWorkflowApprovalAssignments} a
       LEFT JOIN ${CRM.frozenApprovals} f ON f.id=a.approval_freeze_id
       LEFT JOIN ${CRM.frozenApprovalLevels} l ON l.approval_freeze_id=a.approval_freeze_id
       WHERE a.workflow_freeze_id=? ORDER BY a.scope_type,a.code,l.level_no,l.authority_name`,
      [workflowFreezeId],
    );
    const places = new Map<string, any>();
    for (const r of rows) {
      const place =
        places.get(r.id) ??
        places
          .set(r.id, {
            scope: r.scope_type,
            stageCode: r.stage_code,
            groupCode: r.group_code,
            sectionCode: r.section_code,
            documentCode: r.document_code,
            approvalCode: r.approval_code,
            approvalName: r.approval_name,
            levels: [] as {levelNo: number; authorityName: string; isPicMarketing: boolean}[],
          })
          .get(r.id);
      if (r.level_no !== null) place.levels.push({levelNo: Number(r.level_no), authorityName: r.authority_name || '', isPicMarketing: !!r.is_pic_marketing});
    }
    return [...places.values()];
  }

  async create(body: Record<string, any>, actor: Actor) {
    const customerId: string | null = body.customerId ? String(body.customerId) : null;
    const existing = customerId ? await this.partners.get(customerId) : null;
    ensure(!customerId || existing, 'Customer not found', 404);
    // a company name that is not text (a number such as 1e400 became 'Infinity') is refused (BUG-011)
    for (const v of [body.companyName, body.customer?.companyName]) ensure(v === undefined || v === null || typeof v === 'string', 'Company name must be text', 422);
    const customer = {...(existing?.customer || {}), ...(body.customer || {})};
    if (body.companyName && !customer.companyName) customer.companyName = body.companyName;
    if (customer.companyName) customer.companyName = formatCompanyName(String(customer.companyName).trim());
    ensure(String(customer.companyName || '').trim(), 'Company name is required');
    // a new or changed company name passes the business rules of the field (Master Data); the stored name of a known customer stays valid
    if (customer.companyName !== (existing?.customer as {companyName?: string} | undefined)?.companyName) {
      const broken = newValueRuleBreak(await loadAttachedRules(this.db.pool), COMPANY_NAME_FIELD, customer.companyName);
      ensure(!broken, broken, 422);
    }
    // The PIC Marketing is the account that enters the application unless another user is chosen (see mktPicId below); a PIC that cannot be found is refused when the first approval starts.
    const profile = {...(existing?.profile || {}), ...body};
    const asked = String(body.customerCategory || body.customerStatus || (customerId ? 'EXISTING' : 'NEW')).trim().toUpperCase();
    // a category that is neither NEW nor EXISTING is refused (it used to become NEW without a word)
    ensure(asked === 'NEW' || asked === 'EXISTING', 'The customer category must be NEW or EXISTING', 422);
    const category: 'NEW' | 'EXISTING' = asked === 'EXISTING' ? 'EXISTING' : 'NEW';
    const workflowFreezeId = await this.config.activeFreezeId();
    const stage = (await this.config.load(workflowFreezeId)).stages[0];
    ensure(stage, 'The active workflow has no stage yet.', 500);
    const id = crypto.randomUUID();
    const partnerId = customerId || crypto.randomUUID();
    const today = businessToday();
    // No FAP number is made here: Pre-analysis can run first, and the number is generated on demand (generateFapNumber).
    let applicationNumber = '';
    // The number is taken under a named lock, held until the application is stored, so two users never get the same one.
    await this.db.withNamedLock(
      APPLICATION_NUMBER_LOCK,
      () =>
        this.db.transaction(async conn => {
          await this.partners.saveFromApplication(conn, partnerId, customer, profile, by(actor));
          applicationNumber = await this.apps.nextApplicationNumber(conn, today, await this.partners.customerNo(conn, partnerId));
          await this.apps.insert(
            conn,
            {
              id,
              applicationNumber,
              applicationDate: today,
              customerId: partnerId,
              customerCategory: category,
              branchId: await this.ids.idOf('branch', profile.branchCode, conn),
              workflowFreezeId,
              // the PIC Marketing is the account that enters the application, unless another user is chosen
              mktPicId: Number.isInteger(Number(body.mktPicId)) && Number(body.mktPicId) > 0 ? Number(body.mktPicId) : Number(actor.portalUserId) > 0 ? Number(actor.portalUserId) : null,
            },
            actor,
          );
          await this.profiles.saveProfile(conn, id, customer, profile, by(actor));
          if (body.npwpPerusahaan && typeof body.npwpPerusahaan === 'object') {
            await this.npwpPerusahaan.upsertForApplication(id, body.npwpPerusahaan, by(actor), conn);
          }
          await this.documents.seedChecklist(conn, id, workflowFreezeId, by(actor));
        }),
      'Another application is being created. Try again.',
    );
    const company = String(customer.companyName).trim();
    const categoryName = category === 'EXISTING' ? 'Existing Customer' : 'New Customer';
    await recordActivity(
      {
        applicationId: id,
        ...ACTIVITY_ITEM.form,
        actionType: 'CREATE',
        title: `Created new application ${applicationNumber} for ${company}`,
        details: `Category: ${categoryName}. Application Number: ${applicationNumber}. Status: Not started.`,
      },
      actor,
    );
    return this.detailOr404(id, actor);
  }

  /**
   * A save made from a view of the application that is older than the stored one is refused (409), so one user does
   * not silently overwrite what another user saved meanwhile. `expected` is the `updatedAt` the screen loaded; without
   * it nothing is checked. It only counts as a conflict when someone else made the last change: the user's own actions
   * (upload, status change, a save from another tab) also move `updated_at` and must not block their next save.
   */
  private async assertFresh(app: any, expected: unknown, actor: Actor) {
    if (expected === undefined || expected === null || expected === '') return;
    const seen = (expected instanceof Date ? expected : new Date(String(expected))).getTime();
    ensure(Number.isFinite(seen), 'expectedUpdatedAt is not valid.', 422);
    const same = seen === new Date(app.updated_at).getTime() || Number(app.updated_by) === by(actor);
    const time = new Date(app.updated_at).toLocaleTimeString('en-GB', {hour: '2-digit', minute: '2-digit', timeZone: BUSINESS_TIME_ZONE});
    if (!same) {
      const other = (await userName(app.updated_by)) || 'another user';
      throw new Problem(
        409,
        `This application was changed by ${other} at ${time}. Your changes were not saved. Copy what you need, then reload the page to see the latest data.`,
      );
    }
  }

  /** Submitting the stage that shows the FAP form locks the form (the frozen copy is made at that moment); a rejection of the stage opens it again. */
  private assertFapFormOpen(app: any) {
    if (Number(app.is_fap_form_locked)) {
      throw new Problem(409, 'The FAP form is locked because it was submitted for approval. It opens again if rejected.', [], undefined, 'LOCKED');
    }
  }

  /**
   * The approval of the Document Comparison section as its panel shows it (null when the workflow has none). It has its own state: when the FAP
   * document also has an approval of its own, that one is finished first and the checklist follows only it.
   */
  private comparisonApproval(templates: {scope: string; sectionCode?: string | null; documentCode?: string | null}[], current: any[], fap: any, profile: ComparisonProfile = FAP_PROFILE) {
    if (!templates.some(t => t.scope === 'SECTION' && t.sectionCode === profile.section)) return null;
    const round = current.find(c => c.scope === 'SECTION' && c.sectionCode === profile.section && !c.subjectId);
    const steps: any[] = round?.steps || [];
    const state = comparisonState(steps, (fap?.files || []).map((f: any) => f.createdAt));
    const documentFirst = templates.some(t => t.scope === 'DOCUMENT' && t.documentCode === profile.document) && fap?.approvalStatus !== 'APPROVED';
    const blockedReason = !(fap?.files || []).length
      ? `Upload the signed ${profile.documentName} document first.`
      : documentFirst
        ? `Approve the ${profile.documentName} document in the Document Checklist first.`
        : null;
    return {state, blockedReason};
  }

  /**
   * With no approval on the Document Comparison nor on the FAP document, the signed file is only submitted: nobody decides on it. Null when the
   * workflow has one of those approvals (or no FAP document). Submitted = the review of the current file is closed (by this button or by the
   * submit of the FAP stage); a new file starts not submitted.
   */
  private async fapSubmitState(applicationId: string, templates: {scope: string; sectionCode?: string | null; documentCode?: string | null}[], fap: any, fapStage?: any) {
    const approved = templates.some(t => (t.scope === 'SECTION' && t.sectionCode === COMPARISON_SECTION) || (t.scope === 'DOCUMENT' && t.documentCode === FAP_DOCUMENT));
    if (approved || !fap) return null;
    const files: any[] = fap.files || [];
    const file = files.find(f => f.isCurrent) || files[files.length - 1];
    const review: any = file ? await this.fapOcr.read(applicationId, file.id) : null;
    // the stage was rejected after the submit: the document needs changes, so it is open again
    const reopened = fapStage?.approval_status === 'REJECTED' && new Date(review?.reviewedAt || 0) <= new Date(fapStage.decided_at || 0);
    const submitted = review?.status === 'APPROVED' && !reopened;
    return {submitted, by: submitted ? review.reviewedBy : null, at: submitted ? review.reviewedAt : null, hasFile: !!file, hasReview: !!review};
  }

  /**
   * The comparison of the current signed file stays as it is (no new scan, stored differences not re-checked) once it was handed in: its own
   * approval is running or done, or without that approval the FAP document is in approval, approved or submitted; and once the FAP form is
   * the FAP stage is approved. A rejection or a new file opens it again.
   */
  private comparisonLocked(templates: {scope: string; sectionCode?: string | null; documentCode?: string | null}[], current: any[], fap: any, fapSubmit: any, stageApproved: boolean, profile: ComparisonProfile = FAP_PROFILE) {
    if (stageApproved || fapSubmit?.submitted) return true;
    const comparison = this.comparisonApproval(templates, current, fap, profile);
    if (comparison) return comparison.state === 'OPEN' || comparison.state === 'APPROVED';
    return fap?.approvalStatus === 'IN_APPROVAL' || fap?.approvalStatus === 'APPROVED';
  }

  /**
   * True when the current signed file's Re-scan OCR and verification remarks are permanently locked because that file has already been
   * submitted (even if rejected later — only uploading a new file starts an unlocked comparison).
   */
  private async isComparisonFileSubmitted(
    doc: any,
    stageCode: string | undefined,
    rounds: any[],
    profile: ComparisonProfile,
    locked: boolean,
  ): Promise<boolean> {
    if (locked) return true;
    const files: any[] = doc?.files || [];
    const file = files.find(f => f.isCurrent) || files[files.length - 1];
    if (!file?.id) return false;
    if (comparisonFileSubmittedInRounds(doc, profile.section, stageCode, rounds)) return true;
    return this.documents.wasSubmitted(this.db.pool, file.id);
  }

  /** A document linked to a form or section shows that approval only once it has a file: nothing is approved for a document that is not there. */
  private withoutFileNotApproved(documents: any[]) {
    return documents.map(d => {
      if (!d.approval?.inheritedFrom || (d.files || []).length) return d;
      const steps = (d.approval.steps || []).map((s: any) => ({...s, status: 'NOT_STARTED', reopened: false, reopenedBy: null, decisions: []}));
      return {...d, approvalStatus: 'NOT_STARTED', approval: {...d.approval, steps, state: 'NOT_STARTED', reopened: false, again: false, afterRejection: false}};
    });
  }

  /**
   * Whether the Document Checklist may upload a document (crm_master_mapping_documents.block_manual_upload) and, if not, where it comes in
   * instead: the name of the Document Comparison for the signed FAP, null for a document that comes in with its form.
   */
  private uploadRule(mapping: {targetType?: string; targetCode: string; blockManualUpload: boolean} | undefined, sectionNames: Map<string, string>) {
    const blockManualUpload = !!mapping?.blockManualUpload;
    const uploadVia = blockManualUpload && comparisonProfileOfSection(mapping!.targetCode) ? sectionNames.get(mapping!.targetCode) || mapping!.targetCode : null;
    return {
      blockManualUpload,
      uploadVia,
      mappedSection: mapping?.targetType === 'SECTION' ? mapping.targetCode : null,
      mappedForm: mapping?.targetType === 'FORM' ? mapping.targetCode : null,
    };
  }

  /** The files of the checklist with what is locked (see workflow/file-locks): worked out from the stage submits, the deeds and the plain FAP submit. */
  private lockDocuments(
    documents: any[],
    c: {cfg: WorkflowConfig; progress: any[]; raw: any; rounds: any[]; docMappings: Map<string, any>; legal: any; fapStageProgress: any; fapSubmit: any; fapStage: FapStage; paSubmit?: any; paStage?: FapStage},
  ) {
    const submittedAt = (stageCode?: string | null) => c.progress.find((p: any) => p.stage_code === stageCode)?.submitted_at ?? null;
    const deeds = ((c.legal.deeds || []) as any[]).map(d => {
      const round = (c.raw.steps as any[]).filter(s => s.scope === 'SECTION' && s.sectionCode === DEED_SECTION && s.subjectId === d.id && s.startedAt);
      const newest = Math.max(0, ...round.map(s => Number(s.roundNo)));
      const started = round.filter(s => Number(s.roundNo) === newest).map(s => new Date(s.startedAt).getTime());
      const asked = started.length ? new Date(Math.min(...started)) : d.approvedAt ?? null;
      return {frozen: !!d.frozen, submittedAt: d.frozen ? asked : null, stakeholderIds: (d.stakeholders || []).map((s: any) => s.id)};
    });
    const ownStage = (stageCode?: string | null): FapStage => {
      if (!stageCode) return c.fapStage;
      // a stage that has no progress row yet is not started: open
      const p = c.progress.find((x: any) => x.stage_code === stageCode);
      return {locked: !!p?.is_locked, lockedAt: p?.submitted_at ?? null, closed: !!p?.completed_at};
    };
    return documents.map(d => {
      const mapping = d.documentCode ? c.docMappings.get(String(d.documentCode).toUpperCase()) : undefined;
      const parentStage = mapping?.targetType === 'FORM' ? c.cfg.stages.find(s => s.formCode === mapping.targetCode)?.code : null;
      const ofDeeds = mapping?.targetCode === DEED_SECTION;
      const profile = comparisonProfileOfDocument(d.documentCode);
      const submitOf = profile?.key === 'pa' ? c.paSubmit : c.fapSubmit;
      const stageOf: FapStage = profile?.key === 'pa' ? c.paStage! : c.fapStage;
      const plainFile = profile && submitOf?.submitted ? d.files?.find((f: any) => f.isCurrent) || d.files?.[d.files.length - 1] : null;
      const locks = lockDocument(d, {
        ownApproval: c.raw.templates.some((t: any) => t.scope === 'DOCUMENT' && t.stageCode === d.stageCode && t.documentCode === d.documentCode),
        stageSubmittedAt: [submittedAt(d.stageCode), submittedAt(parentStage), ofDeeds ? c.fapStageProgress?.submitted_at : null],
        submittedFileId: plainFile?.id,
        // a document with no form or section closes with its own stage (the FAP stage when it has none)
        fapStage: mapping || profile ? stageOf : ownStage(d.stageCode),
        deeds: ofDeeds ? deeds : undefined,
      });
      if (!profile) return locks;
      // the signed document (FAP, Pre-analysis) is one file: a new one takes its place until the stage is approved, except while an approval about it runs
      const running = d.approvalStatus === 'IN_APPROVAL' || this.comparisonApproval(c.raw.templates, c.rounds, d, profile)?.state === 'OPEN';
      // the signed file also closes when its stage is submitted (what was rejected opens again with the stage)
      return {...locks, replaceLocked: stageOf.closed || stageOf.locked || running};
    });
  }

  /** The approval levels of each file (see workflow/file-approval): from the rounds of whatever approves the document. */
  private fileApprovals(documents: any[], c: {cfg: WorkflowConfig; approval: any; legal: any}) {
    const rounds: any[] = [...(c.approval.current || []), ...(c.approval.history || [])];
    return documents.map(d => {
      const parent = d.approval?.inheritedFrom;
      return withFileApproval(d, (file: any): Round[] => {
        if (!parent) return rounds.filter(r => r.scope === 'DOCUMENT' && r.checklistId === d.id);
        if (parent.type === 'FORM') {
          const stage = c.cfg.stages.find(s => s.formCode === parent.code)?.code;
          return rounds.filter(r => r.scope === 'STAGE' && r.stageCode === stage);
        }
        // a stakeholder's document is approved with the deed that holds the stakeholder
        const deeds = file.stakeholderId ? ((c.legal.deeds || []) as any[]).filter(x => (x.stakeholders || []).some((s: any) => s.id === file.stakeholderId)).map(x => x.id) : [];
        return rounds.filter(r => r.scope === 'SECTION' && r.sectionCode === parent.code && (!deeds.length || deeds.includes(r.subjectId)));
      });
    });
  }

  /**
   * With no approval on the Pre-analysis document (nor on its comparison section) the signed file is only submitted: nobody decides on it. Null when the
   * workflow has an approval for it. Submitted = the review of the current file is closed; a rejection of the Pre-analysis stage afterwards opens it again.
   */
  private async paSubmitState(applicationId: string, templates: {scope: string; sectionCode?: string | null; documentCode?: string | null}[], pa: any, paStage?: any) {
    const approved = templates.some(t => (t.scope === 'SECTION' && t.sectionCode === PA_PROFILE.section) || (t.scope === 'DOCUMENT' && t.documentCode === PA_DOCUMENT));
    if (approved || !pa) return null;
    const files: any[] = pa.files || [];
    const file = files.find(f => f.isCurrent) || files[files.length - 1];
    const review: any = file ? await this.paOcr.read(applicationId, file.id) : null;
    const reopened = paStage?.approval_status === 'REJECTED' && new Date(review?.reviewedAt || 0) <= new Date(paStage.decided_at || 0);
    const submitted = review?.status === 'APPROVED' && !reopened;
    return {submitted, by: submitted ? review.reviewedBy : null, at: submitted ? review.reviewedAt : null, hasFile: !!file, hasReview: !!review};
  }

  /** "Submit Pre-analysis Document" for a workflow without that approval: closes the review of the current signed file, so it shows as submitted. */
  async submitPaDocument(id: string, actor: Actor) {
    const app = await this.apps.get(id);
    ensure(app, 'Application not found', 404);
    // who cannot see the application learns nothing about its workflow (403 before any check of the document), the same as the FAP
    await assertCanViewApplication(this.db.pool, actor, app);
    const {templates} = await this.approvals.raw(id, app.workflow_freeze_id);
    const docs = await this.documents.read(id);
    const pa = docs.find(d => d.documentCode === PA_DOCUMENT);
    const cfg = await this.config.load(app.workflow_freeze_id);
    const paStageCode = cfg.stages.find(s => screenOfForm(s.formCode) === 'PRE_ANALYSIS')?.code;
    const progress = await this.apps.stageProgress(id);
    const state = await this.paSubmitState(id, templates, pa, progress.find((p: any) => p.stage_code === paStageCode));
    ensure(state, 'This document is submitted through its approval.', 422);
    ensure(state.hasFile, 'Upload the signed Pre-analysis document first.', 422);
    ensure(state.hasReview, 'The scan of this file is not ready yet. Try again in a moment, or run Re-scan OCR.', 422);
    ensure(!state.submitted, 'This file is already submitted.', 409, undefined, 'LOCKED');
    const file = pa!.files.find((f: any) => f.isCurrent) || pa!.files[pa!.files.length - 1];
    await this.paOcr.close(id, file.id, undefined, by(actor));
    await recordActivity(
      {applicationId: id, ...ACTIVITY_ITEM.paComparison, actionType: 'SUBMIT', title: 'Signed Pre-analysis submitted', details: 'No approval step for this document.'},
      actor,
    );
    return this.detailOr404(id, actor);
  }

  /** "Submit FAP Document" for a workflow without that approval: closes the review of the current signed file, so it shows as submitted. */
  async submitFapDocument(id: string, actor: Actor) {
    const app = await this.apps.get(id);
    ensure(app, 'Application not found', 404);
    await assertCanViewApplication(this.db.pool, actor, app);
    const {templates} = await this.approvals.raw(id, app.workflow_freeze_id);
    const {fap} = await this.documents.currentFapFile(id);
    const cfg = await this.config.load(app.workflow_freeze_id);
    const fapStageCode = cfg.stages.find(s => screenOfForm(s.formCode) === 'FAP')?.code;
    const progress = await this.apps.stageProgress(id);
    const state = await this.fapSubmitState(id, templates, fap, progress.find((p: any) => p.stage_code === fapStageCode));
    ensure(state, 'This document is submitted through its approval.', 422);
    ensure(state.hasFile, 'Upload the signed FAP document first.', 422);
    ensure(state.hasReview, 'The scan of this file is not ready yet. Try again in a moment, or run Re-scan OCR.', 422);
    ensure(!state.submitted, 'This file is already submitted.', 409, undefined, 'LOCKED');
    await this.db.transaction(conn => this.closeFapReview(conn, id, actor));
    await recordActivity(
      {applicationId: id, ...ACTIVITY_ITEM.comparison, actionType: 'SUBMIT', title: 'Signed FAP submitted', details: 'No approval step for this document.'},
      actor,
    );
    return this.detailOr404(id, actor);
  }

  /** Has the FAP document an approval of its own in this workflow? Then the checklist follows that one, not the Document Comparison. */
  private async fapHasOwnApproval(conn: any, workflowFreezeId: string, profile: ComparisonProfile = FAP_PROFILE) {
    const [rows] = await conn.query(
      `SELECT 1 FROM ${CRM.frozenWorkflowApprovalAssignments} WHERE workflow_freeze_id=? AND scope_type='DOCUMENT' AND document_code='${profile.document}' LIMIT 1`,
      [workflowFreezeId],
    );
    return (rows as any[]).length > 0;
  }

  async saveCustomerAndContact(
    id: string,
    body: Record<string, any>,
    actor: Actor,
    expectedUpdatedAt?: unknown,
    options?: {skipTouch?: boolean; conn?: any; current?: any},
  ) {
    const current = options?.current ?? (await this.detailOr404(id, actor));
    const customer = {...(current.customer || {}), ...(body.customer || {})};
    const profile = {...current, ...(body.profile || {})};
    const category: 'NEW' | 'EXISTING' = profile.customerStatus === 'EXISTING' ? 'EXISTING' : 'NEW';
    const run = async (conn: any) => {
      const app = await this.apps.get(id, conn, true);
      ensure(app, 'Application not found', 404);
      await assertCanViewApplication(this.db.pool, actor, app);
      this.assertFapFormOpen(app);
      await this.assertFresh(app, expectedUpdatedAt, actor);
      let changed = await this.profiles.saveProfile(conn, id, customer, profile, by(actor));
      changed = (await this.partners.saveFromApplication(conn, app.business_partner_id, customer, profile, by(actor))) || changed;
      if (body.pic) changed = (await this.profiles.saveContact(conn, id, body.pic, by(actor))) || changed;
      if (body.npwpPerusahaan && typeof body.npwpPerusahaan === 'object') {
        await this.npwpPerusahaan.upsertForApplication(id, body.npwpPerusahaan, by(actor), conn);
        changed = true;
      }
      const branchId = await this.ids.idOf('branch', profile.branchCode, conn);
      if (branchId !== app.branch_id || category !== app.customer_category) {
        await this.apps.update(conn, id, {branch_id: branchId, customer_category: category}, by(actor));
        changed = true;
      }
      if (changed) {
        if (!options?.skipTouch) await this.touchScreenStage(conn, id, 'FAP', actor);
        await this.apps.touch(conn, id, by(actor));
      }
    };
    await (options?.conn ? run(options.conn) : this.db.transaction(run));
  }

  /**
   * Every number field (field-types.ts) of a page-1 save must hold a number of its kind (no letters, no extra decimals, no minus
   * where none is allowed). Called before anything of the request is written, so a refused save changes nothing.
   */
  assertNumberInputs(body: Record<string, any>) {
    let terms = body.financingProposal;
    if (terms === undefined && typeof body.profile?.financingProposalJson === 'string') {
      try {
        terms = JSON.parse(body.profile.financingProposalJson || '{}');
      } catch {
        terms = undefined; // refused as invalid JSON by saveFapSections
      }
    }
    try {
      validateNumberInputs({
        'Bank facilities': body.bankReferences,
        'Financing proposal': body.proposal,
        'Proposal terms': terms,
        'Financial statements': body.financialStatements,
      });
    } catch (err: any) {
      throw new Problem(422, err?.message || 'A number field holds a value that is not a number.');
    }
  }

  /**
   * The application detail as it will look after a page-1 save: only the parts the body writes are replaced, read back the way they are
   * stored (the business rules check what the save stores).
   */
  pageOneAfter(before: any, body: Record<string, any>) {
    let terms = body.financingProposal;
    if (terms === undefined && typeof body.profile?.financingProposalJson === 'string') {
      try {
        terms = JSON.parse(body.profile.financingProposalJson || '{}');
      } catch {
        terms = undefined;
      }
    }
    const profile = body.profile && typeof body.profile === 'object' ? body.profile : {};
    const form = terms && typeof terms === 'object' ? terms : undefined;
    const sent = body.proposal && typeof body.proposal === 'object' ? body.proposal : undefined;
    const proposal = sent ? {...(before.proposal || {}), ...sent} : before.proposal;
    let financingProposal = form ?? before.financingProposal;
    // Facility Proposed and the terms are stored from the proposal summary (body.proposal), not from the form copy: read them back from it
    if (sent || form)
      financingProposal = {
        ...(financingProposal || {}),
        ...proposalCardsAfterSave(proposal || {}, form?.facilityProposed?.financingValue, before.financingProposal?.facilityProposed?.financingValue),
      };
    return {
      ...before,
      ...profile,
      // the page-1 save never writes the deeds or the Pre-analysis: a copy in the profile is not stored
      legal: before.legal,
      preAnalysis: before.preAnalysis,
      customer: {...(before.customer || {}), ...(body.customer || {})},
      pic: body.pic ? {...(before.pic || {}), ...body.pic} : before.pic,
      projects: Array.isArray(body.projects) ? body.projects : before.projects,
      bankReferences: Array.isArray(body.bankReferences) ? body.bankReferences : before.bankReferences,
      financialStatements: Array.isArray(body.financialStatements) ? body.financialStatements : before.financialStatements,
      proposal,
      financingProposal,
      financingPurposeDetail: body.financingPurposeDetail ?? profile.financingPurposeDetail ?? before.financingPurposeDetail,
    };
  }

  /**
   * Refuses a save when a value the user changed breaks a business rule (Master Data > Business Rules). Values already stored stay valid.
   * `target` is the screen the save is from (FAP_FORM, LEGAL or PRE_ANALYSIS): only the rules of fields on that screen are checked.
   */
  async assertBusinessRules(before: any, after: any, target: 'FAP_FORM' | 'LEGAL' | 'PRE_ANALYSIS') {
    const rules = await loadAttachedRules(this.db.pool);
    if (!rules.length) return;
    const breaks = changedRuleBreaks(before, after, rules, target);
    if (!breaks.length) return;
    throw new Problem(
      422,
      breaks.length === 1 ? breaks[0] : `${breaks.length} values break a business rule: ${breaks.join('; ')}`,
      breaks.map(detail => ({field: 'businessRule', detail})),
    );
  }

  /**
   * FAP sections 05–09 (financing purposes, projects, bank facilities, financing proposal with units and terms,
   * document requirements, financial statements). Only the sections present in the body are written.
   */
  async saveFapSections(
    id: string,
    body: Record<string, any>,
    actor: Actor,
    expectedUpdatedAt?: unknown,
    options?: {skipTouch?: boolean; conn?: any},
  ) {
    const profile = body.profile || {};
    let financingProposal = body.financingProposal;
    if (financingProposal === undefined && profile.financingProposalJson !== undefined) {
      try {
        financingProposal =
          typeof profile.financingProposalJson === 'string'
            ? JSON.parse(profile.financingProposalJson || '{}')
            : profile.financingProposalJson;
      } catch {
        ensure(false, 'Financing proposal is not valid JSON.', 422);
      }
    }
    const editStatements = Array.isArray(body.financialStatements);
    const run = async (conn: any) => {
      const app = await this.apps.get(id, conn, true);
      ensure(app, 'Application not found', 404);
      await assertCanViewApplication(this.db.pool, actor, app);
      // sections 05-08 belong to the FAP form and are locked with it; the financial statements (09) have their own rule below
      if (Array.isArray(body.projects) || Array.isArray(body.bankReferences) || body.proposal || financingProposal || (profile.financingPurposeDetail ?? body.financingPurposeDetail) !== undefined) this.assertFapFormOpen(app);
      await this.assertFresh(app, expectedUpdatedAt, actor);
      await this.fap.save(
        conn,
        id,
        {
          projects: Array.isArray(body.projects) ? body.projects : undefined,
          bankReferences: Array.isArray(body.bankReferences) ? body.bankReferences : undefined,
          proposal: body.proposal ?? undefined,
          financingProposal: financingProposal ?? undefined,
          financingPurposeDetail: profile.financingPurposeDetail ?? body.financingPurposeDetail,
        },
        by(actor),
      );
      if (editStatements) {
        ensure(
          await this.canEditStatements(app, actor, conn),
          'Financial statements are locked at this workflow stage',
          403,
        );
        await this.statements.save(conn, id, body.financialStatements, by(actor));
      }
      if (!options?.skipTouch) {
        await this.touchScreenStage(conn, id, 'FAP', actor);
        await this.apps.touch(conn, id, by(actor));
      }
    };
    await (options?.conn ? run(options.conn) : this.db.transaction(run));
  }

  /** Atomic page-1 save: wraps profile/PIC and FAP sections 05-09 in a single DB transaction. */
  async saveProfilePage(id: string, body: Record<string, any>, actor: Actor, before: any, checked: boolean) {
    await this.db.transaction(async conn => {
      if (checked) {
        await this.saveCustomerAndContact(id, body, actor, body.expectedUpdatedAt, {skipTouch: true, conn, current: before});
      }
      await this.saveFapSections(id, body, actor, checked ? undefined : body.expectedUpdatedAt, {skipTouch: true, conn});
    });
  }

  /** Financial statements can be edited while the application is not yet APPROVED by users holding `CRM_FINANCIAL_EDIT`. */
  private async canEditStatements(app: any, actor: Actor, conn?: any) {
    if (!(actor.authorities || []).includes('CRM_FINANCIAL_EDIT')) return false;
    return (await this.approvals.stateFor(app.id, app.workflow_freeze_id, conn)) !== 'APPROVED';
  }

  /**
   * Generates the FAP number of an application that has none (the next free one of the year). A named lock, on its own
   * connection, is held until the number is stored, so two users never get the same number.
   */
  async generateFapNumber(id: string, actor: Actor) {
    const app = await this.apps.get(id);
    ensure(app, 'Application not found', 404);
    await assertCanViewApplication(this.db.pool, actor, app);
    const cfg = await this.config.load(app.workflow_freeze_id);
    ensure(!app.fap_registration_number, 'This application already has a FAP number.', 409, undefined, 'DUPLICATE');
    const today = businessToday();
    let fapNumber = '';
    await this.db.withNamedLock(
      fapNumberLock(today.slice(0, 4)),
      () =>
        this.db.transaction(async conn => {
          fapNumber = await this.apps.nextFapNumber(conn, today);
          ensure(await this.apps.setFapNumber(conn, id, fapNumber, actor), 'This application already has a FAP number.', 409, undefined, 'DUPLICATE');
          // the number is not FAP work (Pre-analysis asks for it too): the FAP stage is not marked as started
        }),
      'Another FAP number is being generated. Try again.',
    );
    await recordActivity(
      {
        applicationId: id,
        stageCode: cfg.stages[0]?.code,
        ...ACTIVITY_ITEM.form,
        actionType: 'UPDATE',
        title: `FAP number generated: ${fapNumber}`,
        details: 'The FAP number was generated on request.',
        changes: [{label: 'FAP Number', newValue: fapNumber}],
      },
      actor,
    );
    return this.detailOr404(id, actor);
  }

  /**
   * Submits a stage: locks it (and the FAP form when the stage shows it, with a frozen copy), then starts the approval of the stage,
   * and of its group once every stage of the group is submitted. A stage without approval steps is simply done. After a rejection
   * the stage is open again and this is the resubmit: a new round of approval starts from its first step.
   */
  async submitStage(id: string, stageCode: string, actor: Actor, remarks?: string) {
    const app0 = await this.apps.get(id);
    ensure(app0, 'Application not found', 404);
    await assertCanViewApplication(this.db.pool, actor, app0);
    const cfg = await this.config.load(app0.workflow_freeze_id);
    const stage = cfg.stageByCode.get(stageCode);
    ensure(stage, `Stage ${stageCode} is not in this application's workflow.`, 404);
    const shows = (st: {formCode: string | null}) => screenOfForm(st.formCode) === 'FAP';
    // a signed Pre-analysis that is still being read would write its result into the stage after it is locked: wait a moment for it, else ask to try again
    if (screenOfForm(stage.formCode) === 'PRE_ANALYSIS')
      ensure(await this.paScans.settle(id, 20_000), 'The signed Pre-analysis is still being read. Try again in a moment.', 409, undefined, 'LOCKED');
    let pending: AppStep[] = [];
    // What this stage still lacks (its required fields, mandatory documents, and the deeds when they belong to it), read before the transaction
    const gaps: {target: string; label: string; detail?: string}[] = [
      ...(await this.approvalGaps(id, app0, stage.code)),
      // read before the transaction: the read of the form as it is now locks the application row in a transaction of its own
      ...(await this.comparisonStaleGaps(id, stage.formCode, stage.code, actor)).map(({message: _m, ...g}) => g),
    ];
    // The FAP number is no longer a precondition of any stage. Submitting the stage that shows the FAP form makes the number when the application has none yet
    // (the frozen FAP needs one); it can also be generated earlier with the button of the FAP form.
    // ... but only when nothing else stops this submit (a refused submit must not use up a number)
    if (shows(stage) && !app0.fap_registration_number && !gaps.length) {
      const raw0 = await this.approvals.raw(id, app0.workflow_freeze_id);
      const gate = this.submitGate(cfg, await this.apps.stageProgress(id), raw0.templates, raw0.steps, stage);
      const waiting0 = gate === null ? await this.submitBlockers(this.db.pool, id, app0.workflow_freeze_id, stage.code) : [];
      if (gate === null && !waiting0.length) await this.generateFapNumber(id, actor);
    }
    const finalGaps = await this.approvalGaps(id, app0);
    await this.db.transaction(async conn => {
      const app = await this.apps.get(id, conn, true);
      ensure(app, 'Application not found', 404);
      await assertCanViewApplication(this.db.pool, actor, app);
      const progress = await this.apps.stageProgress(id, conn);
      const raw = await this.approvals.raw(id, app.workflow_freeze_id, conn);
      // a document the workflow offers and the application does not have a row for yet gets it now (idempotent)
      await this.documents.seedChecklist(conn, id, app.workflow_freeze_id, by(actor));
      const blocked = this.submitGate(cfg, progress, raw.templates, raw.steps, stage);
      ensure(blocked === null, blocked ?? '', 409);
      const waiting = await this.submitBlockers(conn, id, app.workflow_freeze_id, stage.code);
      const combined = this.mergeSubmitBlockers(gaps, waiting);
      if (combined.length) {
        const msg = gaps.length
          ? `${stage.name} is not complete yet (${combined.length}): ${combined.map(g => (g.detail && g.target === 'LEGAL' ? `${g.label} (${g.detail})` : g.label)).join('; ')}`
          : `${stage.name} cannot be submitted before these are approved (${combined.length}): ${combined.map(g => `${g.label} (${g.detail})`).join('; ')}`;
        throw new Problem(422, msg, [], combined);
      }
      // Submitting the stage that shows the FAP form accepts the signed FAP document: the differences stay recorded and the review closes
      // (inside this transaction, before the freeze copies the differences: a refused submit leaves the review as it was). The submit note
      // goes to the activity log only: it never replaces the verification remarks the approvers read.
      if (shows(stage)) await this.closeFapReview(conn, id, actor);
      await this.apps.saveStageProgress(conn, id, stage.code, {isLocked: true, submitted: true, clearCompleted: true}, actor);
      if (shows(stage)) await this.apps.updateFap(conn, id, {is_fap_form_locked: 1}, by(actor));
      if (screenOfForm(stage.formCode) === 'PRE_ANALYSIS') {
        // like the FAP: handing in the stage accepts the signed Pre-analysis, the differences stay recorded and the review closes (before the freeze copies them)
        await this.paOcr.closeCurrent(conn, id, undefined, by(actor));
        await this.paFreeze.setLocked(conn, id, true);
      }
      const scope: ScopeRef = {type: 'STAGE', stageCode: stage.code};
      const started = await this.startIfIdle(conn, app, scope, actor);
      pending = pending.concat(started);
      if (started.length) {
        await this.apps.setStageApproval(conn, id, stage.code, 'IN_APPROVAL', by(actor));
      }
      // no approval step on this stage: it is done as soon as it is submitted, and once every stage of its group is approved the group starts (or settles)
      if (!started.length && !(await this.approvals.hasRound(conn, id, scope))) {
        await this.assertMandatoryDocumentsVerified(conn, id, stage.code);
        await this.apps.saveStageProgress(conn, id, stage.code, {completed: true}, actor);
        await this.apps.setStageApproval(conn, id, stage.code, 'APPROVED', by(actor));
        const groupPending = await this.advanceGroupWhenStagesDone(conn, app, cfg, stage.groupCode, actor);
        pending = pending.concat(groupPending);
      }
      // The submitted stage is frozen in the same transaction: a submitted stage always has its snapshot (the application with its approvals and documents, and the form of the stage: FAP or
      // Pre-Analysis). After the loop, so it holds the approval that just started.
      await this.syncChecklistStatusInTx(conn, id);
      const snapshot = await this.appFreeze.freeze(conn, id, stage.code, actor, 'SUBMITTED');
      if (shows(stage)) await this.freezes.freeze(conn, id, stage.code, actor, 'SUBMITTED', snapshot.freezeId);
      if (screenOfForm(stage.formCode) === 'PRE_ANALYSIS') await this.paFreeze.freeze(conn, id, stage.code, actor, 'SUBMITTED', snapshot.freezeId);
      await this.assertReadyIfFinished(conn, id, app, finalGaps);
    });
    const label = await this.label(id);
    await this.approvals.notifyPending(pending, actor, {applicationId: id, company: label.company, subjectName: stage.name});
    await recordActivity(
      {
        applicationId: id,
        stageCode: stage.code,
        // submitting is the action; what it concerns is the approval of the stage
        ...ACTIVITY_ITEM.approvals,
        actionType: 'SUBMIT',
        title: pending.length ? `${stage.name} submitted for approval` : `${stage.name} submitted`,
        details: [pending.length ? waitingOn(pending) : 'No approval step: the stage is done.', quoted('Note', remarks)].filter(Boolean).join(' '),
      },
      actor,
    );
    return {success: true, stage: stage.code, waitingFor: pending.map(p => ({step: p.name, authority: p.authorityName}))};
  }

  /** Closes the OCR review of the current signed FAP file as APPROVED: open differences are kept as NOTED, the remarks (when given) replace the saved ones. */
  private async closeFapReview(conn: any, id: string, actor: Actor) {
    // the current file first, then its review: an earlier file's review is history and never changes
    const [rows] = await conn.query(
      `SELECT c.id FROM ${CRM.fapDocumentOcrComparisons} c
       WHERE c.application_id=? AND c.comparison_status IN ('HAS_DIFFERENCES','MATCHED','APPROVED') AND c.document_file_id=(
         SELECT f.id FROM ${CRM.applicationDocumentFiles} f
         JOIN ${CRM.applicationDocumentChecklists} k ON k.id=f.checklist_id
         JOIN ${CRM.masterDocumentTypes} t ON t.id=k.document_type_id AND t.code='${FAP_DOCUMENT}'
         WHERE f.application_id=? AND f.deleted_at IS NULL AND f.is_active=1 ORDER BY f.uploaded_at DESC,f.created_at DESC,f.id DESC LIMIT 1
       )`,
      [id, id],
    );
    for (const r of rows as any[]) {
      await conn.query(
        `UPDATE ${CRM.fapDocumentOcrComparisons} SET comparison_status='APPROVED',has_differences=0,reviewed_by=?,reviewed_at=CURRENT_TIMESTAMP(3),updated_by=? WHERE id=?`,
        [by(actor), by(actor), r.id],
      );
      await conn.query(`UPDATE ${CRM.fapDocumentOcrDiscrepancies} SET resolution_status='NOTED' WHERE comparison_id=? AND resolution_status='OPEN'`, [r.id]);
    }
  }

  /**
   * The mandatory documents of a stage: a document that has an approval in the workflow must be APPROVED (its approval is finished), a document without
   * approval only needs a file. The FAP document's approval can also be the one of the Document Comparison section, and the FAP document is also
   * mandatory when the stage requires that section. Refuses (422) with the list.
   */
  private async assertMandatoryDocumentsVerified(conn: any, id: string, stageCode: string) {
    const [rows] = await conn.query(
      `SELECT c.id,c.status,c.approval_status,c.document_code,t.name,
              (SELECT COUNT(*) FROM ${CRM.applicationDocumentFiles} f WHERE f.checklist_id=c.id AND f.deleted_at IS NULL AND f.is_active=1) AS files,
              (SELECT COUNT(*) FROM ${CRM.frozenWorkflowApprovalAssignments} a WHERE a.workflow_freeze_id=sd.workflow_freeze_id
                  AND ((a.stage_code=sd.stage_code AND a.document_code=sd.document_code)
                    ${COMPARISON_PROFILES.map(p => `OR (sd.document_code='${p.document}' AND a.scope_type='SECTION' AND a.section_code='${p.section}')`).join(' ')})) AS approvals
       FROM ${CRM.applicationDocumentChecklists} c
       JOIN ${CRM.frozenWorkflowStageDocuments} sd ON sd.workflow_freeze_id=c.workflow_freeze_id AND sd.stage_code=c.stage_code AND sd.document_code=c.document_code
       JOIN ${CRM.masterDocumentTypes} t ON t.id=c.document_type_id
       WHERE c.application_id=?
         AND ((c.stage_code=? AND sd.is_mandatory=1)
           ${COMPARISON_PROFILES.map(
             p => `OR (c.document_code='${p.document}' AND EXISTS(
                 SELECT 1 FROM ${CRM.frozenWorkflowStageFields} sf JOIN ${CRM.masterFormFields} ff ON ff.code=sf.form_field_code
                 WHERE sf.workflow_freeze_id=c.workflow_freeze_id AND sf.stage_code=? AND sf.is_mandatory=1 AND ff.section_code='${p.section}'))`,
           ).join(' ')})`,
      [id, stageCode, ...COMPARISON_PROFILES.map(() => stageCode)],
    );
    const pending = (rows as any[]).filter(r => (Number(r.approvals) > 0 ? r.approval_status !== 'APPROVED' : Number(r.files) === 0));
    if (pending.length) {
      const pendingIds = pending.map(r => r.id);
      const [stepRows] = await conn.query(
        `SELECT document_checklist_id, round_no, sort_order, authority_name, is_pic_marketing, status
         FROM ${CRM.applicationApprovalSteps}
         WHERE application_id=? AND scope_type='DOCUMENT' AND document_checklist_id IN (?)
         ORDER BY document_checklist_id, round_no, sort_order`,
        [id, pendingIds.length ? pendingIds : ['']],
      );
      const [templateRows] = await conn.query(
        `SELECT a.document_code, l.level_no, l.authority_name, l.is_pic_marketing
         FROM ${CRM.frozenWorkflowApprovalAssignments} a
         JOIN ${CRM.frozenApprovalLevels} l ON l.approval_freeze_id=a.approval_freeze_id
         JOIN ${CRM.applicationDocumentChecklists} c ON c.application_id=? AND c.stage_code=? AND c.document_code=a.document_code
         WHERE a.workflow_freeze_id=c.workflow_freeze_id AND a.scope_type='DOCUMENT' AND a.stage_code=?
         ORDER BY a.document_code, l.level_no`,
        [id, stageCode, stageCode],
      );

      const gaps = pending.map(r => {
        let detail = 'Not uploaded';
        if (Number(r.approvals) > 0) {
          const docSteps = (stepRows as any[]).filter(s => s.document_checklist_id === r.id);
          let who = '';
          if (docSteps.length > 0) {
            const maxRound = Math.max(...docSteps.map(s => Number(s.round_no)));
            const currentRound = docSteps.filter(s => Number(s.round_no) === maxRound);
            const unapproved = currentRound.filter(s => s.status !== 'APPROVED');
            who = approverList(unapproved.map(stepApprover));
          } else {
            who = approverList((templateRows as any[]).filter(t => t.document_code === r.document_code).map(stepApprover));
          }
          detail = who ? `Haven't approved yet by ${who}` : "Haven't approved yet";
        }
        return {target: 'DOCUMENTS', label: r.name, detail};
      });
      throw new Problem(422, `Mandatory documents are not done yet (${gaps.length}): ${gaps.map(g => `${g.label} (${g.detail})`).join('; ')}`, [], gaps);
    }
  }

  /**
   * A stage cannot be approved before its mandatory documents are done: every document the workflow marks mandatory in that stage must be
   * approved (when the workflow has an approval for that document) or at least uploaded (when it has none). Refuses with the list.
   */
  private async assertGroupStagesDone(conn: any, id: string, step: AppStep, verb: 'approved' | 'rejected') {
    // A group is decided only after every stage in it is approved (a stage without approval is done once it is submitted).
    if (step.scope !== 'GROUP' || !step.groupCode) return;
    const [open] = await conn.query(
      `SELECT s.name FROM ${CRM.frozenWorkflowStages} s
       LEFT JOIN ${CRM.applicationStageProgress} p ON p.stage_code=s.code AND p.application_id=?
       WHERE s.workflow_freeze_id=? AND s.group_code=? AND p.completed_at IS NULL`,
      [id, step.workflowFreezeId, step.groupCode],
    );
    if ((open as any[]).length)
      throw new Problem(422, `The group cannot be ${verb} yet: these stages are not approved (${(open as any[]).map(r => r.name).join(', ')}).`);
  }

  /**
   * A deed can only be sent for approval, and approved, while it is complete as it is STORED: the list rules of its stakeholders (Master Data >
   * Business Rules: at least N stakeholders, shares that add up to the total) hold. Read from the database, never from what the screen shows, so a
   * stakeholder deleted on screen but not saved yet (or in the meantime) cannot slip through.
   */
  private async assertDeedComplete(db: any, id: string, deedId: string) {
    const [rows] = await db.query(`SELECT 1 FROM ${CRM.fapLegalDeeds} d WHERE d.id=? AND d.application_id=?`, [deedId, id]);
    if (!(rows as any[])[0]) return;
    const [storedLegal, legalRules, attached] = await Promise.all([
      this.legalData.read(id),
      this.legalData.mandatoryLegalKeys(id),
      loadAttachedRules(this.db.pool),
    ]);
    const storedDeed = (storedLegal.deeds || []).find((x: any) => x.id === deedId);
    if (storedDeed) {
      // only the rules of the deed's own stakeholders: the number of deeds is a matter of the whole application
      const broken = listRuleGaps({legal: {deeds: [storedDeed]}}, attached.filter(r => r.sectionCode !== DEED_SECTION), t => t === 'LEGAL');
      if (broken.length) throw new Problem(422, `${broken[0].label} (${broken[0].detail}). Correct the stakeholders and save, then try again.`);
      try {
        validateDateInputs(storedDeed);
        validateStakeholderCapitals(storedDeed);
      } catch (err: any) {
        throw new Problem(422, err?.message || 'The deed date data is not valid.');
      }
      const gaps = deedMandatoryGaps(storedDeed, {
        deedMandatoryKeys: legalRules.deedKeys,
        stakeholderMandatoryKeys: legalRules.stakeholderKeys,
        deedLabels: legalRules.deedLabels,
        stakeholderLabels: legalRules.stakeholderLabels,
      });
      if (gaps.deedMissing.length || gaps.stakeholderMissing.length) {
        throw new Problem(422, formatDeedMandatoryError(storedDeed, gaps));
      }
    }
  }

  private async assertMandatoryDocumentsDone(conn: any, id: string, step: AppStep) {
    await this.assertGroupStagesDone(conn, id, step, 'approved');
    if (step.scope !== 'STAGE' || !step.stageCode) return;
    await this.assertMandatoryDocumentsVerified(conn, id, step.stageCode);
    for (const profile of COMPARISON_PROFILES) await this.assertComparisonApproved(conn, id, step, profile);
    await this.assertRowsApproved(conn, id, step);
  }

  /**
   * The rows of a repeating section with an approval in this stage (the deeds): every row that was submitted for approval must be approved
   * (a waiting or rejected one holds the stage back), and at least one must be approved. A row added after the stage was submitted must be
   * asked for too: with the stage approved it would be locked without any approval. One that was there at the submit and never asked is ignored
   * when the stage is decided; to submit the stage, `every` row has to be approved.
   */
  private async assertRowsApproved(conn: any, id: string, step: {stageCode?: string | null; workflowFreezeId: string}, every = false) {
    const [places] = await conn.query(
      `SELECT DISTINCT section_code, approval_freeze_id FROM ${CRM.frozenWorkflowApprovalAssignments} WHERE workflow_freeze_id=? AND stage_code=? AND scope_type='SECTION'`,
      [step.workflowFreezeId, step.stageCode],
    );
    const open: {target: string; label: string; detail: string}[] = [];
    for (const {section_code: sectionCode, approval_freeze_id: approvalFreezeId} of places as any[]) {
      const table = REPEATING_ROWS[sectionCode];
      if (!table) continue;
      const [subjects] = await conn.query(
        `SELECT id, deed_number, deed_type, approval_status, created_at, deleted_at FROM ${table} WHERE application_id=? AND deleted_at IS NULL`,
        [id],
      );
      const submittedAt = (await this.apps.stageProgress(id, conn)).find((p: any) => p.stage_code === step.stageCode)?.submitted_at;
      if (every) {
        // a deed that is only in the FAP form (number and date there, nothing stored) would be locked without any approval
        const [[profile]] = await conn.query(
          `SELECT establishment_act_no, latest_deed_no FROM ${CRM.fapApplicationProfiles} WHERE application_id=?`,
          [id],
        );
        const stored = new Set((subjects as any[]).map(x => String(x.deed_number || '').trim().toLowerCase()));
        for (const [kind, no] of [['Establishment Deed', profile?.establishment_act_no], ['Amendment Deed', profile?.latest_deed_no]] as const) {
          const n = String(no || '').trim();
          if (n && !stored.has(n.toLowerCase())) {
            open.push({
              target: 'LEGAL',
              label: `${kind} ${n} is in the FAP form but not saved as a deed`,
              detail: 'Open the Legal tab and use Fix on that row (correct the number or date), then submit it for approval',
            });
          }
        }
      }
      const [steps] = await conn.query(
        `SELECT subject_id, round_no, sort_order, status, authority_name, is_pic_marketing FROM ${CRM.applicationApprovalSteps} WHERE application_id=? AND scope_type='SECTION' AND section_code=? ORDER BY round_no, sort_order`,
        [id, sectionCode],
      );
      const [tplLevels] = approvalFreezeId
        ? await conn.query(
            `SELECT level_no, authority_name, is_pic_marketing FROM ${CRM.frozenApprovalLevels} WHERE approval_freeze_id=? ORDER BY level_no`,
            [approvalFreezeId],
          )
        : [[]];
      /** Who approves the first level of this section's approval. */
      const firstLevel = () => {
        const rows = tplLevels as any[];
        const minLevel = rows.length ? Math.min(...rows.map(l => Number(l.level_no))) : 1;
        return approverList(rows.filter(l => Number(l.level_no) === minLevel).map(stepApprover));
      };

      let approved = 0;
      for (const s of subjects as any[]) {
        const deedKind =
          String(s.deed_type || '').toUpperCase() === 'ESTABLISHMENT'
            ? 'Establishment Deed'
            : String(s.deed_type || '').toUpperCase() === 'AMENDMENT'
              ? 'Amendment Deed'
              : 'Deed';
        const deedTitle = s.deed_number ? `${deedKind} ${s.deed_number}` : deedKind;
        const rowStatus = String(s.approval_status || '').toUpperCase();

        const mine = (steps as any[]).filter(x => x.subject_id === s.id);
        const last = Math.max(0, ...mine.map(x => Number(x.round_no)));
        if (!last) {
          if (rowStatus === 'IN_APPROVAL') {
            const who = firstLevel();
            open.push({
              target: 'LEGAL',
              label: `${deedTitle} is still in approval`,
              detail: who ? `In approval, waiting for ${who}` : 'In approval',
            });
            continue;
          }
          if (rowStatus === 'REJECTED') {
            open.push({
              target: 'LEGAL',
              label: `${deedTitle} was rejected`,
              detail: 'Revise and resubmit for approval in the Legal tab',
            });
            continue;
          }
          if (rowStatus === 'APPROVED') {
            approved++;
            continue;
          }
          if (every || (submittedAt && new Date(s.created_at) > new Date(submittedAt))) {
            const who = firstLevel();
            open.push({
              target: 'LEGAL',
              label: `${deedTitle} has not been submitted for approval`,
              detail: who
                ? `Submit for approval in Legal (requires approval from ${who})`
                : 'Submit for approval in the Legal tab',
            });
          }
          continue;
        }

        const currentRound = mine.filter(x => Number(x.round_no) === last);
        const isRej = currentRound.some(x => x.status === 'REJECTED') || rowStatus === 'REJECTED';
        const unapproved = currentRound.filter(x => x.status !== 'APPROVED' && x.status !== 'CANCELLED');
        const activePending = unapproved.filter(x => x.status === 'PENDING');
        const blockingSteps = activePending.length ? activePending : unapproved;
        const who = approverList(blockingSteps.map(stepApprover));

        if (isRej) {
          open.push({
            target: 'LEGAL',
            label: `${deedTitle} was rejected`,
            detail: 'Revise and resubmit for approval in the Legal tab',
          });
        } else if (unapproved.length > 0) {
          open.push({
            target: 'LEGAL',
            label: `${deedTitle} is still in approval`,
            detail: who ? `In approval, waiting for ${who}` : 'In approval',
          });
        } else {
          approved++;
        }
      }
      if (!open.length && !approved) {
        open.push({
          target: 'LEGAL',
          label: NO_DEED_APPROVED_LABEL,
          detail: 'Get at least 1 deed approved in the Legal tab',
        });
      }
    }
    if (open.length) {
      throw new Problem(
        422,
        `Legal deeds pending approval (${open.length}): ${open.map(g => `${g.label} (${g.detail})`).join('; ')}`,
        [],
        open,
      );
    }
  }

  /**
   * A stage is submitted only after everything under it that has an approval is approved: its mandatory documents, every other uploaded document
   * with an approval of its own, the Document Comparison and every deed. Returns what is still waiting (empty: nothing).
   */
  private async submitBlockers(conn: any, id: string, workflowFreezeId: string, stageCode: string) {
    const step = {scope: 'STAGE', stageCode, workflowFreezeId} as AppStep;
    const waiting: {target: string; label: string; detail?: string}[] = [];
    for (const check of [
      () => this.assertMandatoryDocumentsVerified(conn, id, stageCode),
      ...COMPARISON_PROFILES.map(profile => () => this.assertComparisonApproved(conn, id, step, profile)),
      () => this.assertRowsApproved(conn, id, step, true),
    ]) {
      try {
        await check();
      } catch (e) {
        if (!(e instanceof Problem) || !e.missing) throw e;
        waiting.push(...e.missing);
      }
    }
    // an optional document with an approval of its own counts too, once it has a file
    const [others] = await conn.query(
      `SELECT DISTINCT COALESCE(t.name,c.document_code) AS name,c.approval_status FROM ${CRM.applicationDocumentChecklists} c
       JOIN ${CRM.frozenWorkflowApprovalAssignments} a ON a.workflow_freeze_id=c.workflow_freeze_id AND a.scope_type='DOCUMENT' AND a.stage_code=c.stage_code AND a.document_code=c.document_code
       LEFT JOIN ${CRM.masterDocumentTypes} t ON t.id=c.document_type_id
       WHERE c.application_id=? AND c.stage_code=? AND c.approval_status<>'APPROVED'
         AND EXISTS(SELECT 1 FROM ${CRM.applicationDocumentFiles} f WHERE f.checklist_id=c.id AND f.deleted_at IS NULL AND f.is_active=1)`,
      [id, stageCode],
    );
    for (const d of others as any[])
      if (!waiting.some(w => w.label === d.name))
        waiting.push({target: 'DOCUMENTS', label: d.name, detail: d.approval_status === 'REJECTED' ? 'Rejected' : "Haven't approved yet"});
    // the FAP document is approved through the Document Comparison: one line for it is enough, unless it has an approval of its own
    let shown = waiting;
    for (const profile of COMPARISON_PROFILES) {
      if (shown.some(w => w.label === profile.label) && !(await this.fapHasOwnApproval(conn, workflowFreezeId, profile))) {
        const [[doc]] = await conn.query(`SELECT name FROM ${CRM.masterDocumentTypes} WHERE code=? LIMIT 1`, [profile.document]);
        shown = shown.filter(w => w.label !== doc?.name);
      }
    }
    return shown;
  }

  /**
   * Something under the submitted stage of the FAP form changed before the stage was approved (a new deed, another signed FAP ...): what the
   * approvers already decided no longer covers it, so the approval of the stage starts again from its first step.
   */
  async restartStageApproval(id: string, actor: Actor) {
    const app = await this.apps.get(id);
    if (!app) return;
    const cfg = await this.config.load(app.workflow_freeze_id);
    const restarted: {name: string; pending: AppStep[]}[] = [];
    await this.db.transaction(async conn => {
      await this.apps.get(id, conn, true);
      const progress = await this.apps.stageProgress(id, conn);
      for (const stage of cfg.stages.filter(st => screenOfForm(st.formCode) === 'FAP')) {
        const row = progress.find((p: any) => p.stage_code === stage.code);
        if (!row?.submitted_at || row.completed_at) continue;
        const steps = (await this.approvals.raw(id, app.workflow_freeze_id, conn)).steps.filter(s => s.scope === 'STAGE' && s.stageCode === stage.code);
        const last = Math.max(0, ...steps.map(s => s.roundNo));
        const round = steps.filter(s => s.roundNo === last);
        const open = round.filter(s => s.status === 'PENDING' || s.status === 'WAITING');
        // nobody decided yet: the running round already covers the change
        if (!open.length || !round.some(s => s.status === 'APPROVED')) continue;
        await this.approvals.repo.setStatus(conn, open.map(s => s.id), 'CANCELLED', by(actor));
        const started = await this.approvals.startScope(conn, {id, workflowFreezeId: app.workflow_freeze_id}, {type: 'STAGE', stageCode: stage.code}, actor);
        restarted.push({name: stage.name, pending: started.pending});
      }
    });
    if (!restarted.length) return;
    const label = await this.label(id);
    for (const r of restarted) {
      await this.approvals.notifyPending(r.pending, actor, {applicationId: id, company: label.company, subjectName: r.name});
      await recordActivity(
        {applicationId: id, ...ACTIVITY_ITEM.approvals, actionType: 'SUBMIT', title: `${r.name} approval started again`, details: 'Something under the stage changed before it was approved.'},
        actor,
      );
    }
  }

  /**
   * Like the deeds: a stage whose workflow has the approval of the Document Comparison section is approved only after it, mandatory or not. Both
   * the newest round and the FAP document must be APPROVED (a new file after the approval asks for it again).
   */
  private async assertComparisonApproved(conn: any, id: string, step: AppStep, profile: ComparisonProfile = FAP_PROFILE) {
    const [places] = await conn.query(
      `SELECT 1 FROM ${CRM.frozenWorkflowApprovalAssignments} WHERE workflow_freeze_id=? AND stage_code=? AND scope_type='SECTION' AND section_code='${profile.section}' LIMIT 1`,
      [step.workflowFreezeId, step.stageCode],
    );
    if (!(places as any[]).length) return;
    const [steps] = await conn.query(
      `SELECT round_no,status,authority_name,is_pic_marketing FROM ${CRM.applicationApprovalSteps} WHERE application_id=? AND scope_type='SECTION' AND section_code='${profile.section}'`,
      [id],
    );
    const last = Math.max(0, ...(steps as any[]).map(x => Number(x.round_no)));
    const round = (steps as any[]).filter(x => Number(x.round_no) === last);
    const [docs] = await conn.query(`SELECT approval_status FROM ${CRM.applicationDocumentChecklists} WHERE application_id=? AND document_code='${profile.document}'`, [id]);
    const unapproved = round.filter(x => x.status !== 'APPROVED');
    if (round.length && !unapproved.length && (docs as any[]).every(d => d.approval_status === 'APPROVED') && !(await this.documents.comparisonStale(conn, id, profile.document))) return;
    const who = approverList(unapproved.map(stepApprover));
    const detail = unapproved.some(x => x.status === 'REJECTED') ? 'Rejected' : who ? `Haven't approved yet by ${who}` : "Haven't approved yet";
    throw new Problem(422, `${profile.label} is not approved yet (${detail})`, [], [{target: 'DOCUMENTS', label: profile.label, detail}]);
  }

  /**
   * When what just happened finishes the whole application, the data, documents and deeds must be complete: otherwise it is refused.
   * `gaps` (approvalGaps) is read before the transaction: a submit or a decision changes no data, document or deed.
   */
  private async assertReadyIfFinished(conn: any, id: string, app: any, gaps: {target: string; label: string; detail?: string}[]) {
    if ((await this.approvals.stateFor(id, app.workflow_freeze_id, conn)) !== 'APPROVED') return;
    if (gaps.length) throw new Problem(422, `Mandatory data and documents are not complete (${gaps.length}): ${gaps.map(g => g.label).join('; ')}`, [], gaps);
  }

  /**
   * Once every stage in `groupCode` is APPROVED (`completed_at` is set), starts the group's approval round (when the workflow
   * has one) or settles the group as APPROVED right away (when it has none). Never creates a group round while any stage in
   * the group is only submitted or still waiting for its stage approval.
   */
  private async advanceGroupWhenStagesDone(conn: any, app: any, cfg: WorkflowConfig, groupCode: string, actor: Actor): Promise<AppStep[]> {
    const progress = await this.apps.stageProgress(app.id, conn);
    const siblings = cfg.stages.filter(s => s.groupCode === groupCode);
    if (!siblings.length || !siblings.every(st => progress.some((p: any) => p.stage_code === st.code && p.completed_at))) return [];
    const started = await this.startIfIdle(conn, app, {type: 'GROUP', groupCode}, actor);
    if (started.length) {
      await this.apps.setGroupApproval(conn, app.id, app.workflow_freeze_id, groupCode, 'IN_APPROVAL', by(actor));
      return started;
    }
    await this.settleGroupWithoutApproval(conn, app.id, app.workflow_freeze_id, cfg, groupCode, actor);
    return [];
  }

  /** A group that has no approval of its own is approved as soon as every stage in it is approved (a group with an approval is decided by it). */
  private async settleGroupWithoutApproval(conn: any, id: string, workflowFreezeId: string, cfg: WorkflowConfig, groupCode: string, actor: Actor) {
    const {templates} = await this.approvals.raw(id, workflowFreezeId, conn);
    if (templates.some(t => t.scope === 'GROUP' && t.groupCode === groupCode)) return;
    const progress = await this.apps.stageProgress(id, conn);
    const codes = cfg.stages.filter(s => s.groupCode === groupCode).map(s => s.code);
    if (codes.length && codes.every(c => progress.some((p: any) => p.stage_code === c && p.approval_status === 'APPROVED')))
      await this.apps.setGroupApproval(conn, id, workflowFreezeId, groupCode, 'APPROVED', by(actor));
  }

  /** Starts a round for a scope unless one is already running or approved (a repeated submit must not duplicate). */
  private async startIfIdle(conn: any, app: any, scope: ScopeRef, actor: Actor): Promise<AppStep[]> {
    try {
      return (await this.approvals.startScope(conn, {id: app.id, workflowFreezeId: app.workflow_freeze_id}, scope, actor)).pending;
    } catch (e: any) {
      if (e?.status === 409 || e?.statusCode === 409) return [];
      throw e;
    }
  }

  /**
   * Asks for the approval of one document of the application (a document with a step of its own in the workflow). The document needs
   * a file. After a rejection this is the resubmit.
   */
  async submitDocumentApproval(id: string, checklistId: string, actor: Actor) {
    const app = await this.apps.get(id);
    ensure(app, 'Application not found', 404);
    await assertCanViewApplication(this.db.pool, actor, app);
    const row = await this.documents.approvalRow(id, checklistId);
    ensure(row, 'Document not found', 404);
    this.assertStageOpen(await this.detailOr404(id, actor), row.stageCode);
    ensure(row.fileCount > 0, 'Upload the document before asking for its approval.', 422);
    let pending: AppStep[] = [];
    await this.db.transaction(async conn => {
      pending = (await this.approvals.startScope(conn, {id, workflowFreezeId: app.workflow_freeze_id}, {type: 'DOCUMENT', checklistId, stageCode: row.stageCode, documentCode: row.documentCode}, actor)).pending;
      if (pending.length) await this.documents.setApproval(conn, checklistId, 'IN_APPROVAL', by(actor));
    });
    ensure(pending.length, 'This document has no approval step in the workflow.', 422);
    const after: any = await this.detailOr404(id, actor);
    const name = (after.documentChecks || []).find((d: any) => d.id === checklistId)?.documentName || row.documentCode || 'Document';
    const label = await this.label(id);
    await this.approvals.notifyPending(pending, actor, {applicationId: id, company: label.company, subjectName: name});
    await recordActivity(
      {applicationId: id, stageCode: row.stageCode, ...ACTIVITY_ITEM.checklist, actionType: 'SUBMIT', title: `${name} submitted for approval`, details: waitingOn(pending)},
      actor,
    );
    return after;
  }

  /**
   * The deed has ONE approval: the master approval round of its section. The approval state the Legal tab and the rest of the CRM read
   * (crm_fap_legal_deeds.approval_status ...) follows that round: IN_APPROVAL when it is asked, APPROVED when every level approved it, REJECTED when a level rejected it.
   */
  private async syncDeedApproval(conn: any, applicationId: string, deedId: string, status: 'IN_APPROVAL' | 'APPROVED' | 'REJECTED', actor: Actor, notes?: string | null) {
    const decided = status !== 'IN_APPROVAL';
    await this.legalData.setApproval(conn, applicationId, deedId, status, {
      remarks: decided ? notes ?? null : null,
      decidedBy: decided ? by(actor) : null,
      decidedAt: decided ? new Date() : null,
      by: by(actor),
    });
  }

  /**
   * Asks for the approval of ONE ROW of a repeating section (a deed of the Legal Deeds & Amendments section): the round belongs to that
   * row, so two deeds have two rounds. The section must have an approval in the workflow, and it also is the resubmit after a reject.
   */
  /** Submits a non-repeating section (e.g. DOCUMENT-COMPARISON) for approval and syncs mapped child document status (e.g. FAP in Document Checklist). */
  async submitWholeSectionApproval(id: string, sectionCode: string, actor: Actor) {
    const app = await this.apps.get(id);
    ensure(app, 'Application not found', 404);
    await assertCanViewApplication(this.db.pool, actor, app);
    const [sections] = await this.db.pool.query<any[]>(`SELECT is_repeating,name FROM ${CRM.masterFormSections} WHERE code=?`, [sectionCode]);
    ensure(sections[0], 'Section not found', 404);
    ensure(!sections[0].is_repeating, 'This section is approved row by row, not as a whole.', 422);
    const [places] = await this.db.pool.query<any[]>(
      `SELECT stage_code FROM ${CRM.frozenWorkflowApprovalAssignments} WHERE workflow_freeze_id=? AND scope_type='SECTION' AND section_code=?`,
      [app.workflow_freeze_id, sectionCode],
    );
    ensure(places[0], 'This section has no approval in the workflow.', 422);
    this.assertStageOpen(await this.detailOr404(id, actor), places[0].stage_code);
    const profile = comparisonProfileOfSection(sectionCode);
    if (profile) {
      const docRow = await this.documents.checklistRow(this.db.pool, id, profile.document);
      const docInfo = docRow ? await this.documents.approvalRow(id, docRow.id) : null;
      ensure(docInfo && docInfo.fileCount > 0, `Upload the signed ${profile.documentName} document before submitting for approval.`, 422);
    }
    let pending: AppStep[] = [];
    await this.db.transaction(async conn => {
      const isComparison = !!profile;
      const fapRow = profile ? await this.documents.checklistRow(conn, id, profile.document) : null;
      const ownApproval = !!profile && (await this.fapHasOwnApproval(conn, app.workflow_freeze_id, profile));
      // the document's own approval comes first, the comparison approval after it
      ensure(!ownApproval || fapRow?.approval_status === 'APPROVED', `Approve the ${profile?.documentName} document in the Document Checklist first.`, 422);
      pending = (
        await this.approvals.startScope(
          conn,
          {id, workflowFreezeId: app.workflow_freeze_id},
          {type: 'SECTION', stageCode: places[0].stage_code, sectionCode, subjectId: null},
          actor,
          // a new FAP file after the last round needs a new one
          {changedAfterApproval: isComparison && (await this.documents.comparisonStale(conn, id, profile!.document))},
        )
      ).pending;
      // without an approval of its own the FAP document follows this one
      if (pending.length && fapRow && !ownApproval) await this.documents.setApproval(conn, fapRow.id, 'IN_APPROVAL', by(actor));
    });
    ensure(pending.length, 'This section has no approval level in the workflow.', 422);
    const label = await this.label(id);
    await this.approvals.notifyPending(pending, actor, {applicationId: id, company: label.company, subjectName: sections[0].name});
    await recordActivity(
      {applicationId: id, stageCode: places[0].stage_code, ...itemOfScope('SECTION', sectionCode), actionType: 'SUBMIT', title: `${sections[0].name} submitted for approval`, details: waitingOn(pending)},
      actor,
    );
    return this.detailOr404(id, actor);
  }

  async submitSectionApproval(id: string, sectionCode: string, subjectId: string, actor: Actor) {
    const app = await this.apps.get(id);
    ensure(app, 'Application not found', 404);
    await assertCanViewApplication(this.db.pool, actor, app);
    const [sections] = await this.db.pool.query<any[]>(`SELECT is_repeating FROM ${CRM.masterFormSections} WHERE code=?`, [sectionCode]);
    ensure(sections[0], 'Section not found', 404);
    ensure(sections[0].is_repeating, 'This section is approved as a whole, not row by row.', 422);
    const rows = REPEATING_ROWS[sectionCode];
    ensure(rows, 'This section has no rows to approve.', 422);
    const [subject] = await this.db.pool.query<any[]>(`SELECT * FROM ${rows} WHERE id=? AND application_id=?`, [subjectId, id]);
    ensure(subject[0], 'This row is not saved yet. Save the form first (Save button at the bottom), then request its approval.', 404);
    const [places] = await this.db.pool.query<any[]>(
      `SELECT stage_code FROM ${CRM.frozenWorkflowApprovalAssignments} WHERE workflow_freeze_id=? AND scope_type='SECTION' AND section_code=?`,
      [app.workflow_freeze_id, sectionCode],
    );
    ensure(places[0], 'This section has no approval in the workflow.', 422);
    this.assertStageOpen(await this.detailOr404(id, actor), places[0].stage_code);
    if (sectionCode === DEED_SECTION) await this.assertDeedComplete(this.db.pool, id, subjectId);
    let pending: AppStep[] = [];
    await this.db.transaction(async conn => {
      pending = (await this.approvals.startScope(conn, {id, workflowFreezeId: app.workflow_freeze_id}, {type: 'SECTION', stageCode: places[0].stage_code, sectionCode, subjectId}, actor)).pending;
      if (pending.length && sectionCode === DEED_SECTION) await this.syncDeedApproval(conn, id, subjectId, 'IN_APPROVAL', actor);
    });
    ensure(pending.length, 'This section has no approval level in the workflow.', 422);
    const label = await this.label(id);
    const deedNum = subject[0].deed_number || '';
    const deedPrefix = subject[0].deed_type === 'ESTABLISHMENT' ? 'Establishment deed' : subject[0].deed_type === 'AMENDMENT' ? 'Amendment deed' : 'Deed';
    const deedDisplay = sectionCode === DEED_SECTION ? `${deedPrefix}${deedNum ? ` ${deedNoLabel(deedNum)}` : ''}`.trim() : 'Row';
    await this.approvals.notifyPending(pending, actor, {applicationId: id, company: label.company, subjectName: deedDisplay});
    const subjectName = sectionCode === DEED_SECTION ? `Deed ${deedNum}`.trim() : 'Row';
    await recordActivity(
      {applicationId: id, stageCode: places[0].stage_code, ...itemOfScope('SECTION', sectionCode), actionType: 'SUBMIT', title: `${subjectName} submitted for approval`, details: waitingOn(pending)},
      actor,
    );
    return this.detailOr404(id, actor);
  }

  /** Merge missing field/deed gaps with pending approval blockers without duplicating missing-deed or document items. */
  private mergeSubmitBlockers(
    gaps: {target: string; label: string; detail?: string}[],
    waiting: {target: string; label: string; detail?: string}[],
  ) {
    // a deed rule "at least N rows" that is not met: there is no deed yet, so "no deed approved" is not listed as well
    const hasMissingEstDeed = gaps.some(g => g.target === 'LEGAL' && (g as Partial<RuleGap>).operatorCode === 'ROWS_GTE' && (g as Partial<RuleGap>).sectionCode === DEED_SECTION);
    return [
      ...gaps,
      ...waiting.filter(w => {
        if (hasMissingEstDeed && w.target === 'LEGAL' && w.label === NO_DEED_APPROVED_LABEL) {
          return false;
        }
        return !gaps.some(g => g.target === w.target && g.label.includes(w.label));
      }),
    ];
  }

  /** What this stage still lacks before it can be submitted: the same list the Submit refuses with, shown before the button is pressed. */
  async stageCheck(id: string, stageCode: string, actor?: Actor) {
    const app = await this.apps.get(id);
    ensure(app, 'Application not found', 404);
    if (actor) await assertCanViewApplication(this.db.pool, actor, app);
    const cfg = await this.config.load(app.workflow_freeze_id);
    ensure(cfg.stageByCode.get(stageCode), `Stage ${stageCode} is not in this application's workflow.`, 404);
    const checkData = await this.collectStageCheckData(id, app, stageCode);
    // and what still waits for its approval (a document or missing deed already listed is not listed twice)
    const waiting = await this.submitBlockers(this.db.pool, id, app.workflow_freeze_id, stageCode);
    // a Document Comparison that is not up to date with the form stops the submit until a newly signed document is uploaded (2026-12-15)
    const stale = await this.comparisonStaleGaps(id, cfg.stageByCode.get(stageCode)!.formCode, stageCode, actor);
    const merged = this.mergeSubmitBlockers([...checkData.gaps, ...stale.map(({message: _m, ...g}) => g)], waiting);
    const [comparisonStale, fapHasOwnApproval, paComparisonStale, paHasOwnApproval] = await Promise.all([
      this.documents.comparisonStale(this.db.pool, id),
      this.fapHasOwnApproval(this.db.pool, app.workflow_freeze_id),
      this.documents.comparisonStale(this.db.pool, id, PA_PROFILE.document),
      this.fapHasOwnApproval(this.db.pool, app.workflow_freeze_id, PA_PROFILE),
    ]);
    const progress = calculateWeightedStageProgress({
      stageCode,
      deedStageCode: checkData.deedStage,
      detail: checkData.detail,
      mandatoryCounts: checkData.mandatoryCounts,
      comparisonRequiredOnStage: checkData.comparisonRequired,
      fapHasOwnApproval,
      comparisonStale,
      pa: {comparisonRequiredOnStage: checkData.paComparisonRequired, hasOwnApproval: paHasOwnApproval, comparisonStale: paComparisonStale},
      mergedGapsCount: merged.length,
      legalRuleGaps: checkData.gaps.filter((g): g is RuleGap => g.target === 'LEGAL' && 'ruleCode' in g),
    });
    return {missing: merged, progress, notices: stale.map(g => ({label: g.label, detail: g.message}))};
  }

  /**
   * A Document Comparison that is not up to date: what it compares (the values the comparison screen lists: for the FAP the named fields and
   * the cells of the form, for the Pre-analysis the printed pieces) is no longer what the form says. Read from the form as it is now (frozen in
   * a transaction that is rolled back) and from the form the current signed file was compared with. Only a newly signed upload clears it.
   */
  private async comparisonStaleGaps(id: string, formCode: string | null | undefined, stageCode: string, actor?: Actor): Promise<{target: string; label: string; detail: string; message: string}[]> {
    const profile = COMPARISON_PROFILES.find(p => p.screen === screenOfForm(formCode));
    if (!profile) return [];
    try {
      const {file} = await this.documents.currentFapFile(id, profile.document);
      if (!file?.id) return [];
      const who = actor ?? {};
      let was: string | null;
      let now: string | null;
      if (profile.key === 'fap') {
        const values = (f: any) => (f ? JSON.stringify([...systemValues(f).map(x => [x.key, x.value]), ...((f.sheet || []) as any[]).map(x => [x.key, x.value])]) : null);
        const before = await this.freezes.formOf(file.id);
        if (!before) return [];
        was = values(before);
        now = values(await this.freezes.liveForm(id, stageCode, who));
      } else {
        const values = (f: any) =>
          f ? JSON.stringify(paDocumentSections(f.form, f.names).flatMap(s => s.pieces.filter(p => !p.printedLabel && p.kind !== 'fixed' && p.kind !== 'image').map(p => [p.key, p.text.trim()]))) : null;
        const before = await this.paFreeze.formOf(file.id);
        if (!before) return [];
        was = values(before);
        now = values(await this.paFreeze.liveForm(id, stageCode, who));
      }
      if (!now || was === now) return [];
      return [
        {
          target: 'DOCUMENTS',
          label: profile.label,
          detail: `Not up to date with the ${profile.documentName} form: upload the newly signed ${profile.documentName}`,
          message: `The ${profile.documentName} form was changed after the signed ${profile.documentName} was uploaded. Upload the newly signed ${profile.documentName} and have its comparison approved before submitting.`,
        },
      ];
    } catch (e) {
      console.error('Comparison check failed:', (e as Error).message);
      return [];
    }
  }

  /** What would stop the final approval right now: the same list the last Approve refuses with. */
  /**
   * One person's Approve or Reject on a step. Anyone holding the step's authority may decide (the service checks); a reject needs
   * remarks and opens the failed stage / group again for a resubmit. The approval that would finish the whole application is
   * refused while data, documents or deeds are still missing.
   */
  async decide(id: string, stepId: string, actor: Actor, input: {decision: 'APPROVED' | 'REJECTED'; remarks?: string | null; via?: 'WEB' | 'LARK'; reopenStages?: string[]; keepApproved?: {documents: string[]; deeds: string[]}; reopenItems?: {documents: string[]; deeds: string[]}}) {
    const app = await this.apps.get(id);
    ensure(app, 'Application not found', 404);
    await assertCanViewApplication(this.db.pool, actor, app);
    const cfg = await this.config.load(app.workflow_freeze_id);
    // Rejecting a group opens the stages the approver chose (all of the group when none were chosen) and what hangs under them.
    const reopenOf = (step: AppStep) => {
      const inGroup = cfg.stages.filter(s => s.groupCode === step.groupCode).map(s => s.code);
      const chosen = input.reopenStages;
      if (!chosen) return inGroup;
      ensure(chosen.length > 0 && chosen.every(code => inGroup.includes(code)), 'Choose at least one stage of this group to open again.', 422);
      return [...new Set(chosen)];
    };
    // When the approval of a stage is decided, the outcome is frozen too: one new application snapshot per decision, and the form snapshot of the FAP or Pre-Analysis
    // stage it decided. A group (Marketing) decision is a version of its stages too: a reject of each stage it opens, an approval of every stage of the group.
    // A decision on a document or a deed alone decides no stage and makes no version.
    const freezeDecision = async (conn: any, stageCodes: string[], outcome: 'APPROVED' | 'REJECTED') => {
      if (!stageCodes.length) return;
      const screenOf = (code: string) => screenOfForm(cfg.stages.find(s => s.code === code)?.formCode ?? null);
      await this.syncChecklistStatusInTx(conn, id);
      const snapshot = await this.appFreeze.freeze(conn, id, stageCodes[0], actor, outcome);
      const fapStage = stageCodes.find(code => screenOf(code) === 'FAP');
      if (fapStage) await this.freezes.freeze(conn, id, fapStage, actor, outcome, snapshot.freezeId);
      for (const code of stageCodes) if (screenOf(code) === 'PRE_ANALYSIS') await this.paFreeze.freeze(conn, id, code, actor, outcome, snapshot.freezeId);
    };
    // read before the transaction (see assertReadyIfFinished): the state of the deed about to be approved, and what a final approval still lacks
    const approving = input.decision === 'APPROVED';
    const finalGaps = approving ? await this.approvalGaps(id, app) : [];
    let groupStarted: AppStep[] = [];
    const result = await this.approvals.decide(id, stepId, actor, input, {
      onRejected: async (conn, step) => {
        if (step.scope === 'SECTION' && step.sectionCode === DEED_SECTION && step.subjectId)
          await this.syncDeedApproval(conn, id, step.subjectId, 'REJECTED', actor, String(input.remarks ?? '').trim() || null);
        const why = String(input.remarks ?? '').trim() || null;
        const stepProfile = step.scope === 'SECTION' ? comparisonProfileOfSection(step.sectionCode) : undefined;
        if (stepProfile && !(await this.fapHasOwnApproval(conn, app.workflow_freeze_id, stepProfile))) {
          const fapRow = await this.documents.checklistRow(conn, id, stepProfile.document);
          if (fapRow) await this.documents.setApproval(conn, fapRow.id, 'REJECTED', by(actor), why);
        }
        if (step.scope === 'DOCUMENT' && step.checklistId) await this.documents.setApproval(conn, step.checklistId, 'REJECTED', by(actor), why);
        const stageCodes = step.scope === 'STAGE' ? [step.stageCode!] : step.scope === 'GROUP' ? reopenOf(step) : [];
        if (step.scope === 'GROUP' && step.groupCode) await this.apps.setGroupApproval(conn, id, app.workflow_freeze_id, step.groupCode, 'REJECTED', by(actor), why);
        for (const stageCode of stageCodes) {
          await this.apps.setStageApproval(conn, id, stageCode, 'REJECTED', by(actor), why);
          await this.apps.saveStageProgress(conn, id, stageCode, {isLocked: false, clearSubmitted: true, clearCompleted: true}, actor);
          if (screenOfForm(cfg.stages.find(s => s.code === stageCode)?.formCode) === 'FAP') await this.apps.updateFap(conn, id, {is_fap_form_locked: 0}, by(actor));
          if (screenOfForm(cfg.stages.find(s => s.code === stageCode)?.formCode) === 'PRE_ANALYSIS') await this.paFreeze.setLocked(conn, id, false);
        }
        // deeds only submitted (no approval for them in the workflow) open again with the rejected stage of the FAP form, like the signed FAP without one
        if (stageCodes.some(code => screenOfForm(cfg.stages.find(s => s.code === code)?.formCode) === 'FAP'))
          await this.legalData.reopenSubmitted(conn, id, step.scope === 'GROUP' ? (input.keepApproved?.deeds ?? []) : [], why, by(actor));
        const chosen = input.reopenItems;
        const stageOnly = step.scope === 'STAGE' && !!chosen && (chosen.documents.length > 0 || chosen.deeds.length > 0);
        if (step.scope === 'GROUP' || stageOnly) {
          // a group: the stages come back with their documents and deeds, all asked for approval again from the first step (the deeds' state follows their approval)
          // a stage: only the documents and deeds the approver chose open again with it (the problem may be the stage alone)
          const under = await this.approvals.reopenUnder(conn, id, stageCodes, actor, step.scope === 'GROUP' ? input.keepApproved : undefined, stageOnly ? chosen : undefined);
          for (const checklistId of under.documents) await this.documents.setApproval(conn, checklistId, 'REJECTED', by(actor), why, true);
          // a FAP document without an approval of its own follows the Document Comparison section: opened again, the document follows
          for (const profile of COMPARISON_PROFILES) {
            if (!under.sections.includes(profile.section) || (await this.fapHasOwnApproval(conn, app.workflow_freeze_id, profile))) continue;
            const fapRow = await this.documents.checklistRow(conn, id, profile.document);
            if (fapRow) await this.documents.setApproval(conn, fapRow.id, 'REJECTED', by(actor), why, true);
          }
          for (const row of under.rows)
            if (row.sectionCode === DEED_SECTION) await this.syncDeedApproval(conn, id, row.subjectId, 'REJECTED', actor, String(input.remarks ?? '').trim() || null);
        }
        await freezeDecision(conn, stageCodes, 'REJECTED');
      },
      onScopeApproved: async (conn, scope) => {
        if (scope.type === 'SECTION' && scope.sectionCode === DEED_SECTION && scope.subjectId) {
          await this.syncDeedApproval(conn, id, scope.subjectId, 'APPROVED', actor, null);
          await this.documents.approveDeedFiles(conn, id, app.workflow_freeze_id, scope.subjectId, by(actor));
        }
        const note = String(input.remarks ?? '').trim() || null;
        const scopeProfile = scope.type === 'SECTION' ? comparisonProfileOfSection(scope.sectionCode) : undefined;
        if (scopeProfile && !(await this.fapHasOwnApproval(conn, app.workflow_freeze_id, scopeProfile))) {
          const fapRow = await this.documents.checklistRow(conn, id, scopeProfile.document);
          if (fapRow) await this.documents.setApproval(conn, fapRow.id, 'APPROVED', by(actor), note);
        }
        if (scope.type === 'DOCUMENT' && scope.checklistId) await this.documents.setApproval(conn, scope.checklistId, 'APPROVED', by(actor), note);
        const stageCodes = scope.type === 'STAGE' ? [scope.stageCode!] : scope.type === 'GROUP' ? cfg.stages.filter(s => s.groupCode === scope.groupCode).map(s => s.code) : [];
        if (scope.type === 'GROUP' && scope.groupCode) await this.apps.setGroupApproval(conn, id, app.workflow_freeze_id, scope.groupCode, 'APPROVED', by(actor), note);
        for (const stageCode of stageCodes) {
          await this.apps.saveStageProgress(conn, id, stageCode, {completed: true}, actor);
          await this.apps.setStageApproval(conn, id, stageCode, 'APPROVED', by(actor), note);
          const formCode = cfg.stageByCode.get(stageCode)?.formCode;
          if (formCode) await this.documents.approveFormFiles(conn, id, app.workflow_freeze_id, formCode, by(actor));
        }
        if (scope.type === 'STAGE' && scope.stageCode) {
          const groupCode = cfg.stageByCode.get(scope.stageCode)?.groupCode;
          if (groupCode) groupStarted = groupStarted.concat(await this.advanceGroupWhenStagesDone(conn, app, cfg, groupCode, actor));
        }
        await freezeDecision(conn, stageCodes, 'APPROVED');
      },
      // the group / stage rules are checked BEFORE the approval marks stages as completed (otherwise a group approval completes its stages first and then finds nothing open)
      beforeApproved: async (conn, step) => {
        if (step.scope === 'SECTION' && step.sectionCode === DEED_SECTION && step.subjectId) await this.assertDeedComplete(conn, id, step.subjectId);
        // the checks that name what is missing come first (documents, deeds, stages of the group) ...
        await this.assertMandatoryDocumentsDone(conn, id, step);
        // ... then the general rule: a stage is decided after the deeds and documents under it, a group after its stages (the screen only shows it then)
        if (lowerOpen((await this.approvals.raw(id, app.workflow_freeze_id, conn)).steps, step, cfg.stages.filter(x => x.groupCode === step.groupCode).map(x => x.code)))
          throw new Problem(409, 'This approval can only be decided after everything below it (deeds, documents, stages) is approved.', [], undefined, 'LOCKED');
      },
      // a group cannot be rejected either while a stage under it is still not approved
      beforeRejected: async (conn, step) => {
        await this.assertGroupStagesDone(conn, id, step, 'rejected');
        if (step.scope === 'GROUP') reopenOf(step); // refuses an empty or foreign choice before anything is written
      },
      afterApproved: async conn => {
        await this.assertReadyIfFinished(conn, id, app, finalGaps);
      },
    });
    const label = await this.label(id);
    const verb = result.rejected ? 'rejected' : 'approved';
    const decided = await this.decidedSubject(id, app.workflow_freeze_id, cfg, result.step);
    if (result.nextPending.length) {
      await this.approvals.notifyPending(result.nextPending, actor, {applicationId: id, company: label.company, subjectName: decided.displayName});
    }
    await this.notifyDecision(id, app, result, decided, label.company, actor, input.remarks);
    await recordActivity(
      {
        applicationId: id,
        // a document, a deed and a stage belong to a stage; a group decision does not
        stageCode: result.step.scope === 'GROUP' ? undefined : (result.step.stageCode ?? undefined),
        ...itemOfScope(result.step.scope, result.step.sectionCode),
        actionType: result.rejected ? 'REJECT' : 'APPROVE',
        title: `${decided.name} ${verb} at level ${decided.level}${input.via === 'LARK' ? ' (from Lark)' : ''}`,
        details: [quoted(result.rejected ? 'Reason' : 'Note', input.remarks), result.scopeApproved && !result.rejected ? 'All levels are approved.' : ''].filter(Boolean).join(' '),
      },
      actor,
    );
    for (const groupCode of new Set(groupStarted.map(s => s.groupCode))) {
      const name = groupsOf(cfg).find((g: any) => g.code === groupCode)?.name || groupCode;
      await this.approvals.notifyPending(
        groupStarted.filter(s => s.groupCode === groupCode),
        actor,
        {applicationId: id, company: label.company, subjectName: name || undefined},
      );
      await recordActivity(
        {applicationId: id, ...ACTIVITY_ITEM.approvals, actionType: 'SUBMIT', title: `Group ${name} sent to approval automatically`, details: waitingOn(groupStarted.filter(s => s.groupCode === groupCode))},
        actor,
      );
    }
    return this.detailOr404(id, actor);
  }

  /** Sends outcome notifications on every approval/rejection level (including intermediate levels) to submitter, PIC Marketing, and creator. */
  private async notifyDecision(
    applicationId: string,
    app: any,
    result: {step: AppStep; scopeApproved: boolean; rejected: boolean},
    decided: {name: string; displayName: string; level: number},
    company: string,
    actor: Actor,
    remarks?: string | null,
  ) {
    const recipients = [result.step.createdBy, app.mkt_pic_id, app.created_by]
      .map(Number)
      .filter(n => Number.isInteger(n) && n > 0);
    if (!recipients.length) return;
    const actorName = actor.name || actor.username || 'Reviewer';
    const shortRole = (actor.displayRole || '').replace(/\s*\([^)]+\)\s*$/, '').trim() || actorName;
    const approverLabel = actorName !== shortRole ? `${actorName} (${shortRole})` : actorName;
    const note = String(remarks ?? '').trim();
    const step = result.step;
    const isDeed = step.scope === 'SECTION' && step.sectionCode === DEED_SECTION;
    const isComparison = step.scope === 'SECTION' && !!comparisonProfileOfSection(step.sectionCode);
    const type = isDeed ? 'DEED' : isComparison ? 'COMPARISON' : step.scope === 'DOCUMENT' ? 'DOCUMENT' : 'WORKFLOW';
    const stageCode = step.stageCode ?? null;

    if (result.rejected) {
      const detail = note ? `${approverLabel}: "${note}"` : `rejected by ${approverLabel}`;
      await notifyUsers(recipients, actor, {
        applicationId,
        stageCode,
        type,
        action: 'REJECTED',
        title: `${decided.displayName}, level ${decided.level} was rejected`,
        message: `${company ? `${company} - ` : ''}${detail}`,
      });
      return;
    }

    const approveDetail = note ? `${approverLabel}: "${note}"` : approverLabel;

    if (isDeed) {
      await notifyUsers(recipients, actor, {
        applicationId,
        stageCode,
        type: 'DEED',
        action: 'APPROVED',
        title: result.scopeApproved
          ? `Legal approved ${decided.displayName}`
          : `${decided.displayName}, level ${decided.level} approved`,
        message: `${company ? `${company} - ` : ''}${approveDetail}`,
      });
      return;
    }

    const appApproved = result.scopeApproved && (await this.approvals.stateFor(applicationId, app.workflow_freeze_id)) === 'APPROVED';
    const title = !result.scopeApproved
      ? `${decided.displayName}, level ${decided.level} approved`
      : step.scope === 'GROUP' || appApproved
        ? `${decided.displayName} approved — application approved`
        : `${decided.displayName} approved`;
    await notifyUsers(recipients, actor, {
      applicationId,
      stageCode,
      type,
      action: 'APPROVED',
      title,
      message: `${company ? `${company} - ` : ''}${approveDetail}`,
    });
  }

  /** What an approval step is about (the stage, group, deed, comparison or document) and its level in the round, for the audit trail. */
  private async decidedSubject(id: string, workflowFreezeId: string, cfg: WorkflowConfig, step: AppStep) {
    const round = (await this.approvals.raw(id, workflowFreezeId)).steps.filter(
      s =>
        s.roundNo === step.roundNo &&
        s.scope === step.scope &&
        s.stageCode === step.stageCode &&
        s.groupCode === step.groupCode &&
        s.sectionCode === step.sectionCode &&
        s.subjectId === step.subjectId &&
        s.checklistId === step.checklistId,
    );
    const level = approvalLevels(round).findIndex(l => l.sortOrder === step.sortOrder) + 1 || 1;
    let name: string | undefined;
    let displayName: string | undefined;
    if (step.scope === 'STAGE') {
      name = cfg.stages.find(s => s.code === step.stageCode)?.name;
      displayName = name ? (/\bstage$/i.test(name) ? name : `${name} stage`) : undefined;
    }
    if (step.scope === 'GROUP') {
      const groupName = groupsOf(cfg).find((g: any) => g.code === step.groupCode)?.name || step.groupCode || '';
      name = `Group ${groupName}`;
      displayName = groupName || name;
    }
    if (step.scope === 'SECTION' && comparisonProfileOfSection(step.sectionCode)) {
      name = comparisonProfileOfSection(step.sectionCode)!.label;
      displayName = name;
    }
    if (step.scope === 'SECTION' && step.sectionCode === DEED_SECTION) {
      const deed = ((await this.legalData.read(id)).deeds as any[]).find(d => d.id === step.subjectId);
      const deedNum = deed?.deedNumber || '';
      const deedPrefix = deed?.type === 'establishment' ? 'Establishment deed' : deed?.type === 'amendment' ? 'Amendment deed' : 'Deed';
      name = `Deed ${deedNum}`.trim();
      displayName = `${deedPrefix}${deedNum ? ` ${deedNoLabel(deedNum)}` : ''}`.trim();
    }
    if (step.scope === 'DOCUMENT') {
      const [[doc]] = await this.db.pool.query<any[]>(
        `SELECT COALESCE(t.name,o.custom_name,c.document_code) AS name FROM ${CRM.applicationDocumentChecklists} c
         LEFT JOIN ${CRM.masterDocumentTypes} t ON t.id=c.document_type_id
         LEFT JOIN ${CRM.applicationDocumentOverrides} o ON o.id=c.override_id
         WHERE c.id=? AND c.application_id=?`,
        [step.checklistId, id],
      );
      name = doc?.name;
      displayName = name;
    }
    return {name: name || step.name, displayName: displayName || name || step.name, level};
  }

  /** Records what a save of the FAP form or of the legal data changed, and returns the application as it is now. */
  async recordFormChanges(id: string, before: any, kind: 'form' | 'legal', actor: Actor, title?: string) {
    let after: any = await this.detailOr404(id, actor);
    try {
      const snapshot = kind === 'form' ? formSnapshot : legalSnapshot;
      let changes = fieldChanges(snapshot(before), snapshot(after));
      // Only mark FAP IN_PROGRESS once at least one form field/dropdown actually changed on save.
      if (changes.length > 0 && kind === 'form') {
        await this.touchScreenStage(null, id, 'FAP', actor);
        await this.apps.touch(this.apps.pool, id, by(actor));
        after = await this.detailOr404(id, actor);
      }
      // a save that changed nothing is only recorded when it is an action of its own (a deed saved for review)
      if (!changes.length && !title) return after;
      const ids = regionIds(changes);
      if (ids.length) {
        const tables = [CRM.masterProvinces, CRM.masterCities, CRM.masterDistricts, CRM.masterVillages];
        const [rows] = await this.apps.pool.query<any[]>(tables.map(t => `SELECT id,name FROM ${t} WHERE id IN (?)`).join(' UNION ALL '), tables.map(() => ids));
        changes = withRegionNames(changes, new Map(rows.map(r => [r.id, r.name])));
      }
      const onlyPeople = changes.length > 0 && changes.every(c => c.section === ACTIVITY_ITEM.stakeholders.section);
      const item = kind === 'form' ? ACTIVITY_ITEM.form : onlyPeople ? ACTIVITY_ITEM.stakeholders : ACTIVITY_ITEM.legal;
      const text = (v: string) => (v.length > 80 ? `${v.slice(0, 80)}...` : v) || 'empty';
      await recordActivity(
        {
          applicationId: id,
          ...item,
          actionType: 'UPDATE',
          title: title || `${item.section} saved: ${changes.length} ${changes.length === 1 ? 'field' : 'fields'} changed`,
          details: changes.slice(0, 3).map(c => `${c.subSection}, ${c.label}: ${text(c.oldValue)} to ${text(c.newValue)}`).join('; '),
          previousStatus: before.status,
          newStatus: after.status,
          changes: changes.slice(0, 500),
        },
        actor,
      );
    } catch (e) {
      // the save is committed: the trail never fails it
      console.error('Activity log failed:', (e as Error).message);
    }
    return after;
  }

  /** Activity of one application, newest first. */
  async activityOf(id: string, actor?: Actor) {
    const app = await this.apps.get(id);
    ensure(app, 'Application not found', 404);
    if (actor) await assertCanViewApplication(this.db.pool, actor, app);
    return activityFeed({applicationId: id, limit: 500});
  }

  /** A field-level change list recorded by the workspace after a save (always an UPDATE; the actor is the session). */
  async recordClientActivity(
    id: string,
    entry: {section: string; tabIndex?: number | null; title: string; details?: string; changes?: unknown[]},
    actor: Actor,
  ) {
    const app = await this.apps.get(id);
    ensure(app, 'Application not found', 404);
    await assertCanViewApplication(this.db.pool, actor, app);
    const view = this.viewStage(await this.config.load(app.workflow_freeze_id), await this.apps.stageProgress(id));
    await logActivity(
      {
        applicationId: id,
        stageCode: view?.code,
        section: entry.section,
        tabIndex: entry.tabIndex ?? null,
        actionType: 'UPDATE',
        title: entry.title,
        details: entry.details ?? '',
        changes: entry.changes?.length ? entry.changes : null,
      },
      actor,
    );
    return {ok: true};
  }

  /**
   * What stops the final approval, for every stage: the workflow's required fields and minimum item counts
   * (crm_workflow_stage_fields), mandatory documents of the checklist without a file, the signed FAP form,
   * and deeds whose shares do not add up to exactly 100%. `target` tells the screen which part to open.
   */
  private async approvalGaps(id: string, app: any, onlyStage?: string) {
    return (await this.collectStageCheckData(id, app, onlyStage)).gaps;
  }

  private async collectStageCheckData(id: string, app: any, onlyStage?: string) {
    const detail: any = await this.detailOr404(id);
    // The Pre-Analysis form is a document of its own: its required fields are checked against it
    detail.preAnalysis = (await readPreAnalysisForm(this.apps.pool, id)) ?? {};
    const cfg = await this.config.load(app.workflow_freeze_id);
    const [rules] = await this.apps.pool.query<any[]>(
      `SELECT st.code AS stage_code,ff.form_code,fs.code AS section_code,fs.name AS section_name,ff.code,ff.label,ff.is_enforceable
       FROM ${CRM.frozenWorkflowStageFields} sf
       JOIN ${CRM.masterFormFields} ff ON ff.code=sf.form_field_code
       JOIN ${CRM.masterFormSections} fs ON fs.code=ff.section_code
       JOIN ${CRM.frozenWorkflowStages} st ON st.workflow_freeze_id=sf.workflow_freeze_id AND st.code=sf.stage_code
       WHERE sf.workflow_freeze_id=? AND sf.is_mandatory=1${onlyStage ? ' AND st.code=?' : ''}`,
      onlyStage ? [cfg.id, onlyStage] : [cfg.id],
    );
    const stageName = (code: string) => (onlyStage ? undefined : cfg.stageByCode.get(code)?.name);
    const evaluated = evaluateMandatoryRules(
      detail,
      // the field by its code, the label from the master field
      rules.map(r => ({stageCode: r.stage_code, formCode: r.form_code, sectionCode: r.section_code, section: r.section_name, code: r.code, fieldLabel: r.label, enforceable: !!r.is_enforceable})),
      stageName,
    );
    const gaps: {target: string; label: string; detail?: string}[] = evaluated.gaps;
    const checks: any[] = detail.documentChecks || [];
    const missingDocs = checks.filter((d: any) => d.isMandatory && !(d.files || []).length && (!onlyStage || d.stageCode === onlyStage));
    // The deeds are filled in the stage whose workflow has the approval of the deed section; without one, in the first stage.
    const [deedPlace] = await this.apps.pool.query<any[]>(
      `SELECT stage_code FROM ${CRM.frozenWorkflowApprovalAssignments} WHERE workflow_freeze_id=? AND scope_type='SECTION' AND section_code=? LIMIT 1`,
      [cfg.id, DEED_SECTION],
    );
    const deedStage: string | undefined = deedPlace[0]?.stage_code ?? cfg.stages[0]?.code;
    for (const d of missingDocs)
      gaps.push({target: 'DOCUMENTS', label: `Document ${d.documentName}`, detail: stageName(d.stageCode)});
    if (!onlyStage && checks.some(d => d.documentCode === FAP_DOCUMENT) && !app.is_fap_doc_uploaded && !missingDocs.some((d: any) => d.documentCode === FAP_DOCUMENT))
      gaps.push({target: 'DOCUMENTS', label: 'Signed FAP document', detail: cfg.stages[0]?.name});
    // The list rules of Master Data > Business Rules (at least N rows, shares that add up to the total): the Legal ones in the stage where the
    // deeds are filled in, the others at the final approval.
    const legalHere = !onlyStage || onlyStage === deedStage;
    const legalStageLabel = deedStage ? stageName(deedStage) : undefined;
    const ruleGaps = listRuleGaps(detail, await loadAttachedRules(this.apps.pool), t => (t === 'LEGAL' ? legalHere : !onlyStage));
    // a missing row is said by the rule, so the workflow's general "At least one entry in ..." of the Legal sections is not listed as well
    if (ruleGaps.some(g => g.target === 'LEGAL' && g.operatorCode === 'ROWS_GTE'))
      for (let i = gaps.length - 1; i >= 0; i--) if (gaps[i].target === 'LEGAL' && gaps[i].label.startsWith('At least one entry in')) gaps.splice(i, 1);
    for (const g of ruleGaps) gaps.push({...g, detail: [g.detail, g.target === 'LEGAL' ? legalStageLabel : undefined].filter(Boolean).join(', ')});
    const comparisonRequired = rules.some(r => r.section_code === COMPARISON_SECTION && Boolean(r.is_enforceable));
    const paComparisonRequired = rules.some(r => r.section_code === PA_PROFILE.section && Boolean(r.is_enforceable));
    return {gaps, detail, mandatoryCounts: evaluated.counts, deedStage, comparisonRequired, paComparisonRequired};
  }
}
