/**
 * The `status` of a checklist row (crm_application_document_checklists): PENDING without a file, UPLOADED with a file that is not submitted (or was
 * rejected), SUBMITTED once it is handed in (in approval, waiting for another approval, or submitted where there is none), APPROVED when it counts
 * as approved. It says the same as the screens, so it is worked out from the document as the detail of the application shows it. Pure.
 */
export type ChecklistStatus = 'PENDING' | 'UPLOADED' | 'SUBMITTED' | 'APPROVED';

export function checklistStatus(doc: any): ChecklistStatus {
  if (!doc.files?.length) return 'PENDING';
  const approval = doc.approval;
  const steps: any[] = approval?.steps || [];
  // a document that only follows its stage stays approved when the stage is opened again: nobody rejected it, its approval is history
  if (approval?.inheritedFrom?.type === 'FORM' && steps.length > 0 && steps.every(s => s.reopened)) return 'APPROVED';
  const rejected =
    !approval?.reopened &&
    (doc.approvalStatus === 'REJECTED' || approval?.state === 'REJECTED' || steps.some(s => s.status === 'REJECTED' && !s.reopened));
  if (rejected) return 'UPLOADED';
  // its own approval is done, but it counts as approved only after another one
  if (approval?.waitingFor) return 'SUBMITTED';
  const approved =
    !approval?.reopened &&
    (doc.approvalStatus === 'APPROVED' || approval?.state === 'APPROVED' || (steps.length > 0 && steps.every(s => s.status === 'APPROVED')));
  if (approved) return 'APPROVED';
  return doc.approvalStatus === 'IN_APPROVAL' || approval?.state === 'IN_APPROVAL' || doc.submitted ? 'SUBMITTED' : 'UPLOADED';
}
