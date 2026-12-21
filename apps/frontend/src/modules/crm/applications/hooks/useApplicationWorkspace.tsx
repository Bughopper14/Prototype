/** All state, derived values and handlers of ApplicationWorkspace; shared with its sections through WorkspaceContext. */
import {type SystemActivity} from '@/modules/crm/activity/lib/types';
import {useApplicationActivity} from '@/modules/crm/applications/hooks/useApplicationActivity';
import {useDeedApproval} from '@/modules/crm/applications/hooks/useDeedApproval';
import {useFapArchive} from '@/modules/crm/applications/hooks/useFapArchive';
import {useFapPreviewSync} from '@/modules/crm/applications/hooks/useFapPreviewSync';
import {useLiveFapData} from '@/modules/crm/applications/hooks/useLiveFapData';
import {useNewApplication} from '@/modules/crm/applications/hooks/useNewApplication';
import {useNibOcr} from '@/modules/crm/applications/hooks/useNibOcr';
import {useNpwpOcr} from '@/modules/crm/applications/hooks/useNpwpOcr';
import {usePrintFap} from '@/modules/crm/applications/hooks/usePrintFap';
import {useSaveApplication} from '@/modules/crm/applications/hooks/useSaveApplication';
import {useStageMissingChecks} from '@/modules/crm/applications/hooks/useStageMissingChecks';
import {useStageSync} from '@/modules/crm/applications/hooks/useStageSync';
import {useWorkspaceAccess} from '@/modules/crm/applications/hooks/useWorkspaceAccess';
import {initDraftBase} from '@/modules/crm/applications/lib/financing-proposal';
import {
  applyMasterCustomerToDraft,
  clearMasterCustomerFromDraft,
  emptyCustomerRecord,
  sanitizeCustomerForDraft,
} from '@/modules/crm/applications/lib/master-customer-fill';
import {draftFromApplication} from '@/modules/crm/applications/lib/workspace/draft-from-application';
import {calculateInstallment} from '@/modules/crm/applications/lib/workspace/loan-calc';
import {isPreAnalysisApplication, screenOf, stageForTab} from '@/modules/crm/applications/lib/workspace/stage';
import {selectMandatoryWorkflow, useMasterData} from '@/shared/master-data';
import {blank, customerFields, proposalFields} from '@liugong/shared';
import {useEffect, useRef, useState} from 'react';

export type ApplicationWorkspaceProps = {
  value: any;
  user: any;
  customers?: any[];
  initialTab?: number;
  initialStageCode?: string;
  onBack: () => void;
  onChange: (a: any) => void;
  onCustomerCreated?: (c: any) => void;
  notify: (s: string, tone?: 'info' | 'error') => void;
};

/** Customer fields of the FAP form (section 02). */
const FAP_CUSTOMER_KEYS = [
  'companyName',
  'companyType',
  'nib',
  'nibDate',
  'npwp',
  'establishmentActNo',
  'establishmentDate',
];

