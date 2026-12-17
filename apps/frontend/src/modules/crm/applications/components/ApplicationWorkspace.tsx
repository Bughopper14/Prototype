import {ActivityPage, NibOcrModal, NpwpOcrModal} from '@/modules/crm/shell/components/lazy';
import {Documents} from '@/modules/crm/documents/components/Documents';
import {DocumentChecklistTab} from '@/modules/crm/documents/components/checklist/DocumentChecklistTab';
import {
  StageLockedPanel,
  useLockedStageState,
} from '@/modules/crm/documents/components/checklist/StageLockedCard';
import {FapArchiveModal} from '@/modules/crm/fap/components/FapArchiveModal';
import {DeedApprovalDialog} from '@/modules/crm/fap/legal/components/DeedApprovalDialog';
import {ArrowLeft, ShieldCheck} from 'lucide-react';

import {FormBottomActions} from '@/modules/crm/applications/components/workspace/FormBottomActions';
import {ApprovalPanel} from '@/modules/crm/applications/components/workspace/ApprovalPanel';
import {ApproverView} from '@/modules/crm/applications/components/workspace/ApproverView';
import {WorkspaceContext} from '@/modules/crm/applications/components/workspace/WorkspaceContext';
import {SaveLegalConfirmDialog} from '@/modules/crm/applications/components/workspace/dialogs/SaveLegalConfirmDialog';
import {
  ApprovalDecisionDialog,
  SubmitStageDialog,
} from '@/modules/crm/applications/components/workspace/dialogs/ApprovalDialogs';
import {ChevronStepper} from '@/modules/crm/applications/components/workspace/header/ChevronStepper';
import {DetailHeading} from '@/modules/crm/applications/components/workspace/header/DetailHeading';
import {DetailTabs} from '@/modules/crm/applications/components/workspace/header/DetailTabs';
import {CustomerTab} from '@/modules/crm/applications/components/workspace/tabs/CustomerTab';
import {LegalTab} from '@/modules/crm/applications/components/workspace/tabs/LegalTab';
import {PreAnalysisTab} from '@/modules/crm/applications/components/workspace/tabs/PreAnalysisTab';
import {StakeholdersTab} from '@/modules/crm/applications/components/workspace/tabs/StakeholdersTab';
import {
  useApplicationWorkspace,
  type ApplicationWorkspaceProps,
} from '@/modules/crm/applications/hooks/useApplicationWorkspace';
import {screenOf} from '@/modules/crm/applications/lib/workspace/stage';
import {parseBusinessRuleErrors, saveErrorShownAtFields, scrollToSaveError} from '@/shared/lib/scroll-to-error';
import {SCREEN, setSaveRuleErrors, useAttachedRules} from '@/shared/master-data';
import {FORM_SECTION} from '@liugong/shared';
import {useEffect, useLayoutEffect, useMemo, useRef, useState} from 'react';

const SECTION_ACCORDION_KEY: Record<string, string> = {
  [FORM_SECTION.FAP_DEBTOR]: 'fap-preview-sec-header',
  [FORM_SECTION.FAP_REGISTRATION]: 'fap-preview-sec-company',
  [FORM_SECTION.FAP_BUSINESS]: 'fap-preview-sec-business',
  [FORM_SECTION.FAP_PIC]: 'fap-preview-sec-pic',
  [FORM_SECTION.FAP_PURPOSE]: 'fap-preview-sec-purpose-assets',
  [FORM_SECTION.FAP_SEGMENTATION]: 'fap-preview-sec-projects',
  [FORM_SECTION.FAP_BANKS]: 'fap-preview-sec-banks',
  [FORM_SECTION.FAP_FACILITY]: 'fap-preview-sec-proposal',
  [FORM_SECTION.FAP_TERMS]: 'fap-preview-sec-proposal',
  [FORM_SECTION.FAP_REALIZATION]: 'fap-preview-sec-proposal',
  [FORM_SECTION.FAP_NOTES]: 'fap-preview-sec-proposal',
  [FORM_SECTION.FAP_DOCUMENTS]: 'fap-preview-sec-proposal',
  [FORM_SECTION.FAP_FINANCIAL]: 'fap-preview-sec-financial',
};

