/**
 * Which approval a checklist document follows, and what that means for it, in one place: its own (DOCUMENT) approval when the workflow has one, else
 * what crm_master_mapping_documents maps it to (NIB and NPWP the FAP form, KTP, NPWP-EKITAS and the deed document the Legal deeds, the signed FAP and
 * Pre-analysis their Document Comparison), else nothing. Pure functions over what ApplicationsService.detail reads; the locks themselves are in file-locks.
 */
import {DEED_SECTION, COMPARISON_PROFILES, comparisonProfileOfDocument, comparisonProfileOfSection, type ComparisonProfile} from '@liugong/shared';
import {comparisonState} from '../../fap/comparison-state';
import {addedAfter, withFileApproval, type Round} from './file-approval';
import {lockDocument, type FapStage} from './file-locks';
import {checklistStatus} from './checklist-status';
import type {WorkflowConfig} from './workflow-config.repository';
import type {ApprovalsService} from '../../approvals/approvals.service';

type Rounds = Awaited<ReturnType<ApprovalsService['view']>>['current'];
type RawApprovals = Awaited<ReturnType<ApprovalsService['raw']>>;

const FAP_PROFILE = COMPARISON_PROFILES[0];

/** What the detail of an application has read that the documents follow. */
export type FollowContext = {
  cfg: WorkflowConfig;
  raw: RawApprovals;
  /** The current approval rounds (ApprovalsService.view().current). */
  current: Rounds;
  progress: any[];
  docMappings: Map<string, any>;
  sectionNames: Map<string, string>;
  /** The deeds of the application (id, deed_number, approval_status, decided_at). */
  deedRows: any[];
};

/** The newest of some points in time, or null when none is set. */
export function latestOf(times: (Date | string | null | undefined)[]): Date | null {
  const ms = times.filter(Boolean).map(t => new Date(t as Date | string).getTime());
  return ms.length ? new Date(Math.max(...ms)) : null;
}

/**
 * The files of a document that is approved through its parent (a stage, the deeds): the approval covers the files that were there when it was
 * given, so a file uploaded after it is not approved. `again` says there is such a file.
 */
export function coveredByApproval(files: any[], approvedAt: Date | string | null) {
  const at = approvedAt ? new Date(approvedAt).getTime() : NaN;
  const covered = (f: any) => f.approvalStatus === 'APPROVED' || new Date(f.createdAt).getTime() <= at;
  return {
    again: files.some(f => !covered(f)),
    files: files.map(f => (f.approvalStatus !== 'APPROVED' && covered(f) ? {...f, approvalStatus: 'APPROVED', approvedAt} : f)),
  };
}


/**
 * The approval each checklist document follows: its own (DOCUMENT) approval of the workflow, else what crm_master_mapping_documents maps it to (the stage of a FORM,
 * a SECTION such as the deeds or the Document Comparison), else none. The signed FAP / Pre-analysis with its own approval also waits for its comparison.
 */
