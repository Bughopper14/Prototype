/** What the current user may see and do in the workspace: tabs, edit rights, workflow buttons and lock state. */
import {screenOfForm} from '@liugong/shared';
import {useEffect} from 'react';
import {isPreAnalysisReached} from '@/modules/crm/applications/lib/workspace/stage';
import {
  stageTabOrder,
  TAB_VIEW_AUTHORITY,
  TABS,
} from '@/modules/crm/applications/lib/workspace/tabs';
import {hasAnyAuthority, hasAuthority} from '@/shared/lib/auth';
import {SCREEN, screenOfStage, useMasterData, workflowStages} from '@/shared/master-data';

export function useWorkspaceAccess({
  a,
  user,
  draft,
  activeStage,
  tab,
  setTab,
}: {
  a: any;
  user: any;
  draft: any;
  activeStage: string;
  tab: number;
  setTab: (v: number) => void;
}) {
  const isFapStage = activeStage === SCREEN.FAP;
  const preAnalysisReached = isPreAnalysisReached(a, draft);
  // The stage the workspace is showing, or the stage of the application's status when that is a later one (for example
  // ICLF, which has no screen of its own yet): "Active Stage" names the stage the application is really in.
  const master = useMasterData();
  const appStages: {code: string; formCode?: string | null}[] = a?.workflow?.stages || [];
  const stageCodes = appStages.length ? appStages.map(s => s.code) : workflowStages(master).map(s => s.value);
  // the stage the workspace shows is the first stage of the workflow whose form opens that screen (never a fixed code)
  const viewScreen = preAnalysisReached ? SCREEN.PRE_ANALYSIS : SCREEN.FAP;
  const viewStage = appStages.find(s => screenOfStage(s) === viewScreen)?.code ?? stageCodes[0] ?? '';
  const realStage: string | undefined = a.workflowStage?.code;
  const currentAppStage =
    realStage && stageCodes.indexOf(realStage) > stageCodes.indexOf(viewStage) ? realStage : viewStage;

  // The FAP form tabs (FAP Form, Legal, Stakeholders) belong to the FAP-FORM stage: a workflow without that form does not show them.
  const workflowStagesOfApp: {formCode?: string | null}[] = a?.workflow?.stages || [];
  const usesFapForm = !workflowStagesOfApp.length || workflowStagesOfApp.some(s => screenOfForm(s.formCode) === 'FAP');
  const stageOrder = stageTabOrder(activeStage).filter(id => usesFapForm || ![0, 1, 5].includes(id));
  // The Approvals tab (10) is for the people who approve: administrators, and whoever holds the authority of a step of this application's approval
  // rounds (open or finished). The backend decides it (`approval.involved`); someone who may only view the application does not get the tab.
  const takesPartInApproval = Boolean(a.approval?.involved);
  const canViewTab = (id: number) => {
    const req = TAB_VIEW_AUTHORITY[id];
    if (!req) return false;
    return Array.isArray(req) ? hasAnyAuthority(user, ...req) : hasAuthority(user, req as string);
  };
  const tabOrder = stageOrder.filter(id => canViewTab(id) && (id !== 10 || takesPartInApproval));
  useEffect(() => {
    if (tabOrder.length && !tabOrder.includes(tab)) setTab(tabOrder[0]);
  }, [tabOrder.join(','), tab]);

  // Submitting the stage that shows the FAP form locks the form (profile, contact person, legal deeds/stakeholders, and sections 05-08); a
  // rejection of the stage opens it again. The approval of a document does not lock it.
  const fapFormLocked = Boolean(a?.fapFormLocked);
  // What the user may edit comes from the authorities of their DB role and approval state
  // Legal takes a new deed until the FAP stage is submitted (a rejection of the stage opens it again); a submitted or approved deed is locked on its own (deed.frozen)
  const deedNeedsChanges = (a?.legal?.deeds || []).some((d: any) => !d.frozen);
  const canLegal = hasAuthority(user, 'CRM_LEGAL_EDIT') && (!a?.fapStageApproved || deedNeedsChanges);
  const hasCustPicAuth = hasAuthority(user, 'CRM_CUSTOMER-PIC_EDIT');
  const docNeedsChanges = (codes: string[]) =>
    ((a?.documentChecks || []) as any[]).some(
      d =>
        codes.includes(String(d.documentCode || '').toUpperCase()) &&
        !d.addLocked &&
        (d.approvalStatus === 'REJECTED' || d.approval?.state === 'REJECTED' || !!d.approval?.afterRejection),
    );
  const canEditCustomerPic = hasCustPicAuth && !fapFormLocked;
  const canUploadNib = hasCustPicAuth && (!fapFormLocked || docNeedsChanges(['NIB']));
  const canUploadNpwp = hasCustPicAuth && (!fapFormLocked || docNeedsChanges(['NPWP', 'NPWPUSAHA']));
  const canEdit = hasAuthority(user, 'CRM_BUSINESS-BANK_EDIT') && !fapFormLocked;
  const hasFinanceAuth = hasAuthority(user, 'CRM_FINANCIAL_EDIT') || hasAuthority(user, 'CRM_FINANCING-UNIT_EDIT');
  // the financial statements (09) are part of the FAP form: read-only with it, like the proposal
  const canFinance = hasFinanceAuth && !fapFormLocked;
  const canProposal = canFinance;

  return {
    isFapStage,
    isPreAnalysisReached: preAnalysisReached,
    currentAppStage,
    tabs: TABS,
    stageTabOrder: stageOrder,
    tabOrder,
    canLegal,
    canEditCustomerPic,
    canUploadNib,
    canUploadNpwp,
    canEdit,
    canFinance,
    canProposal,
    fapFormLocked,
  };
}
