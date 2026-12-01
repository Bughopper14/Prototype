/**
 * How an approver is named on screen and in messages. The only source is the approval step of the workflow (a master approval
 * level): its authority name ("CRM_FAP-FORM_BS_APPROVE" reads "FAP-FORM BS"), or the PIC Marketing level.
 * No department or role name is written in code.
 */
export function approverLabel(authorityName?: string | null, isPicMarketing?: boolean): string {
  const name = String(authorityName ?? '').trim();
  if (isPicMarketing || !name) return 'PIC Marketing';
  return name.replace(/^CRM_/i, '').replace(/_?(APPROVE|APPROVAL|APPROVER)$/i, '').replace(/_/g, ' ');
}

/** The distinct approvers of some steps, as one text ("FAP-FORM BS, PIC Marketing"). */
export const approverList = (steps: {authorityName?: string | null; isPicMarketing?: boolean}[]) =>
  [...new Set(steps.map(s => approverLabel(s.authorityName, s.isPicMarketing)))].join(', ');
