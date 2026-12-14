import {COMPARISON_PROFILES, COMPARISON_SECTION, DEED_SECTION, PA_COMPARISON_SECTION} from '@liugong/shared';
import type {RuleGap} from './business-rule-check';
import type {MandatoryEvaluation} from './mandatory-check';

/**
 * Stage readiness progress weights across active pillars:
 * - Form mandatory columns: 20%
 * - Legal (mandatory legal columns + deeds structure + Legal approval): 40%
 * - Documents (mandatory documents + document/comparison approval): 40%
 *
 * When a stage omits one or more pillars (e.g. Pre-Analysis has no Legal pillar), active weights are normalized to 100%.
 */
export const STAGE_PROGRESS_WEIGHTS = {
  form: 20,
  legal: 40,
  documents: 40,
} as const;

const LEGAL_COLUMNS_SHARE = 15 / 40;
const LEGAL_DEEDS_SHARE = 25 / 40;

export interface StageProgressInput {
  stageCode: string;
  deedStageCode?: string;
  detail: any;
  mandatoryCounts: MandatoryEvaluation['counts'];
  comparisonRequiredOnStage: boolean;
  fapHasOwnApproval: boolean;
  comparisonStale: boolean;
  /** The same three facts for the Pre-analysis document and its Pre-analysis Document Comparison section. */
  pa?: {comparisonRequiredOnStage: boolean; hasOwnApproval: boolean; comparisonStale: boolean};
  mergedGapsCount: number;
  /** The Legal list rules not met yet (listRuleGaps): at least N deeds or stakeholders, shares that add up to the total. */
  legalRuleGaps?: RuleGap[];
}

/** Where each comparison section keeps its approval in the application detail. */
const DETAIL_KEY: Record<string, string> = {[COMPARISON_SECTION]: 'comparisonApproval', [PA_COMPARISON_SECTION]: 'paComparisonApproval'};

function approvedStepFraction(steps: any[]): number {
  const active = steps.filter(s => s.status !== 'CANCELLED');
  if (!active.length) return 0;
  const approved = active.filter(s => s.status === 'APPROVED').length;
  return approved / active.length;
}

function approvalRoundSteps(detail: any, scope: string, sectionCode: string, subjectId?: string): any[] {
  const rounds: any[] = detail?.approval?.current || [];
  const match = rounds.find(
    c =>
      c.scope === scope &&
      c.sectionCode === sectionCode &&
      (subjectId ? c.subjectId === subjectId : !c.subjectId),
  );
  return Array.isArray(match?.steps) ? match.steps : [];
}

function scoreDeed(deed: any, hasDeedApproval: boolean, detail: any, ruleGaps: RuleGap[]): number {
  const own = ruleGaps.filter(g => g.group !== undefined && g.group === String(deed.id ?? deed.deedNumber ?? ''));
  // too few stakeholders, then shares that do not add up (Business Rules)
  if (own.some(g => g.operatorCode === 'ROWS_GTE')) return 0.2;
  if (own.some(g => g.operatorCode === 'SUM_EQ')) return 0.3;

  if (!hasDeedApproval) return 1;

  const status = String(deed.approval?.status || 'NOT_SUBMITTED').toUpperCase();
  const roundSteps = approvalRoundSteps(detail, 'SECTION', DEED_SECTION, deed.id);

  if (status === 'REJECTED' || roundSteps.some(s => s.status === 'REJECTED')) return 0.35;

  if (status === 'APPROVED' && (!roundSteps.length || roundSteps.every(s => s.status === 'APPROVED'))) {
    return 1;
  }

  if (status === 'IN_APPROVAL' || roundSteps.some(s => s.status === 'PENDING' || s.status === 'WAITING')) {
    return 0.7 + 0.25 * approvedStepFraction(roundSteps);
  }

  // Valid 100% deed saved in Legal, awaiting submission for approval.
  return 0.5;
}

