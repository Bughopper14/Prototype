/** The tabs of the application workspace: names, numbering, order per stage and the authority needed to view each. */
import {SCREEN} from '@/shared/master-data';
/** Tab id → name. The ids are stored with activity entries (tab_index), so they never change. */
export const TABS: Record<number, string> = {
  0: 'FAP Form',
  1: 'Stakeholders',
  4: 'Financial statements',
  5: 'Legal',
  6: 'Document Comparison',
  7: 'Activity',
  8: 'Pre Analysis Form',
  9: 'Document Checklist',
  10: 'Approvals',
  11: 'Submit',
};


/**
 * Tab ids shown in each stage. References, financing proposal and financial statements are part of the
 * FAP form (sections 07-09), so "Business & banks" is no longer a tab of its own.
 */
export function stageTabOrder(activeStage: string): number[] {
  if (activeStage === SCREEN.PRE_ANALYSIS) return [8, 6, 9, 11, 10, 7];
  if (activeStage === SCREEN.DOCUMENTS) return [6, 9, 11, 10, 7];
  return [0, 5, 1, 6, 9, 11, 10, 7];
}

/** A tab is only offered when the user's role may view that section. */
export const TAB_VIEW_AUTHORITY: Record<number, string | readonly string[]> = {
  0: 'CRM_CUSTOMER-PIC_VIEW',
  1: 'CRM_STAKEHOLDER_VIEW',
  5: 'CRM_LEGAL_VIEW',
  6: 'CRM_DOCUMENT_COMPARISON_VIEW',
  7: 'CRM_APPLICATION-ACTIVITY_VIEW',
  8: ['CRM_APPLICATION_VIEW', 'CRM_APPLICATION_ADMIN_VIEW'],
  9: 'CRM_DOCUMENT_CHECKLIST_VIEW',
  10: ['CRM_APPLICATION_VIEW', 'CRM_APPLICATION_ADMIN_VIEW'],
  11: 'CRM_WORKFLOW_SUBMIT',
};