export function documentApprovals(documents: any[], ctx: FollowContext) {
return documents.map(d => {
    const wanted = ctx.raw.templates.filter(t => t.scope === 'DOCUMENT' && !!d.documentCode && t.stageCode === d.stageCode && t.documentCode === d.documentCode);
    const shownStatus = (x?: {status: string; reopened: boolean}) => (!x ? 'NOT_STARTED' : x.status);
    if (!wanted.length) {
      const mapping = d.documentCode ? ctx.docMappings.get(String(d.documentCode).toUpperCase()) : undefined;
      if (!mapping || !mapping.inheritApproval) return {...d, approval: null};

      if (mapping.targetType === 'FORM') {
        const targetStage = ctx.cfg.stages.find(s => s.formCode === mapping.targetCode);
        if (!targetStage) return {...d, approval: null};
        const stageTemplates = ctx.raw.templates.filter(t => t.scope === 'STAGE' && t.stageCode === targetStage.code);
        const stageRound = ctx.current.find(c => c.scope === 'STAGE' && c.stageCode === targetStage.code);
        const sp = ctx.progress.find((p: any) => p.stage_code === targetStage.code);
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
        const secTemplates = ctx.raw.templates.filter(t => t.scope === 'SECTION' && t.sectionCode === mapping.targetCode);
        const secLabel = ctx.sectionNames.get(mapping.targetCode) || mapping.targetCode;
        if (!secTemplates.length) return {...d, approval: null, linkedTo: secLabel};
        let state: 'NOT_STARTED' | 'IN_APPROVAL' | 'APPROVED' | 'REJECTED' = 'NOT_STARTED';
        let latestApprovedAt: Date | null = null;
        let secRound = ctx.current.find(c => c.scope === 'SECTION' && c.sectionCode === mapping.targetCode && !c.subjectId);

        if (mapping.targetCode === DEED_SECTION) {
          const statuses = ctx.deedRows.map(r => String(r.approval_status || 'NOT_STARTED').toUpperCase());
          if (statuses.length > 0 && statuses.every(s => s === 'APPROVED')) {
            state = 'APPROVED';
            latestApprovedAt = latestOf(ctx.deedRows.map(r => r.decided_at));
          } else if (statuses.some(s => s === 'REJECTED')) {
            state = 'REJECTED';
          } else if (statuses.some(s => s === 'IN_APPROVAL')) {
            state = 'IN_APPROVAL';
          }
          const deedRounds = ctx.current.filter(c => c.scope === 'SECTION' && c.sectionCode === DEED_SECTION);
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
        const rejectedRounds = ctx.current.filter(c => c.scope === 'SECTION' && c.sectionCode === mapping.targetCode && c.steps.some(x => x.status === 'REJECTED'));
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
    const round = ctx.current.find(c => c.scope === 'DOCUMENT' && c.checklistId === d.id);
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
    const comparison = cmpProfile && d.approvalStatus === 'APPROVED' ? comparisonApproval(ctx.raw.templates, ctx.current, d, cmpProfile) : null;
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
          waitingFor: ctx.sectionNames.get(cmpProfile!.section) || cmpProfile!.section,
          // the levels of that approval, so the document view shows who is asked and why it was returned
          waitingSteps: ctx.current.find(c => c.scope === 'SECTION' && c.sectionCode === cmpProfile!.section && !c.subjectId)?.steps || [],
        },
      };
    }
    return {...d, approval: {steps, state, reopened, again, afterRejection, canRequest: (d.files || []).length > 0 && (state === 'NOT_STARTED' || state === 'REJECTED')}};
  });
}

/**
 * The approval of the Document Comparison section as its panel shows it (null when the workflow has none). It has its own state: when the FAP
 * document also has an approval of its own, that one is finished first and the checklist follows only it.
 */
export function comparisonApproval(templates: {scope: string; sectionCode?: string | null; documentCode?: string | null}[], current: any[], fap: any, profile: ComparisonProfile = FAP_PROFILE) {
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

/** A document linked to a form or section shows that approval only once it has a file: nothing is approved for a document that is not there. */
export function withoutFileNotApproved(documents: any[]) {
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
export function uploadRule(mapping: {targetType?: string; targetCode: string; blockManualUpload: boolean} | undefined, sectionNames: Map<string, string>) {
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
export function lockDocuments(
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
    const running = d.approvalStatus === 'IN_APPROVAL' || comparisonApproval(c.raw.templates, c.rounds, d, profile)?.state === 'OPEN';
    // the signed file also closes when its stage is submitted (what was rejected opens again with the stage)
    return {...locks, replaceLocked: stageOf.closed || stageOf.locked || running};
  });
}

/** The approval levels of each file (see workflow/file-approval): from the rounds of whatever approves the document. */
export function fileApprovals(documents: any[], c: {cfg: WorkflowConfig; approval: any; legal: any}) {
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

/** The checklist as the detail returns it: locks, the approval of each file, nothing approved without a file, the status and where it is uploaded. */
export function checklistView(
  documents: any[],
  c: {cfg: WorkflowConfig; progress: any[]; raw: any; approval: any; docMappings: Map<string, any>; sectionNames: Map<string, string>; legal: any; fapStageProgress: any; fapSubmit: any; fapStage: FapStage; paSubmit?: any; paStage?: FapStage},
) {
  return withoutFileNotApproved(
    fileApprovals(lockDocuments(documents, {...c, rounds: c.approval.current}), {cfg: c.cfg, approval: c.approval, legal: c.legal}),
  ).map(d => ({...d, status: checklistStatus(d), ...uploadRule(c.docMappings.get(String(d.documentCode || '').toUpperCase()), c.sectionNames)}));
}