function scoreLegalPillar(input: StageProgressInput, hasDeedApproval: boolean): {active: boolean; score: number} {
  const {stageCode, deedStageCode, detail, mandatoryCounts} = input;
  const isDeedStage = stageCode === deedStageCode || hasDeedApproval;
  const legalFieldTotal = mandatoryCounts.legal.total;
  if (!isDeedStage && legalFieldTotal === 0) return {active: false, score: 1};

  const colScore = legalFieldTotal > 0 ? mandatoryCounts.legal.completed / legalFieldTotal : 1;
  if (!isDeedStage) return {active: true, score: colScore};

  const deeds: any[] = Array.isArray(detail?.legal?.deeds) ? detail.legal.deeds : [];
  let deedsScore = 0;
  if (deeds.length > 0) {
    const ruleGaps = input.legalRuleGaps ?? [];
    const avg = deeds.reduce((sum, d) => sum + scoreDeed(d, hasDeedApproval, detail, ruleGaps), 0) / deeds.length;
    // A deed rule "at least N rows" that is not met (no establishment deed) keeps the stage blocked even if other deeds exist.
    const deedsMissing = ruleGaps.some(g => g.operatorCode === 'ROWS_GTE' && g.sectionCode === DEED_SECTION);
    deedsScore = deedsMissing ? Math.min(0.4, avg) : avg;
  }

  if (legalFieldTotal === 0) return {active: true, score: deedsScore};
  return {active: true, score: LEGAL_COLUMNS_SHARE * colScore + LEGAL_DEEDS_SHARE * deedsScore};
}

function scoreComparisonState(detail: any, hasFapFile: boolean, comparisonStale: boolean, section: string = COMPARISON_SECTION): number {
  const compState = String(detail?.[DETAIL_KEY[section]]?.state || 'NOT_STARTED').toUpperCase();
  const compSteps = approvalRoundSteps(detail, 'SECTION', section);

  if (compState === 'REJECTED' || compState === 'REOPENED' || compSteps.some(s => s.status === 'REJECTED')) {
    return 0.25;
  }
  if (compState === 'APPROVED' && !comparisonStale) return 1;
  if (compState === 'IN_APPROVAL' && !comparisonStale) {
    return 0.7 + 0.25 * approvedStepFraction(compSteps);
  }
  return hasFapFile ? 0.45 : 0;
}

function scoreDocumentItem(
  doc: any,
  opts: {
    hasOwnDocApproval: boolean;
    usesComparisonApproval: boolean;
    detail: any;
    comparisonStale: boolean;
    section?: string;
  },
): number {
  const files: any[] = Array.isArray(doc.files) ? doc.files : [];
  if (files.length === 0) return 0;

  const {hasOwnDocApproval, usesComparisonApproval, detail, comparisonStale} = opts;
  if (!hasOwnDocApproval && !usesComparisonApproval) return 1;

  const approvalStatus = String(doc.approvalStatus || '').toUpperCase();
  const docState = String(doc.approval?.state || approvalStatus || 'NOT_STARTED').toUpperCase();

  if (usesComparisonApproval) {
    const compScore = scoreComparisonState(detail, true, comparisonStale, opts.section);
    if (!hasOwnDocApproval) return compScore;

    // Both own DOCUMENT approval and Document Comparison apply to FAP.
    if (docState === 'REJECTED' || approvalStatus === 'REJECTED' || compScore === 0.25) return 0.25;
    if ((approvalStatus === 'APPROVED' || doc.status === 'APPROVED') && compScore === 1) return 1;
    if (approvalStatus === 'WAITING_COMPARISON' || doc.approval?.waitingFor) {
      const compSteps = Array.isArray(doc.approval?.waitingSteps) ? doc.approval.waitingSteps : [];
      const waitingStarted = !comparisonStale && compSteps.some((s: any) => s.status === 'PENDING' || s.status === 'WAITING' || s.status === 'APPROVED');
      return waitingStarted ? 0.8 + 0.15 * approvedStepFraction(compSteps) : 0.75;
    }
    if (docState === 'IN_APPROVAL' || approvalStatus === 'IN_APPROVAL' || doc.status === 'SUBMITTED') {
      return 0.65 + 0.2 * approvedStepFraction(doc.approval?.steps || []);
    }
    return 0.45;
  }

  if (docState === 'REJECTED' || approvalStatus === 'REJECTED') return 0.25;
  if (approvalStatus === 'APPROVED' || doc.status === 'APPROVED' || (docState === 'APPROVED' && !doc.approval?.again)) return 1;
  if (docState === 'IN_APPROVAL' || approvalStatus === 'IN_APPROVAL' || doc.status === 'SUBMITTED') {
    return 0.7 + 0.25 * approvedStepFraction(doc.approval?.steps || []);
  }
  return 0.45;
}

