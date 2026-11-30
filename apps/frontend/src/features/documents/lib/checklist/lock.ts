/** Whether a workflow stage (or the whole application) is finally approved: its checklist can no longer be customized. */
function isApplicationApproved(app: any): boolean {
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
