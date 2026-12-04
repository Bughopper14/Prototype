/**
 * Dynamic workflow-driven labels for Legal deed approvals (Principle P1/P2 in audited.md):
 * reads approver authorities from application.approvalPlaces & application.approval.current
 * instead of hardcoding any department name or middle-dot separator.
 */
import {rejectedPart, reopenCauses} from '@/modules/crm/applications/components/workspace/approval-shared';
import {approverLabel, approverList, DEED_SECTION, deedApprovalStatus} from '@liugong/shared';

export function getDeedApprovalPlace(application: any) {
  const places: any[] = application?.approvalPlaces || [];
  return places.find(p => p.scope === 'SECTION' && p.sectionCode === DEED_SECTION) || null;
}

export function getDeedApproversText(application: any): string | null {
  const place = getDeedApprovalPlace(application);
  if (!place) return null;
  const text = approverList(place.levels || []);
  return text || null;
}

export function getDeedRound(application: any, deedId?: string | null) {
  if (!deedId) return null;
  const current: any[] = application?.approval?.current || [];
  return (
    current.find(
      c => c.scope === 'SECTION' && c.sectionCode === DEED_SECTION && c.subjectId === deedId,
    ) || null
  );
}

export function isDeedReopened(application: any, deed: any): boolean {
  const round = getDeedRound(application, deed?.id);
  const steps: any[] = round?.steps || [];
  return steps.length > 0 && steps.some(s => s.reopened) && !steps.some(s => s.status === 'REJECTED' && !s.reopened);
}

export function getDeedWaitingText(application: any, deed: any): string {
  const round = getDeedRound(application, deed?.id);
  const steps: any[] = round?.steps || [];
  const pending = steps.filter(s => s.status === 'PENDING');
  if (pending.length > 0) {
    const who = approverList(pending);
    if (who) return `Waiting for ${who}`;
  }
  return 'Waiting for review';
}

export function getDeedRejectionDetails(application: any, deed: any): {
  byLabel: string;
  at: string | null;
  remarks: string;
  /** Who rejected it and where, e.g. "FAP stage was rejected by Legal Manager" (the deed itself, or the stage or group above it). */
  headline: string;
  isReopened: boolean;
} | null {
  const status = deedApprovalStatus(deed);
  const reopened = isDeedReopened(application, deed);
  if (status !== 'REJECTED' && !reopened) return null;

  const round = getDeedRound(application, deed?.id);
  const steps: any[] = round?.steps || [];
  const rejectedStep = steps.find(s => s.status === 'REJECTED' && !s.reopened);
  const stepDecision = rejectedStep?.decisions?.find((d: any) => d.decision === 'REJECTED') || rejectedStep?.decisions?.at(-1);

  const stepRole = rejectedStep
    ? approverLabel(rejectedStep.authorityName, rejectedStep.isPicMarketing)
    : '';
  const actorName = stepDecision?.by || stepDecision?.decidedByName || deed?.approval?.decidedBy || '';
  const byLabel = actorName || stepRole || 'Reviewer';
  const at = stepDecision?.decidedAt || rejectedStep?.completedAt || deed?.approval?.decidedAt || null;
  const remarks = String(
    stepDecision?.remarks || rejectedStep?.remarks || deed?.approval?.remarks || '',
  ).trim();

  // a deed opened again by the rejection of a stage or group: that rejection is the one to show
  const cause = reopened && !rejectedStep ? reopenCauses(steps)[0] : null;
  if (cause) {
    const reason = String(cause.remarks || '').replace(/<[^>]*>/g, '').replace(/&nbsp;/gi, ' ').trim();
    return {byLabel: cause.by, at: cause.decidedAt || at, remarks: reason, headline: `${rejectedPart(cause)} was rejected by ${cause.by}`, isReopened: true};
  }
  return {
    byLabel,
    at,
    remarks,
    headline: `Rejected by ${byLabel}`,
    isReopened: reopened && status !== 'REJECTED',
  };
}

export function countDeedsNeedingAttention(application: any): number {
  const deeds: any[] = application?.legal?.deeds || [];
  return deeds.filter(d => deedApprovalStatus(d) === 'REJECTED' || isDeedReopened(application, d)).length;
}