export function ApplicationWorkspace(props: ApplicationWorkspaceProps) {
  const state = useApplicationWorkspace(props);
  const {
    a,
    user,
    onBack,
    onChange,
    refreshDocuments,
    notify,
    nibOcrOpen,
    setNibOcrOpen,
    handleApplyNibOcr,
    npwpOcrOpen,
    setNpwpOcrOpen,
    handleApplyNpwpOcr,
    activeStage,
    approvalDeedId,
    setApprovalDeedId,
    setEditRequest,
    reviewHidden,
    setReviewHidden,
    tab,
    error,
    archiveModalOpen,
    setArchiveModalOpen,
    archivesList,
    loadingArchives,
    selectedArchiveIdx,
    setSelectedArchiveIdx,
    tabs,
    canEdit,
    applicationActivities,
    handleOpenSectionFromActivity,
  } = state;
  const lockedStage = useLockedStageState({
    application: a,
    draft: state.draft,
    activeScreen: activeStage,
    activeStageCode: state.activeStageCode,
  });
  const stageIsBlocked = Boolean(lockedStage.isLocked && lockedStage.activeStageTab);
  const attachedRules = useAttachedRules();
  const parsedRuleErrors = useMemo(() => parseBusinessRuleErrors(error, attachedRules), [error, attachedRules]);
  const parsedRuleKey = parsedRuleErrors.map(m => `${m.code}:${m.message}`).join('\u0001');
  const [serverRulesReady, setServerRulesReady] = useState(false);

  useEffect(() => () => setSaveRuleErrors({}), []);

  // Sync server business-rule errors to fields and auto-open any collapsed FAP Form accordion section holding them
  useLayoutEffect(() => {
    if (!error) {
      setSaveRuleErrors({});
      setServerRulesReady(false);
      return;
    }
    const nextMap = Object.fromEntries(parsedRuleErrors.map(m => [m.code, m.message]));
    setSaveRuleErrors(nextMap);
    if (tab === 0) {
      const toOpen: Record<string, boolean> = {};
      for (const m of parsedRuleErrors) {
        const key = SECTION_ACCORDION_KEY[m.sectionCode];
        if (key && !state.openSections[key]) toOpen[key] = true;
      }
      if (Object.keys(toOpen).length) {
        state.setOpenSections(prev => ({...prev, ...toOpen}));
      }
    }
    setServerRulesReady(true);
  }, [error, parsedRuleKey, tab]);

  // a refused save: go to the field whose message the error names, else to this banner (Save sits at the bottom of a long form)
  const errorRef = useRef<HTMLDivElement>(null);
  // a business rule refusal whose messages are already under the fields needs no banner as well
  const [errorAtFields, setErrorAtFields] = useState(false);
  useLayoutEffect(() => {
    setErrorAtFields(saveErrorShownAtFields(error));
  }, [error, serverRulesReady, state.openSections, parsedRuleKey, tab]);
  const hasClosingPendingAccordion =
    tab === 0 && parsedRuleErrors.some(m => SECTION_ACCORDION_KEY[m.sectionCode] && !state.openSections[SECTION_ACCORDION_KEY[m.sectionCode]]);
  const isBusinessRuleError =
    parsedRuleErrors.length > 0 ||
    /^Business rule:|^\d+\s+values break a business rule:/i.test(error.trim());
  const hideBannerForPendingFields = Boolean(
    error &&
      tab === 0 &&
      (isBusinessRuleError || (parsedRuleErrors.length > 0 && (!serverRulesReady || hasClosingPendingAccordion))),
  );
  useEffect(() => {
    if (!error || !serverRulesReady || hasClosingPendingAccordion) return;
    scrollToSaveError(
      error,
      errorAtFields || hideBannerForPendingFields ? null : errorRef.current,
      parsedRuleErrors.map(m => m.code),
    );
  }, [error, errorAtFields, serverRulesReady, hasClosingPendingAccordion, parsedRuleKey, tab]);
  return (
    <WorkspaceContext.Provider value={state}>
      <>
        <button type="button" className="btn-workspace-back back-link" onClick={onBack}>
          <ArrowLeft size={15} />
          <span>Back</span>
        </button>
        <DetailHeading />
        <ChevronStepper />
        <DetailTabs />
        {error && !errorAtFields && !hideBannerForPendingFields && (
          <div className="error" role="alert" ref={errorRef}>
            {error}
          </div>
        )}
        {/* a locked stage still shows what can only be read: the document checklist, activity, approvals and the submit page (no actions there) */}
        {stageIsBlocked && ![7, 9, 10, 11].includes(tab) ? (
          <StageLockedPanel
            activeStageTab={lockedStage.activeStageTab!}
            stageTabs={lockedStage.stageTabs!}
            stageProgressList={lockedStage.stageProgressList!}
            stageRows={lockedStage.stageRows!}
            onOpenStage={state.selectWorkflowStage}
          />
        ) : (
          <>
            {tab === 0 && (
              <section className="panel form-panel">
                <div className="panel-head">
                  <div>
                    <h2>{tabs[0]}</h2>
                    <p>Company profile, FAP physical form, and application details</p>
                  </div>
                  <div className="legal-panel-head-actions">
                    {!(state.canEditCustomerPic || canEdit || state.canProposal) && (
                      <span className="subtle-chip">
                        <ShieldCheck size={14} />
                        Read only
                      </span>
                    )}
                  </div>
                </div>
                <div className="form-body">
                  <CustomerTab />
                </div>
                <FormBottomActions />
              </section>
            )}
            <LegalTab />
            <StakeholdersTab />
            <PreAnalysisTab />
            {tab === 6 && (
              <Documents
                a={a}
                user={user}
                onChange={onChange}
                notify={notify}
                filterStage={activeStage}
                onSubmitStage={() => {
                  const wfStages: any[] = a.workflow?.stages || [];
                  const matched =
                    wfStages.find(s => screenOf(s) === activeStage) ??
                    wfStages.find(s => screenOf(s) === SCREEN.FAP) ??
                    wfStages[0];
                  state.setSubmitStageCode(matched?.code ?? null);
                }}
                onOpenChecklist={() => state.setTab(9)}
              />
            )}
            {tab === 11 && <ApprovalPanel />}
            {tab === 10 && <ApproverView />}
            {tab === 9 && (
              <DocumentChecklistTab
                application={a}
                draft={state.draft}
                user={user}
                onChange={onChange}
                notify={notify}
                activeScreen={activeStage}
                activeStageCode={state.activeStageCode}
                onSelectStage={state.selectWorkflowStage}
              />
            )}
            {tab === 7 && (
              <div style={{display: 'flex', flexDirection: 'column', gap: 16}}>
                <ActivityPage
                  activities={applicationActivities}
                  stages={a.workflow?.stages || []}
                  onOpen={handleOpenSectionFromActivity}
                  title="Activity"
                  emptyMessage="No activity for this application yet."
                />
              </div>
            )}
          </>
        )}
        {approvalDeedId && (
          <DeedApprovalDialog
            application={a}
            user={user}
            deedId={approvalDeedId}
            hidden={reviewHidden}
            onClose={() => setApprovalDeedId(null)}
            onEdit={what => {
              setEditRequest({id: approvalDeedId, what});
              setReviewHidden(true);
            }}
            onUpdated={onChange}
          />
        )}
        <SaveLegalConfirmDialog />
        <ApprovalDecisionDialog />
        <SubmitStageDialog />
        <NibOcrModal
          open={nibOcrOpen}
          onClose={() => setNibOcrOpen(false)}
          onApply={handleApplyNibOcr}
          notify={notify}
          applicationId={a?.isNew ? undefined : a?.id}
          current={{...state.draft, customer: {...(state.draft?.customer || {}), ...state.customerDraft}}}
          onDocumentUploaded={refreshDocuments}
          isApproved={a?.documentChecks?.some(
            (d: any) => d.documentCode === 'NIB' && d.approvalStatus === 'APPROVED',
          )}
        />
        <NpwpOcrModal
          open={npwpOcrOpen}
          onClose={() => setNpwpOcrOpen(false)}
          onApply={handleApplyNpwpOcr}
          notify={notify}
          applicationId={a?.isNew ? undefined : a?.id}
          current={{...state.draft, customer: {...(state.draft?.customer || {}), ...state.customerDraft}}}
          onDocumentUploaded={refreshDocuments}
          isApproved={a?.documentChecks?.some(
            (d: any) =>
              (d.documentCode === 'NPWPUSAHA' || d.documentCode === 'NPWP') &&
              d.approvalStatus === 'APPROVED',
          )}
        />
        {archiveModalOpen && (
          <FapArchiveModal
            application={a}
            archives={archivesList}
            loading={loadingArchives}
            selectedIndex={selectedArchiveIdx}
            onSelectIndex={setSelectedArchiveIdx}
            onClose={() => setArchiveModalOpen(false)}
            notify={notify}
          />
        )}
      </>
    </WorkspaceContext.Provider>
  );
}