function scoreDocumentsPillar(
  input: StageProgressInput,
  docApprovalCodes: Set<string>,
  hasComparisonApproval: Set<string>,
): {active: boolean; score: number} {
  const {stageCode, detail} = input;
  // per comparison section: is its approval on this stage, is the document required by the stage, has the document an approval of its own, is the file newer than the round
  const facts = COMPARISON_PROFILES.map(p => {
    const pa = p.key === 'pa';
    const f = pa ? input.pa : {comparisonRequiredOnStage: input.comparisonRequiredOnStage, hasOwnApproval: input.fapHasOwnApproval, comparisonStale: input.comparisonStale};
    return {profile: p, hasApproval: hasComparisonApproval.has(p.section), required: !!f?.comparisonRequiredOnStage, own: !!f?.hasOwnApproval, stale: !!f?.comparisonStale};
  });
  const factOf = (code: string) => facts.find(f => f.profile.document === code);
  const allDocs: any[] = Array.isArray(detail?.documentChecks) ? detail.documentChecks : [];

  const stageDocs: any[] = [];
  const seenIds = new Set<string>();
  const pushDoc = (d: any) => {
    if (!d || seenIds.has(d.id)) return;
    seenIds.add(d.id);
    stageDocs.push(d);
  };

  for (const d of allDocs) {
    const isStageMandatory = d.stageCode === stageCode && Boolean(d.isMandatory);
    const isRequiredComparisonFap = !!factOf(d.documentCode)?.required;
    const isUploadedOptionalWithApproval =
      d.stageCode === stageCode && !d.isMandatory && (d.files || []).length > 0 && docApprovalCodes.has(d.documentCode);
    if (isStageMandatory || isRequiredComparisonFap || isUploadedOptionalWithApproval) {
      pushDoc(d);
    }
  }

  const scores = stageDocs.map(d => {
    const fact = factOf(d.documentCode);
    return scoreDocumentItem(d, {
      hasOwnDocApproval: d.stageCode === stageCode ? docApprovalCodes.has(d.documentCode) : !!fact?.own,
      usesComparisonApproval: !!fact?.hasApproval,
      detail,
      comparisonStale: !!fact?.stale,
      section: fact?.profile.section,
    });
  });

  // When a comparison approval is assigned to this stage without any row of its document yet, track the comparison itself.
  for (const fact of facts) {
    if (!fact.hasApproval || stageDocs.some(d => d.documentCode === fact.profile.document)) continue;
    const doc = allDocs.find(d => d.documentCode === fact.profile.document);
    scores.push(scoreComparisonState(detail, (doc?.files || []).length > 0, fact.stale, fact.profile.section));
  }

  if (!scores.length) return {active: false, score: 1};
  const avg = scores.reduce((sum, s) => sum + s, 0) / scores.length;
  return {active: true, score: avg};
}

/**
 * Computes weighted stage submission readiness (0–100) using active pillar weights:
 * Form (20), Legal (40), Documents (40), normalized to 100% across active pillars.
 */
export function calculateWeightedStageProgress(input: StageProgressInput): number {
  if (input.mergedGapsCount === 0) return 100;

  const places: any[] = Array.isArray(input.detail?.approvalPlaces) ? input.detail.approvalPlaces : [];
  const hasDeedApproval = places.some(
    p => p.scope === 'SECTION' && p.sectionCode === DEED_SECTION && p.stageCode === input.stageCode,
  );
  const hasComparisonApproval = new Set(
    COMPARISON_PROFILES.filter(c => places.some(p => p.scope === 'SECTION' && p.sectionCode === c.section && p.stageCode === input.stageCode)).map(c => c.section),
  );
  const docApprovalCodes = new Set<string>(
    places
      .filter(p => p.scope === 'DOCUMENT' && p.stageCode === input.stageCode && p.documentCode)
      .map(p => String(p.documentCode)),
  );

  const pillars: Array<{weight: number; score: number}> = [];

  if (input.mandatoryCounts.form.total > 0) {
    pillars.push({
      weight: STAGE_PROGRESS_WEIGHTS.form,
      score: input.mandatoryCounts.form.completed / input.mandatoryCounts.form.total,
    });
  }

  const legal = scoreLegalPillar(input, hasDeedApproval);
  if (legal.active) {
    pillars.push({weight: STAGE_PROGRESS_WEIGHTS.legal, score: legal.score});
  }

  const docs = scoreDocumentsPillar(input, docApprovalCodes, hasComparisonApproval);
  if (docs.active) {
    pillars.push({weight: STAGE_PROGRESS_WEIGHTS.documents, score: docs.score});
  }

  if (!pillars.length) return 99;

  const totalWeight = pillars.reduce((sum, p) => sum + p.weight, 0);
  const weightedSum = pillars.reduce((sum, p) => sum + p.score * p.weight, 0);
  const rawPct = (weightedSum / totalWeight) * 100;
  if (rawPct <= 0) return 0;
  return Math.max(1, Math.min(99, Math.round(rawPct)));
}