export function useApplicationWorkspace({
  value: a,
  user,
  customers = [],
  initialTab = 0,
  initialStageCode,
  onBack,
  onChange,
  onCustomerCreated,
  notify,
}: ApplicationWorkspaceProps) {
  // The mandatory rules of the workflow this application runs in (not necessarily the active one).
  const workflowId: string | undefined = a?.workflow?.id;
  useEffect(() => {
    selectMandatoryWorkflow(workflowId);
    return () => selectMandatoryWorkflow(undefined);
  }, [workflowId]);
  const master = useMasterData();
  const preAnalysisSaveRef = useRef<(() => Promise<void>) | null>(null);
  const [preAnalysisSaving, setPreAnalysisSaving] = useState(false);

  // Customer being worked on
  const [customerCategory, setCustomerCategory] = useState<string>(
    () => a.customerCategory || a.customerStatus || (a.isNew ? 'NEW' : a.customerId ? 'EXISTING' : 'NEW'),
  );
  const [customerId, setCustomerId] = useState<string>(() =>
    a.isNew ? a.customerId || '' : a.customerId || a.business_partner_id || a.customer_id || a.customer?.id || '',
  );
  const [customerDraft, setCustomerDraft] = useState<any>(() =>
    a.customer ? sanitizeCustomerForDraft(structuredClone(a.customer)) : emptyCustomerRecord(),
  );
  const selectedCustomer = customerId ? customers.find((c: any) => c.id === customerId) : null;
  const fapCustomerFields = customerFields.filter(f => FAP_CUSTOMER_KEYS.includes(f.key));

  // Stage, tab and the draft being edited
  const isPreAnalysis = isPreAnalysisApplication(a);
  const resolvedInitialTab = initialTab === 0 && isPreAnalysis ? 8 : (initialTab ?? 0);
  const initialStageState = stageForTab(a, initialTab !== undefined ? resolvedInitialTab : undefined, initialStageCode);
  const [activeStage, setActiveStage] = useState<string>(() => initialStageState.screen);
  const [activeStageCode, setActiveStageCode] = useState<string>(() => initialStageState.code);
  const [approvalDeedId, setApprovalDeedId] = useState<string | null>(null);
  // "Edit" asked from the review dialog (or "+ Add" button in header): the Legal editor handles it
  const [editRequest, setEditRequest] = useState<{id: string; what: 'deed' | 'stakeholders' | 'add'} | null>(null);
  // The review dialog stays mounted (comments typed, scroll) but hidden while the editor is on screen
  const [reviewHidden, setReviewHidden] = useState(false);
  const [tab, setTab] = useState(resolvedInitialTab),
    [draft, setDraft] = useState<any>(() => initDraftBase(a)),
    [busy, setBusy] = useState(false),
    [saveStatus, setSaveStatus] = useState<'idle' | 'saved'>('idle'),
    [error, setError] = useState(''),
    [decision, setDecision] = useState<{stepId: string; step: string; kind: 'APPROVED' | 'REJECTED'} | null>(null),
    [submitStageCode, setSubmitStageCode] = useState<string | null>(null),
    [comments, setComments] = useState(''),
    [saveConfirm, setSaveConfirm] = useState(false),
    [sideBySide, setSideBySide] = useState(true);

  useStageSync({a, setTab, setActiveStage, setActiveStageCode, initialTab, initialStageCode});

  // Clear tab-scoped save/validation errors when switching tabs (e.g. FAP -> Pre-Analysis)
  useEffect(() => {
    setError('');
  }, [tab]);

  const selectWorkflowStage = (stageCode: string) => {
    setActiveStageCode(stageCode);
    const wf = (a?.workflow?.stages || []).find((s: any) => s.code === stageCode);
    if (wf) setActiveStage(screenOf(wf));
  };

  function changeCategory(value: string) {
    setCustomerCategory(value);
    setError('');
    if (value === 'NEW' && draft.isNew) {
      setCustomerId('');
      setCustomerDraft(emptyCustomerRecord());
      setDraft((prev: any) => clearMasterCustomerFromDraft(prev, 'NEW'));
    } else {
      setDraft((prev: any) => ({...prev, customerStatus: value, customerCategory: value}));
    }
  }

  function selectExistingCustomer(customer: any | null) {
    setError('');
    if (!customer) {
      setCustomerId('');
      setCustomerDraft(emptyCustomerRecord());
      setDraft((prev: any) => clearMasterCustomerFromDraft(prev, customerCategory));
      return;
    }
    setCustomerCategory('EXISTING');
    setCustomerId(customer.id);
    setCustomerDraft(sanitizeCustomerForDraft(customer));
    setDraft((prev: any) => applyMasterCustomerToDraft(customer, prev));
  }

  // once the application exists its customer is fixed: Customer Category and Company Name are locked (Company Name: user, 21/12)
  const customerLocked = !draft.isNew && Boolean(a.customerId || a.customer_id);

  const {nibOcrOpen, setNibOcrOpen, handleApplyNibOcr} = useNibOcr({
    master,
    customerLocked,
    customerCategory,
    setCustomerCategory,
    setCustomerDraft,
    setDraft,
  });

  const {npwpOcrOpen, setNpwpOcrOpen, handleApplyNpwpOcr} = useNpwpOcr({
    customerLocked,
    customerCategory,
    setCustomerCategory,
    setCustomerDraft,
    setDraft,
  });

  // Live document sync
  const [openSections, setOpenSections] = useState<Record<string, boolean>>({
    'fap-preview-sec-header': true,
    'fap-preview-sec-company': true,
    'fap-preview-sec-business': true,
    'fap-preview-sec-pic': true,
    'fap-preview-sec-purpose-assets': true,
    'fap-preview-sec-projects': true,
    'fap-preview-sec-banks': true,
    'fap-preview-sec-proposal': true,
    'fap-preview-sec-financial': true,
  });
  const [activeSyncSection, setActiveSyncSection] = useState<string>('fap-preview-sec-header');
  const [activeSyncField, setActiveSyncField] = useState<string | null>(null);
  const [activeFieldKey, setActiveFieldKey] = useState<string | null>(null);
  const {
    syncTick,
    setSyncTick,
    handleTriggerFieldSync,
    handleTriggerSync,
    toggleSection,
    scrollToFormElement,
    handlePreviewCellClick,
    formColumnHandlers,
    targetProjectRow,
    setTargetProjectRow,
    targetBankRow,
    setTargetBankRow,
    financialActiveIndex,
    setFinancialActiveIndex,
  } = useFapPreviewSync({
    customerCategory,
    customerDraft,
    draft,
    setDraft,
    tab,
    setTab,
    sideBySide,
    setSideBySide,
    setOpenSections,
    setActiveSyncSection,
    setActiveSyncField,
    setActiveFieldKey,
  });

  const handlePreviewSectionClick = (secId: string) => {
    handleTriggerSync(secId);
    setOpenSections(prev => ({...prev, [secId]: true}));
    const formTarget = document.getElementById('acc-' + secId);
    if (formTarget) {
      formTarget.scrollIntoView({behavior: 'smooth', block: 'center'});
    }
  };

  const archive = useFapArchive({a, notify});

  const {
    liveCompanyName,
    liveCompanyType,
    liveNib,
    liveNpwp,
    liveEstablishmentActNo,
    liveEstablishmentDate,
    liveNibDate,
    liveDetailFapData,
  } = useLiveFapData({master, customerCategory, customerDraft, selectedCustomer, draft, a});

  // A change of the checklist only (a scan filed after Apply) must not rebuild the form from the saved data: what was typed or just applied stays.
  const latestApp = useRef(a);
  latestApp.current = a;
  const checklistOnly = useRef<any>(null);
  const refreshDocuments = (updated: any) => {
    const next = {...latestApp.current, documentChecks: updated.documentChecks};
    checklistOnly.current = next;
    onChange(next);
  };
  const refreshLegal = (updated: any) => {
    if (!updated) return;
    const next = {
      ...latestApp.current,
      legal: updated.legal ?? latestApp.current.legal,
      stakeholders: updated.stakeholders ?? latestApp.current.stakeholders,
      approval: updated.approval ?? latestApp.current.approval,
      documentChecks: updated.documentChecks ?? latestApp.current.documentChecks,
      stageProgress: updated.stageProgress ?? latestApp.current.stageProgress,
      activities: updated.activities ?? latestApp.current.activities,
      fapStageApproved: updated.fapStageApproved ?? latestApp.current.fapStageApproved,
      customer: updated.customer ?? latestApp.current.customer,
      latestDeedNo: updated.latestDeedNo !== undefined ? updated.latestDeedNo : latestApp.current.latestDeedNo,
      latestDeedDate: updated.latestDeedDate !== undefined ? updated.latestDeedDate : latestApp.current.latestDeedDate,
      experienceYears: updated.experienceYears !== undefined ? updated.experienceYears : latestApp.current.experienceYears,
      experienceMonths: updated.experienceMonths !== undefined ? updated.experienceMonths : latestApp.current.experienceMonths,
    };
    if (updated.customer !== undefined) {
      setCustomerDraft((prev: any) => ({
        ...(prev || {}),
        establishmentActNo: updated.customer?.establishmentActNo || '',
        establishmentDate: updated.customer?.establishmentDate || '',
      }));
    }
    setDraft((prev: any) => ({
      ...prev,
      latestDeedNo: updated.latestDeedNo ?? '',
      latestDeedDate: updated.latestDeedDate ?? '',
      customer: {
        ...(prev?.customer || {}),
        establishmentActNo: updated.customer?.establishmentActNo || '',
        establishmentDate: updated.customer?.establishmentDate || '',
      },
    }));
    checklistOnly.current = next;
    onChange(next);
  };

  useEffect(() => {
    if (checklistOnly.current === a) return;
    setDraft(draftFromApplication(a));
    if (a.customer) {
      setCustomerDraft(sanitizeCustomerForDraft(structuredClone(a.customer)));
    } else {
      setCustomerDraft(emptyCustomerRecord());
    }
    const nextCustId = a.isNew
      ? a.customerId || ''
      : a.customerId || a.business_partner_id || a.customer_id || a.customer?.id || '';
    setCustomerId(nextCustId);
    setCustomerCategory(
      a.customerCategory || a.customerStatus || (a.isNew ? 'NEW' : a.customerId ? 'EXISTING' : 'NEW'),
    );
  }, [a]);

  const access = useWorkspaceAccess({a, user, draft, activeStage, tab, setTab});
  const {missingByStage, progressByStage, checkingMissing, checkErrorByStage, retryStageChecks} = useStageMissingChecks(
    a,
    draft?.isNew,
    tab === 11,
  );

  const [localActivities, setLocalActivities] = useState<SystemActivity[]>([]);
  const {
    applicationActivities,
    handleOpenSectionFromActivity,
  } = useApplicationActivity({
    activeStage,
    setActiveStage,
    setTab,
    setError,
    isPreAnalysisReached: access.isPreAnalysisReached,
    localActivities,
    setLocalActivities,
    a,
  });

  const {save} = useSaveApplication({
    customerCategory,
    customerDraft,
    setCustomerDraft,
    tab,
    draft,
    setDraft,
    setBusy,
    setError,
    liveCompanyName,
    liveCompanyType,
    liveNib,
    liveNpwp,
    liveEstablishmentActNo,
    liveEstablishmentDate,
    liveNibDate,
    a,
    user,
    onChange,
    onSaved: () => setSaveStatus('saved'),
    notify,
  });

  useEffect(() => {
    if (saveStatus !== 'saved') return;
    const t = window.setTimeout(() => setSaveStatus('idle'), 1000);
    return () => window.clearTimeout(t);
  }, [saveStatus]);

  const {handlePrintFap} = usePrintFap({a, draft, tab, setError, setBusy, save});

  const newApplication = useNewApplication({
    customers,
    customerId,
    setCustomerId,
    customerCategory,
    customerDraft,
    selectedCustomer,
    draft,
    setDraft,
    activeStage,
    liveCompanyName,
    canEdit: access.canEdit,
    canFinance: access.canFinance,
    setBusy,
    setError,
    setTab,
    onChange,
    onCustomerCreated,
  });

  const p = draft.proposal || {...blank(proposalFields), units: []};
  const {principal, r, monthly} = calculateInstallment(p, master);

  const {openDeedApproval} = useDeedApproval({
    setApprovalDeedId,
    tab,
    draft,
    setDraft,
    setBusy,
    setError,
    canLegal: access.canLegal,
    a,
    onChange,
  });

  return {
    a,
    user,
    customers,
    initialTab,
    onBack,
    onChange,
    refreshDocuments,
    refreshLegal,
    onCustomerCreated,
    notify,
    master,
    preAnalysisSaveRef,
    preAnalysisSaving,
    setPreAnalysisSaving,
    customerCategory,
    setCustomerCategory,
    customerId,
    setCustomerId,
    sanitizeCustomer: sanitizeCustomerForDraft,
    customerDraft,
    setCustomerDraft,
    nibOcrOpen,
    setNibOcrOpen,
    handleApplyNibOcr,
    npwpOcrOpen,
    setNpwpOcrOpen,
    handleApplyNpwpOcr,
    selectedCustomer,
    selectExistingCustomer,
    fapCustomerKeys: FAP_CUSTOMER_KEYS,
    fapCustomerFields,
    customerLocked,
    changeCategory,
    saveNewApplication: newApplication.saveNewApplication,
    preAnalysisDraft: newApplication.preAnalysisDraft,
    setPreAnalysisDraft: newApplication.setPreAnalysisDraft,
    assignedPreAnalysisNo: newApplication.assignedPreAnalysisNo,
    isPreAnalysis,
    resolvedInitialTab,
    activeStage,
    setActiveStage,
    activeStageCode,
    setActiveStageCode,
    selectWorkflowStage,
    approvalDeedId,
    setApprovalDeedId,
    editRequest,
    setEditRequest,
    reviewHidden,
    setReviewHidden,
    tab,
    setTab,
    draft,
    setDraft,
    busy,
    setBusy,
    saveStatus,
    error,
    setError,
    decision,
    setDecision,
    submitStageCode,
    setSubmitStageCode,
    comments,
    setComments,
    saveConfirm,
    setSaveConfirm,
    sideBySide,
    setSideBySide,
    openSections,
    setOpenSections,
    activeSyncSection,
    setActiveSyncSection,
    activeSyncField,
    setActiveSyncField,
    activeFieldKey,
    setActiveFieldKey,
    syncTick,
    setSyncTick,
    handleTriggerFieldSync,
    handleTriggerSync,
    toggleSection,
    handlePreviewSectionClick,
    scrollToFormElement,
    handlePreviewCellClick,
    formColumnHandlers,
    targetProjectRow,
    setTargetProjectRow,
    targetBankRow,
    setTargetBankRow,
    financialActiveIndex,
    setFinancialActiveIndex,
    handlePrintFap,
    ...archive,
    liveCompanyName,
    liveCompanyType,
    liveNib,
    liveNpwp,
    liveEstablishmentActNo,
    liveEstablishmentDate,
    liveNibDate,
    liveDetailFapData,
    ...access,
    missingByStage,
    progressByStage,
    checkingMissing,
    checkErrorByStage,
    retryStageChecks,
    localActivities,
    setLocalActivities,
    applicationActivities,
    handleOpenSectionFromActivity,
    save,
    p,
    principal,
    r,
    monthly,
    openDeedApproval,
  };
}
