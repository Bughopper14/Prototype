/** Helpers to determine when a document, workflow stage step, or application is finally approved and locked against file uploads/deletes. */

export function isApplicationApproved(app: any): boolean {
  return String(app?.status || '').toUpperCase() === 'APPROVED';
}

export function isStageApproved(app: any, stageCode?: string | null): boolean {
  if (!app) return false;
  if (isApplicationApproved(app)) return true;
  if (!stageCode) return false;
  const sp = (app.stageProgress || []).find((s: any) => s.stage === stageCode);
  const wf = (app.workflow?.stages || []).find((s: any) => s.code === stageCode);
  return Boolean(sp?.completed || String(wf?.status || '').toUpperCase() === 'APPROVED');
}

export function isChecklistDocApproved(rowOrCheck: any): boolean {
  if (!rowOrCheck) return false;
  const chk = rowOrCheck.check ?? rowOrCheck;
  const approval = chk?.approval;
  const steps: any[] = approval?.steps || [];
  const totalSteps = steps.length;
  const approvedSteps = steps.filter((s: any) => s.status === 'APPROVED').length;
  const isRejected =
    !approval?.reopened &&
    (chk?.approvalStatus === 'REJECTED' ||
      chk?.approval_status === 'REJECTED' ||
      approval?.state === 'REJECTED' ||
      steps.some((s: any) => s.status === 'REJECTED' && !s.reopened));
  if (isRejected) return false;
  return Boolean(
    !approval?.reopened &&
      (chk?.approvalStatus === 'APPROVED' ||
        chk?.approval_status === 'APPROVED' ||
        approval?.state === 'APPROVED' ||
        rowOrCheck.status === 'VERIFIED' ||
        (totalSteps > 0 && approvedSteps === totalSteps)),
  );
}

export function isChecklistDocInReview(rowOrCheck: any): boolean {
  if (!rowOrCheck) return false;
  if (isChecklistDocApproved(rowOrCheck)) return false;
  const chk = rowOrCheck.check ?? rowOrCheck;
  const approval = chk?.approval;
  const steps: any[] = approval?.steps || [];
  const isRejected =
    !approval?.reopened &&
    (chk?.approvalStatus === 'REJECTED' ||
      chk?.approval_status === 'REJECTED' ||
      approval?.state === 'REJECTED' ||
      steps.some((s: any) => s.status === 'REJECTED' && !s.reopened));
  if (isRejected) return false;
  return Boolean(
    approval?.state === 'IN_APPROVAL' ||
      chk?.approvalStatus === 'IN_APPROVAL' ||
      chk?.approval_status === 'IN_APPROVAL',
  );
}
