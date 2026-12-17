import {AccessGate} from '@/modules/crm/shell/components/AccessGate';
import {useCrm} from '@/modules/crm/shell/components/CrmProvider';
import {api} from '@/shared/lib/api';
import {
  checkUploadFile,
  currentMaxUploadBytes,
  currentUploadTypes,
  masterDisplayValue,
  useAttachedDocumentRules,
  useMasterData,
  useMaxUploadBytes,
} from '@/shared/master-data';
import {uploadFieldOf} from '@/modules/crm/documents/hooks/useDocumentFileActions';
import {ErrorPage} from '@/shared/ui/ErrorPage';
import {UploadError} from '@/shared/ui/UploadError';
import {
  comparisonProfileOfDocument,
  comparisonProfileOfSection,
  documentAcceptAttr,
  formatDocumentFileTypes,
  formatMegabytes,
} from '@liugong/shared';
import {
  AlertCircle,
  CheckCircle2,
  ChevronRight,
  Circle,
  Clock,
  ExternalLink,
  FileText,
  Paperclip,
  Search,
  Send,
  Upload,
  X,
} from 'lucide-react';
import {useCallback, useEffect, useMemo, useRef, useState} from 'react';
import {useSearchParams} from 'react-router';
import type {InboxTabKind} from '@/shared/lib/routes';
import {buildInspectRow} from '@/modules/crm/applications/components/workspace/ApprovalSummary';
import {DocumentInspectModal} from '@/modules/crm/documents/components/checklist/LazyDocumentInspectModal';
import type {ChecklistRow} from '@/modules/crm/documents/lib/checklist/types';
import './InboxPage.css';
import {formatBytes} from '@/shared/lib/format';
import {ApprovalsPanel} from './components/ApprovalsPanel';
import {SubmitPanel} from './components/SubmitPanel';
import {formatRelativeTime, stripHtml} from './lib/inbox-format';

type InboxTab = InboxTabKind;
type DocQuickFilter = 'ALL' | 'TO_FIX' | 'MISSING' | 'READY';

const FORM_REDIRECT_META = {
  LEGAL: {tab: 5, label: 'Open Legal Deeds'},
  COMPARISON: {tab: 6, label: 'Open Document Comparison'},
  FAP_FORM: {tab: 0, label: 'Open FAP Form'},
} as const;

export default function InboxPage() {
  const {reload, openApplication, refreshInboxCount, rows: allAppRows} = useCrm();
  const [searchParams] = useSearchParams();
  const [tab, setTab] = useState<InboxTab>('documents');
  const [data, setData] = useState<{
    documentChecklist: any[];
    submitApps: any[];
    approvalApps: any[];
    counts: {documentChecklist: number; submit: number; approvals: number; total: number};
  }>({
    documentChecklist: [],
    submitApps: [],
    approvalApps: [],
    counts: {documentChecklist: 0, submit: 0, approvals: 0, total: 0},
  });
  const [loading, setLoading] = useState(true);
  /** The first load failed, so there is nothing to show yet; a later failure is a banner over the lists. */
  const [loadError, setLoadError] = useState<unknown>(null);
  const loadedRef = useRef(false);
  const [search, setSearch] = useState('');
  const [stageFilter, setStageFilter] = useState('ALL');
  const [branchFilter, setBranchFilter] = useState('ALL');
  const [sortOrder, setSortOrder] = useState<'oldest' | 'newest'>('newest');
  const [docQuickFilter, setDocQuickFilter] = useState<DocQuickFilter>('ALL');
  const [selectedAppId, setSelectedAppId] = useState<string | null>(null);
  const [uploadingId, setUploadingId] = useState<string | null>(null);
  /** Why the last file chosen for a document was not uploaded, by checklist id: shown in red under its drop zone. */
  const [uploadErrors, setUploadErrors] = useState<Record<string, string>>({});
  const [dragOverId, setDragOverId] = useState<string | null>(null);
  const [busyKey, setBusyKey] = useState<string | null>(null);
  const [viewer, setViewer] = useState<{row: ChecklistRow; application: any; fileId: string} | null>(null);
  const [banner, setBanner] = useState<{type: 'success' | 'error'; message: string} | null>(null);
  const [stageChecks, setStageChecks] = useState<
    Record<string, {canSubmit: boolean; missing: (string | {target?: string; label?: string; detail?: string})[]; loading: boolean; error?: string}>
  >({});
  const [remarksByKey, setRemarksByKey] = useState<Record<string, string>>({});
  const fileInputRef = useRef<HTMLInputElement>(null);
  const pendingChecklistRef = useRef<{appId: string; checklistId: string; documentCode: string} | null>(null);
  const appliedLinkRef = useRef<string | null>(null);
  /** The application a notification link points to, until the list of its tab shows it (the "first application" rule below must not override it). */
  const linkTargetRef = useRef<string | null>(null);
  const scrolledHighlightRef = useRef<string | null>(null);
  const master = useMasterData();
  // loads the document FILE rules once so each drop zone shows and checks its own document type's allowed file types
  const maxUploadBytes = useMaxUploadBytes();
  useAttachedDocumentRules();
  const uploadHintFor = (docCode?: string) => {
    const types = currentUploadTypes(uploadFieldOf(docCode));
    return types.length ? `${formatDocumentFileTypes(types)}, max ${formatMegabytes(maxUploadBytes || currentMaxUploadBytes())}` : 'No file-type rule configured';
  };

  const deepLink = useMemo(() => {
    const rawTab = searchParams.get('tab');
    const validTab: InboxTab | undefined =
      rawTab === 'documents' || rawTab === 'submit' || rawTab === 'approvals' ? rawTab : undefined;
    const rawAppTab = searchParams.get('appTab');
    return {
      key: searchParams.toString(),
      tab: validTab,
      appId: searchParams.get('appId') || null,
      doc: searchParams.get('doc') || null,
      checklistId: searchParams.get('checklistId') || null,
      stage: searchParams.get('stage') || null,
      stepId: searchParams.get('stepId') || null,
      hint: searchParams.get('hint') || null,
      appTab: rawAppTab !== null && rawAppTab !== '' && !Number.isNaN(Number(rawAppTab)) ? Number(rawAppTab) : undefined,
    };
  }, [searchParams]);

  // False once the page is closed, so a slow answer does not set state on an unmounted page
  const aliveRef = useRef(true);
  useEffect(() => {
    aliveRef.current = true;
    return () => {
      aliveRef.current = false;
    };
  }, []);

  const loadInbox = useCallback(async () => {
    try {
      const res = await api('/inbox');
      if (res && aliveRef.current) {
        loadedRef.current = true;
        setData(res);
      }
    } catch (e: any) {
      if (aliveRef.current) {
        if (loadedRef.current) setBanner({type: 'error', message: e?.message || 'Failed to load inbox'});
        else setLoadError(e);
      }
    } finally {
      if (aliveRef.current) setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadInbox();
  }, [loadInbox]);

  // Apply deep-link target from notification click once inbox data is loaded
  useEffect(() => {
    if (loading || !deepLink.appId) return;
    if (appliedLinkRef.current === deepLink.key) return;
    appliedLinkRef.current = deepLink.key;
    linkTargetRef.current = deepLink.appId;
    scrolledHighlightRef.current = null;

    setSearch('');
    setStageFilter('ALL');
    setBranchFilter('ALL');
    setDocQuickFilter('ALL');

    const inDocs = data.documentChecklist.some(a => a.id === deepLink.appId);
    const inSubmit = data.submitApps.some(a => a.id === deepLink.appId);
    const inApprovals = data.approvalApps.some(a => a.id === deepLink.appId);

    let nextTab: InboxTab = deepLink.tab ?? 'documents';
    if (nextTab === 'documents' && !inDocs) {
      if (inApprovals) nextTab = 'approvals';
      else if (inSubmit) nextTab = 'submit';
    } else if (nextTab === 'submit' && !inSubmit && inDocs && (deepLink.doc || deepLink.checklistId)) {
      nextTab = 'documents';
    }

    setTab(nextTab);
    setSelectedAppId(deepLink.appId);
  }, [loading, deepLink, data.documentChecklist, data.submitApps, data.approvalApps]);

  const currentList = useMemo(() => {
    const raw =
      tab === 'documents'
        ? data.documentChecklist
        : tab === 'submit'
          ? data.submitApps
          : data.approvalApps;

    const q = search.trim().toLowerCase();
    const filtered = raw.filter(app => {
      if (q) {
        const bName = app.branchCode ? masterDisplayValue(master, 'branchCode', app.branchCode) : '';
        const hay = `${app.companyName || ''} ${app.applicationNumber || ''} ${app.branchCode || ''} ${bName}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      if (branchFilter !== 'ALL' && app.branchCode !== branchFilter) return false;
      if (stageFilter !== 'ALL') {
        if (tab === 'documents' && app.stageName !== stageFilter) return false;
        if (tab === 'submit' && !(app.stages || []).some((s: any) => s.name === stageFilter)) return false;
        if (tab === 'approvals' && !(app.steps || []).some((s: any) => s.stageCode === stageFilter || s.name.includes(stageFilter))) return false;
      }
      if (tab === 'documents') {
        if (docQuickFilter === 'TO_FIX' && app.toFixCount === 0) return false;
        if (docQuickFilter === 'MISSING' && app.missingCount === 0) return false;
        if (docQuickFilter === 'READY' && app.readyCount === 0) return false;
      }
      return true;
    });

    return [...filtered].sort((a, b) => {
      const ta = new Date(a.updatedAt || a.createdAt || 0).getTime();
      const tb = new Date(b.updatedAt || b.createdAt || 0).getTime();
      return sortOrder === 'oldest' ? ta - tb : tb - ta;
    });
  }, [tab, data, search, branchFilter, stageFilter, sortOrder, docQuickFilter, master]);

  useEffect(() => {
    if (!currentList.length) {
      setSelectedAppId(null);
      return;
    }
    const target = linkTargetRef.current;
    if (target) {
      if (currentList.some(a => a.id === target)) {
        linkTargetRef.current = null;
        if (selectedAppId !== target) setSelectedAppId(target);
        return;
      }
      // the link's tab is not shown yet: wait for it (only when the target is in some list at all)
      if ([data.documentChecklist, data.submitApps, data.approvalApps].some(l => l.some(a => a.id === target))) return;
      linkTargetRef.current = null;
    }
    if (!selectedAppId || !currentList.some(a => a.id === selectedAppId)) {
      setSelectedAppId(currentList[0].id);
    }
  }, [currentList, selectedAppId, data.documentChecklist, data.submitApps, data.approvalApps]);

  const selectedApp = useMemo(
    () => currentList.find(a => a.id === selectedAppId) || currentList[0] || null,
    [currentList, selectedAppId],
  );

  const deepLinkMissing = useMemo(() => {
    if (loading || !deepLink.appId) return null;
    if (currentList.some(a => a.id === deepLink.appId)) return null;
    const appRow = allAppRows.find(r => r.id === deepLink.appId);
    const label = appRow?.companyName || appRow?.applicationNumber || 'This application';
    const otherTab: InboxTab | null =
      tab !== 'documents' && data.documentChecklist.some(a => a.id === deepLink.appId)
        ? 'documents'
        : tab !== 'submit' && data.submitApps.some(a => a.id === deepLink.appId)
          ? 'submit'
          : tab !== 'approvals' && data.approvalApps.some(a => a.id === deepLink.appId)
            ? 'approvals'
            : null;
    return {
      appId: deepLink.appId,
      label,
      otherTab,
      isLegal: deepLink.appTab === 5 || deepLink.doc?.toUpperCase() === 'DEED',
    };
  }, [loading, deepLink, currentList, allAppRows, tab, data.documentChecklist, data.submitApps, data.approvalApps]);

  const isTargetApp = Boolean(selectedApp && deepLink.appId && selectedApp.id === deepLink.appId);

  const matchesDeed = useCallback(
    (deed: any) => {
      if (!isTargetApp) return false;
      if (deepLink.doc?.toUpperCase() === 'DEED') return true;
      if (deepLink.hint) return String(deed.title || '').toLowerCase().includes(deepLink.hint.toLowerCase());
      return false;
    },
    [isTargetApp, deepLink],
  );

  const matchesDoc = useCallback(
    (doc: any) => {
      if (!isTargetApp) return false;
      if (deepLink.checklistId && doc.id === deepLink.checklistId) return true;
      if (deepLink.doc && String(doc.documentCode || '').toUpperCase() === deepLink.doc.toUpperCase()) return true;
      if (deepLink.hint) {
        const h = deepLink.hint.toLowerCase();
        if (
          String(doc.documentName || '').toLowerCase().includes(h) ||
          String(doc.documentCode || '').toLowerCase().includes(h)
        ) {
          return true;
        }
      }
      if (!deepLink.doc && !deepLink.checklistId && deepLink.stage) {
        return String(doc.stageCode || '').toUpperCase() === deepLink.stage.toUpperCase();
      }
      return false;
    },
    [isTargetApp, deepLink],
  );

  const matchesStage = useCallback(
    (st: any) => {
      if (!isTargetApp) return false;
      if (deepLink.stage && st.code === deepLink.stage) return true;
      if (deepLink.hint) {
        const h = deepLink.hint.toLowerCase();
        return String(st.name || '').toLowerCase().includes(h) || String(st.code || '').toLowerCase().includes(h);
      }
      return false;
    },
    [isTargetApp, deepLink],
  );

  const matchesStep = useCallback(
    (step: any) => {
      if (!isTargetApp) return false;
      if (deepLink.stepId && step.stepId === deepLink.stepId) return true;
      if (deepLink.checklistId && step.checklistId === deepLink.checklistId) return true;
      if (deepLink.doc) {
        const code = deepLink.doc.toUpperCase();
        if (String(step.documentCode || '').toUpperCase() === code) return true;
        if (code === 'DEED' && step.sectionCode === 'LEGAL-DEEDS-AMENDMENTS') return true;
        if (comparisonProfileOfSection(step.sectionCode)?.document === code) return true;
      }
      if (deepLink.stage && step.stageCode === deepLink.stage) return true;
      if (deepLink.hint) return String(step.name || '').toLowerCase().includes(deepLink.hint.toLowerCase());
      return false;
    },
    [isTargetApp, deepLink],
  );

  useEffect(() => {
    if (loading || !deepLink.appId || !selectedApp || selectedApp.id !== deepLink.appId) return;
    const renderKey = `${deepLink.key}:${tab}:${selectedApp.id}`;
    if (scrolledHighlightRef.current === renderKey) return;
    const raf = window.requestAnimationFrame(() => {
      const targetEl = document.querySelector('[data-inbox-highlight="true"]');
      if (targetEl) targetEl.scrollIntoView({behavior: 'smooth', block: 'center'});
      const selectedCard = document.querySelector('.inbox-app-card.is-selected');
      if (selectedCard) selectedCard.scrollIntoView({behavior: 'smooth', block: 'nearest'});
      if (targetEl || selectedCard) scrolledHighlightRef.current = renderKey;
    });
    return () => window.cancelAnimationFrame(raf);
  }, [loading, deepLink.appId, deepLink.key, tab, selectedApp]);

  const formRedirectMeta = (doc: any) => {
    const code = String(doc.documentCode || '').toUpperCase();
    if (doc.mappedSection === 'LEGAL-DEEDS-AMENDMENTS' || code === 'DEED') return FORM_REDIRECT_META.LEGAL;
    if (comparisonProfileOfSection(doc.mappedSection) || comparisonProfileOfDocument(code)) return FORM_REDIRECT_META.COMPARISON;
    return FORM_REDIRECT_META.FAP_FORM;
  };

  const renderFormRedirectButton = (appId: string, doc: any) => {
    const target = formRedirectMeta(doc);
    return (
      <button
        type="button"
        className="inbox-btn inbox-btn--primary"
        onClick={() => openApplication(appId, target.tab, doc.stageCode || deepLink.stage || undefined)}
      >
        <ExternalLink size={13} />
        <span>{target.label}</span>
      </button>
    );
  };

  const renderStepRedirectButton = (appId: string, step: any) => {
    const target =
      step.sectionCode === 'LEGAL-DEEDS-AMENDMENTS'
        ? FORM_REDIRECT_META.LEGAL
        : comparisonProfileOfSection(step.sectionCode)
          ? FORM_REDIRECT_META.COMPARISON
          : step.scopeType === 'DOCUMENT'
            ? {tab: 9, label: 'Open Checklist'}
            : null;
    if (!target) return null;
    return (
      <button type="button" className="inbox-btn" onClick={() => openApplication(appId, target.tab, step.stageCode || deepLink.stage || undefined)}>
        <ExternalLink size={13} />
        <span>{target.label}</span>
      </button>
    );
  };

  const checkSingleStage = useCallback((appId: string, stageCode: string, isAlive: () => boolean = () => true) => {
    const key = `${appId}:${stageCode}`;
    setStageChecks(prev => ({...prev, [key]: {canSubmit: false, missing: [], loading: true}}));
    api(`/applications/${appId}/stages/${encodeURIComponent(stageCode)}/check`)
      .then(res => {
        if (!isAlive()) return;
        const missingList = Array.isArray(res?.missing) ? res.missing : [];
        setStageChecks(prev => ({
          ...prev,
          [key]: {
            canSubmit: res?.canSubmit !== undefined ? !!res.canSubmit : missingList.length === 0,
            missing: missingList,
            loading: false,
          },
        }));
      })
      .catch((err: any) => {
        if (!isAlive()) return;
        setStageChecks(prev => ({
          ...prev,
          [key]: {
            canSubmit: false,
            missing: [],
            loading: false,
            error: err?.message || 'Could not check stage readiness.',
          },
        }));
      });
  }, []);

  // Load stage readiness checks when viewing an app in Submit tab
  useEffect(() => {
    if (tab !== 'submit' || !selectedApp) return;
    let live = true;
    for (const st of selectedApp.stages || []) {
      checkSingleStage(selectedApp.id, st.code, () => live);
    }
    return () => {
      live = false;
    };
  }, [tab, selectedApp, checkSingleStage]);

  const branchOptions = useMemo(() => {
    const set = new Set<string>();
    for (const list of [data.documentChecklist, data.submitApps, data.approvalApps]) {
      for (const a of list) if (a.branchCode) set.add(a.branchCode);
    }
    return Array.from(set).sort();
  }, [data]);

  const stageOptions = useMemo(() => {
    const set = new Set<string>();
    for (const a of data.documentChecklist) if (a.stageName) set.add(a.stageName);
    for (const a of data.submitApps) for (const s of a.stages || []) if (s.name) set.add(s.name);
    return Array.from(set);
  }, [data]);

  const docSummaryCounts = useMemo(() => {
    const apps = data.documentChecklist;
    return {
      all: apps.length,
      toFix: apps.filter(a => a.toFixCount > 0).length,
      missing: apps.filter(a => a.missingCount > 0).length,
      ready: apps.filter(a => a.readyCount > 0).length,
      totalDocs: apps.reduce((acc, a) => acc + a.toFixCount + a.missingCount, 0),
    };
  }, [data.documentChecklist]);

  async function uploadDocumentFile(
    appId: string,
    checklistId: string,
    documentCode: string,
    file: File,
  ) {
    const showError = (message: string) => setUploadErrors(prev => ({...prev, [checklistId]: message}));
    const refused = checkUploadFile(file, uploadFieldOf(documentCode));
    showError(refused);
    if (refused) return;

    setUploadingId(checklistId);
    setBanner(null);
    try {
      const form = new FormData();
      form.append('file', file);
      form.append('checklistId', checklistId);
      form.append('documentCode', documentCode);
      await api(`/applications/${appId}/documents/upload`, 'POST', form);
      await Promise.all([loadInbox(), reload(), refreshInboxCount()]);
      setBanner({type: 'success', message: `Uploaded "${file.name}" successfully.`});
    } catch (err: any) {
      showError(err?.message || 'Failed to upload the document.');
    } finally {
      setUploadingId(null);
    }
  }

  function triggerFilePicker(appId: string, checklistId: string, documentCode: string) {
    pendingChecklistRef.current = {appId, checklistId, documentCode};
    if (fileInputRef.current) {
      fileInputRef.current.accept = documentAcceptAttr(currentUploadTypes(uploadFieldOf(documentCode)));
      fileInputRef.current.value = '';
      fileInputRef.current.click();
    }
  }

  // the same document view as the checklist and the approvals, to look at only
  async function handleViewFile(appId: string, fileId: string) {
    setBanner(null);
    try {
      const application = await api(`/applications/${appId}`);
      const doc = (application.documentChecks || []).find((d: any) => [...(d.files || []), ...(d.historicalFiles || [])].some((f: any) => f.id === fileId));
      const row = doc ? buildInspectRow(doc) : null;
      if (!row) throw new Error('Unable to open document.');
      setViewer({row, application, fileId});
    } catch (err: any) {
      setBanner({type: 'error', message: err?.message || 'Unable to open document.'});
    }
  }

  async function handleSubmitStage(appId: string, stageCode: string) {
    const key = `${appId}:${stageCode}`;
    setBusyKey(key);
    setBanner(null);
    try {
      await api(`/applications/${appId}/stages/${encodeURIComponent(stageCode)}/submit`, 'POST', {
        remarks: remarksByKey[key]?.trim() || undefined,
      });
      await Promise.all([loadInbox(), reload(), refreshInboxCount()]);
      setBanner({type: 'success', message: `Submitted ${stageCode} stage for approval.`});
    } catch (err: any) {
      setBanner({type: 'error', message: err?.message || 'Failed to submit stage.'});
    } finally {
      setBusyKey(null);
    }
  }

  async function handleSubmitDocumentApproval(appId: string, checklistId: string, docName: string) {
    const key = `doc:${checklistId}`;
    setBusyKey(key);
    setBanner(null);
    try {
      await api(`/applications/${appId}/documents/${checklistId}/submit-approval`, 'POST', {});
      await Promise.all([loadInbox(), reload(), refreshInboxCount()]);
      setBanner({type: 'success', message: `Submitted "${docName}" for approval.`});
    } catch (err: any) {
      setBanner({type: 'error', message: err?.message || 'Failed to submit document for approval.'});
    } finally {
      setBusyKey(null);
    }
  }

  async function handleApprovalDecision(appId: string, stepId: string, decision: 'APPROVED' | 'REJECTED') {
    const key = `step:${stepId}`;
    const remarks = remarksByKey[key]?.trim() || '';
    if (decision === 'REJECTED' && !remarks) {
      setBanner({type: 'error', message: 'Please enter remarks before rejecting.'});
      return;
    }
    setBusyKey(key);
    setBanner(null);
    try {
      await api(`/applications/${appId}/approvals/${stepId}/decision`, 'POST', {
        decision,
        remarks: remarks || undefined,
      });
      await Promise.all([loadInbox(), reload(), refreshInboxCount()]);
      setBanner({
        type: 'success',
        message: decision === 'APPROVED' ? 'Approval recorded.' : 'Rejected.',
      });
    } catch (err: any) {
      setBanner({type: 'error', message: err?.message || 'Failed to submit decision.'});
    } finally {
      setBusyKey(null);
    }
  }

  if (loadError)
    return (
      <AccessGate authority={['CRM_APPLICATION_VIEW', 'CRM_APPLICATION_VIEW_ALL']}>
        <ErrorPage error={loadError} />
      </AccessGate>
    );

  return (
    <AccessGate authority={['CRM_APPLICATION_VIEW', 'CRM_APPLICATION_VIEW_ALL']}>
      <div className="inbox-page">
        <input
          ref={fileInputRef}
          id="inbox-upload-file"
          name="inboxUploadFile"
          aria-label="Upload document file"
          type="file"
          style={{display: 'none'}}
          onChange={e => {
            const file = e.target.files?.[0];
            const target = pendingChecklistRef.current;
            if (file && target) {
              uploadDocumentFile(target.appId, target.checklistId, target.documentCode, file);
            }
          }}
        />

        <div className="inbox-header">
          <div>
            <h1 className="inbox-title">Inbox</h1>
            <p className="inbox-subtitle">
              Everything waiting for your action, across all applications. Each application still has its own tabs.
            </p>
          </div>
        </div>

        {banner && (
          <div className={`inbox-banner inbox-banner--${banner.type}`}>
            <span>{banner.message}</span>
            <button
              type="button"
              onClick={() => setBanner(null)}
              style={{background: 'none', border: 'none', color: 'inherit', cursor: 'pointer', padding: 2}}
              aria-label="Dismiss"
            >
              <X size={14} />
            </button>
          </div>
        )}

        {deepLinkMissing && (
          <div className="inbox-banner inbox-banner--info">
            <span>
              <strong>{deepLinkMissing.label}</strong> has no pending item in{' '}
              {tab === 'documents' ? 'Document checklist' : tab === 'submit' ? 'Submit' : 'Approvals'} (it may
              already be completed or assigned to another user).
            </span>
            <div style={{display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap'}}>
              {deepLinkMissing.otherTab && (
                <button
                  type="button"
                  className="inbox-btn"
                  onClick={() => {
                    setTab(deepLinkMissing.otherTab!);
                    setSelectedAppId(deepLinkMissing.appId);
                  }}
                >
                  Open in{' '}
                  {deepLinkMissing.otherTab === 'documents'
                    ? 'Document checklist'
                    : deepLinkMissing.otherTab === 'submit'
                      ? 'Submit'
                      : 'Approvals'}
                </button>
              )}
              <button
                type="button"
                className="inbox-btn inbox-btn--primary"
                onClick={() =>
                  openApplication(deepLinkMissing.appId, deepLinkMissing.isLegal ? 5 : deepLink.appTab, deepLink.stage || undefined)
                }
              >
                <ExternalLink size={13} />
                <span>{deepLinkMissing.isLegal ? 'Open Legal Deeds' : 'Open application'}</span>
              </button>
            </div>
          </div>
        )}

        <div className="inbox-tabs-card">
          <button
            type="button"
            className={`inbox-tab-btn ${tab === 'documents' ? 'is-active' : ''}`}
            onClick={() => setTab('documents')}
          >
            <span>Document checklist</span>
            <span className="inbox-tab-badge">{data.counts.documentChecklist}</span>
          </button>
          <button
            type="button"
            className={`inbox-tab-btn ${tab === 'submit' ? 'is-active' : ''}`}
            onClick={() => setTab('submit')}
          >
            <span>Submit</span>
            <span className="inbox-tab-badge">{data.counts.submit}</span>
          </button>
          <button
            type="button"
            className={`inbox-tab-btn ${tab === 'approvals' ? 'is-active' : ''}`}
            onClick={() => setTab('approvals')}
          >
            <span>Approvals</span>
            <span className="inbox-tab-badge">{data.counts.approvals}</span>
          </button>
        </div>

        <div className="inbox-filters-bar">
          <div className="inbox-search-box">
            <Search size={14} className="inbox-search-icon" />
            <input
              type="text"
              id="inbox-search"
              name="inboxSearch"
              aria-label="Search application or FAP number"
              placeholder="Search application or FAP number"
              value={search}
              onChange={e => setSearch(e.target.value)}
            />
          </div>

          <select
            className="inbox-filter-select"
            id="inbox-stage-filter"
            name="inboxStageFilter"
            aria-label="Filter by stage"
            value={stageFilter}
            onChange={e => setStageFilter(e.target.value)}
          >
            <option value="ALL">Stage: All</option>
            {stageOptions.map(st => (
              <option key={st} value={st}>
                Stage: {st}
              </option>
            ))}
          </select>

          <select
            className="inbox-filter-select"
            id="inbox-branch-filter"
            name="inboxBranchFilter"
            aria-label="Filter by branch"
            value={branchFilter}
            onChange={e => setBranchFilter(e.target.value)}
          >
            <option value="ALL">Branch: All</option>
            {branchOptions.map(br => (
              <option key={br} value={br}>
                Branch: {masterDisplayValue(master, 'branchCode', br)}
              </option>
            ))}
          </select>

          <select
            className="inbox-filter-select"
            id="inbox-sort-order"
            name="inboxSortOrder"
            aria-label="Sort order"
            value={sortOrder}
            onChange={e => setSortOrder(e.target.value as 'oldest' | 'newest')}
          >
            <option value="newest">Sort: Newest first</option>
            <option value="oldest">Sort: Oldest first</option>
          </select>
        </div>

        {loading ? (
          <div className="inbox-right-panel">
            <div className="inbox-empty">Loading inbox...</div>
          </div>
        ) : (
          <div className="inbox-split-layout">
            {/* Left panel: applications list */}
            <div className="inbox-left-panel">
              <div className="inbox-left-summary">
                <strong>{currentList.length} applications</strong>
                {tab === 'documents' && <>, {docSummaryCounts.totalDocs} documents</>}
              </div>

              {tab === 'documents' && (
                <div className="inbox-quick-pills">
                  <button
                    type="button"
                    className={`inbox-quick-pill ${docQuickFilter === 'ALL' ? 'is-active' : ''}`}
                    onClick={() => setDocQuickFilter('ALL')}
                  >
                    All {docSummaryCounts.all}
                  </button>
                  <button
                    type="button"
                    className={`inbox-quick-pill ${docQuickFilter === 'TO_FIX' ? 'is-active' : ''}`}
                    onClick={() => setDocQuickFilter('TO_FIX')}
                  >
                    To fix {docSummaryCounts.toFix}
                  </button>
                  <button
                    type="button"
                    className={`inbox-quick-pill ${docQuickFilter === 'MISSING' ? 'is-active' : ''}`}
                    onClick={() => setDocQuickFilter('MISSING')}
                  >
                    Missing {docSummaryCounts.missing}
                  </button>
                  <button
                    type="button"
                    className={`inbox-quick-pill ${docQuickFilter === 'READY' ? 'is-active' : ''}`}
                    onClick={() => setDocQuickFilter('READY')}
                  >
                    Ready {docSummaryCounts.ready}
                  </button>
                </div>
              )}

              <div className="inbox-app-list">
                {currentList.map(app => {
                  const isSelected = selectedApp?.id === app.id;
                  const pct = app.totalCount ? Math.round((app.uploadedCount / app.totalCount) * 100) : 0;
                  return (
                    <button
                      key={app.id}
                      type="button"
                      className={`inbox-app-card ${isSelected ? 'is-selected' : ''}`}
                      onClick={() => setSelectedAppId(app.id)}
                    >
                      <div className="inbox-app-card-top">
                        <span className="inbox-app-company">{app.companyName}</span>
                        <span className={`inbox-app-time ${app.toFixCount > 0 ? 'is-urgent' : ''}`}>
                          {formatRelativeTime(app.updatedAt)}
                        </span>
                      </div>

                      <div className="inbox-app-meta">
                        {app.applicationNumber}
                        {tab === 'documents' && app.stageName ? `, ${app.stageName}` : ''}
                        {app.branchCode ? `, ${masterDisplayValue(master, 'branchCode', app.branchCode)}` : ''}
                      </div>

                      <div className="inbox-app-card-bottom">
                        <div className="inbox-app-badges">
                          {tab === 'documents' && (
                            <>
                              {app.toFixCount > 0 && (
                                <span className="inbox-mini-badge inbox-mini-badge--fix">{app.toFixCount} to fix</span>
                              )}
                              {app.missingCount > 0 && (
                                <span className="inbox-mini-badge inbox-mini-badge--missing">{app.missingCount} missing</span>
                              )}
                              {app.readyCount > 0 && (
                                <span className="inbox-mini-badge inbox-mini-badge--ready">{app.readyCount} ready</span>
                              )}
                            </>
                          )}
                          {tab === 'submit' && (
                            <span className="inbox-mini-badge inbox-mini-badge--submit">
                              {(app.stages || []).length} stage(s) open
                            </span>
                          )}
                          {tab === 'approvals' && (
                            <span className="inbox-mini-badge inbox-mini-badge--approval">
                              {(app.steps || []).length} approval(s)
                            </span>
                          )}
                        </div>

                        {tab === 'documents' && (
                          <div className="inbox-progress-wrap">
                            <span>
                              {app.uploadedCount}/{app.totalCount}
                            </span>
                            <div className="inbox-progress-bar">
                              <div className="inbox-progress-fill" style={{width: `${pct}%`}} />
                            </div>
                          </div>
                        )}
                      </div>
                    </button>
                  );
                })}

                {!currentList.length && (
                  <div className="inbox-empty">No applications match the selected filter.</div>
                )}
              </div>
            </div>

            {/* Right panel: action area */}
            <div className="inbox-right-panel">
              {!selectedApp ? (
                <div className="inbox-empty">Select an application on the left to view its actions.</div>
              ) : (
                <>
                  <div className="inbox-detail-header">
                    <div>
                      <div className="inbox-detail-title-row">
                        <h2 className="inbox-detail-company">{selectedApp.companyName}</h2>
                        {selectedApp.stageName && (
                          <span className="inbox-stage-pill">{selectedApp.stageName}</span>
                        )}
                      </div>
                      <p className="inbox-detail-sub">
                        {selectedApp.applicationNumber}
                        {selectedApp.branchCode ? `, ${masterDisplayValue(master, 'branchCode', selectedApp.branchCode)}` : ''}
                        {selectedApp.mktPicName ? `, PIC ${selectedApp.mktPicName}` : ''}
                      </p>
                    </div>

                    <div className="inbox-detail-header-right">
                      <button
                        type="button"
                        className="inbox-open-link"
                        onClick={() => openApplication(selectedApp.id, tab === 'documents' ? 9 : tab === 'approvals' ? 10 : 0, deepLink.appId === selectedApp.id ? deepLink.stage || undefined : undefined)}
                      >
                        <span>Open application</span>
                        <ChevronRight size={14} />
                      </button>
                      {tab === 'documents' && (
                        <span className="inbox-upload-summary">
                          {selectedApp.uploadedCount} of {selectedApp.totalCount} documents uploaded
                        </span>
                      )}
                    </div>
                  </div>

                  {tab === 'documents' && (() => {
                    const docs: any[] = selectedApp.docs || [];
                    const rejectedDeeds: any[] = selectedApp.rejectedDeeds || [];
                    const fixDocs = docs.filter(d => d.approvalStatus === 'REJECTED');
                    const missingDocs = docs.filter(d => d.status === 'PENDING' && d.approvalStatus !== 'REJECTED');
                    const uploadedDocs = docs.filter(d => d.status !== 'PENDING' && d.approvalStatus !== 'REJECTED');
                    const fixTotal = fixDocs.length + rejectedDeeds.length;
                    const highlightedDeedIds = new Set(rejectedDeeds.filter(matchesDeed).map(d => d.id));
                    const highlightChecklistDocs = highlightedDeedIds.size === 0;

                    return (
                      <>
                        {fixTotal > 0 && (
                          <div>
                            <div className="inbox-section-label inbox-section-label--fix">
                              FIX FIRST ({fixTotal})
                            </div>
                            <div className="inbox-doc-cards">
                              {rejectedDeeds.map(deed => {
                                const highlighted = highlightedDeedIds.has(deed.id);
                                return (
                                  <div
                                    key={`deed:${deed.id}`}
                                    data-inbox-highlight={highlighted ? 'true' : undefined}
                                    className={`inbox-doc-card inbox-doc-card--fix ${highlighted ? 'inbox-card--highlighted' : ''}`}
                                  >
                                    <div className="inbox-doc-fix-head">
                                      <div className="inbox-doc-title-wrap">
                                        <AlertCircle size={16} color="#dc2626" style={{marginTop: 2, flexShrink: 0}} />
                                        <div>
                                          <div className="inbox-doc-title">{deed.title}</div>
                                          <div className="inbox-doc-sub inbox-doc-sub--fix">
                                            Rejected{deed.decidedBy ? ` by ${deed.decidedBy}` : ''}
                                            {deed.decidedAt ? `, ${formatRelativeTime(deed.decidedAt)}` : ''}
                                          </div>
                                        </div>
                                      </div>

                                      <button
                                        type="button"
                                        className="inbox-btn inbox-btn--primary"
                                        onClick={() => openApplication(selectedApp.id, 5, deepLink.stage || undefined)}
                                      >
                                        <ExternalLink size={13} />
                                        <span>Open Legal Deeds</span>
                                      </button>
                                    </div>

                                    {deed.approvalRemarks && (
                                      <div className="inbox-doc-remarks">{stripHtml(deed.approvalRemarks)}</div>
                                    )}
                                  </div>
                                );
                              })}

                              {fixDocs.map(doc => {
                                const highlighted = highlightChecklistDocs && matchesDoc(doc);
                                return (
                                  <div
                                    key={doc.id}
                                    data-inbox-highlight={highlighted ? 'true' : undefined}
                                    className={`inbox-doc-card inbox-doc-card--fix ${highlighted ? 'inbox-card--highlighted' : ''}`}
                                  >
                                    <div className="inbox-doc-fix-head">
                                      <div className="inbox-doc-title-wrap">
                                        <AlertCircle size={16} color="#dc2626" style={{marginTop: 2, flexShrink: 0}} />
                                        <div>
                                          <div className="inbox-doc-title">{doc.documentName}</div>
                                          <div className="inbox-doc-sub inbox-doc-sub--fix">
                                            Rejected{doc.decidedBy ? ` by ${doc.decidedBy}` : ''}
                                            {doc.decidedAt ? `, ${formatRelativeTime(doc.decidedAt)}` : ''}
                                          </div>
                                        </div>
                                      </div>

                                      {doc.blockManualUpload ? (
                                        renderFormRedirectButton(selectedApp.id, doc)
                                      ) : (
                                        <button
                                          type="button"
                                          className="inbox-btn inbox-btn--primary"
                                          disabled={uploadingId === doc.id}
                                          onClick={() => triggerFilePicker(selectedApp.id, doc.id, doc.documentCode)}
                                        >
                                          <Upload size={14} />
                                          <span>{uploadingId === doc.id ? 'Uploading...' : 'Re-upload'}</span>
                                        </button>
                                      )}
                                    </div>
                                    <UploadError message={uploadErrors[doc.id]} />

                                    {doc.approvalRemarks && (
                                      <div className="inbox-doc-remarks">{stripHtml(doc.approvalRemarks)}</div>
                                    )}

                                    {doc.currentFile && (
                                      <div className="inbox-doc-prev-file">
                                        <Paperclip size={12} />
                                        <span>
                                          Previous: {doc.currentFile.fileName}, {formatBytes(doc.currentFile.fileSize, {style: 'b', placeholder: '0 B'})}
                                        </span>
                                      </div>
                                    )}
                                  </div>
                                );
                              })}
                            </div>
                          </div>
                        )}

                        {missingDocs.length > 0 && (
                          <div>
                            <div className="inbox-section-label">
                              UPLOAD ({missingDocs.length})
                            </div>
                            <div className="inbox-doc-cards">
                              {missingDocs.map(doc => {
                                const isDrag = dragOverId === doc.id;
                                const isUploading = uploadingId === doc.id;
                                const highlighted = highlightChecklistDocs && matchesDoc(doc);
                                return (
                                  <div
                                    key={doc.id}
                                    data-inbox-highlight={highlighted ? 'true' : undefined}
                                    className={`inbox-doc-card ${highlighted ? 'inbox-card--highlighted' : ''}`}
                                  >
                                    <div className="inbox-doc-upload-row">
                                      <div className="inbox-doc-title-wrap">
                                        <Circle
                                          size={16}
                                          strokeWidth={1.8}
                                          strokeDasharray="2 2"
                                          color="#94a3b8"
                                          style={{marginTop: 2, flexShrink: 0}}
                                        />
                                        <div>
                                          <div className="inbox-doc-title">{doc.documentName}</div>
                                          <div className="inbox-doc-sub">
                                            {doc.isMandatory ? 'Required' : 'Optional'}, {doc.assignedRole}, {doc.stageName}
                                          </div>
                                          {doc.createdAt && (
                                            <div className="inbox-doc-sub">
                                              Waiting {formatRelativeTime(doc.createdAt)}
                                            </div>
                                          )}
                                        </div>
                                      </div>

                                      {doc.blockManualUpload ? (
                                        renderFormRedirectButton(selectedApp.id, doc)
                                      ) : (
                                        <div
                                          className={`inbox-dropzone ${isDrag ? 'is-dragover' : ''}`}
                                          onClick={() => !isUploading && triggerFilePicker(selectedApp.id, doc.id, doc.documentCode)}
                                          onDragOver={e => {
                                            e.preventDefault();
                                            setDragOverId(doc.id);
                                          }}
                                          onDragLeave={() => setDragOverId(null)}
                                          onDrop={e => {
                                            e.preventDefault();
                                            setDragOverId(null);
                                            const f = e.dataTransfer.files?.[0];
                                            if (f && !isUploading) {
                                              uploadDocumentFile(selectedApp.id, doc.id, doc.documentCode, f);
                                            }
                                          }}
                                        >
                                          <div className="inbox-dropzone-main">
                                            <Upload size={14} color="#64748b" />
                                            {isUploading ? (
                                              <span>Uploading...</span>
                                            ) : (
                                              <span>
                                                Drop files here or <span className="browse">browse</span>
                                              </span>
                                            )}
                                          </div>
                                          <div className="inbox-dropzone-hint">{uploadHintFor(doc.documentCode)}</div>
                                        </div>
                                      )}
                                      <UploadError message={uploadErrors[doc.id]} />
                                    </div>
                                  </div>
                                );
                              })}
                            </div>
                          </div>
                        )}

                        {uploadedDocs.length > 0 && (
                          <div>
                            <div className="inbox-section-label">
                              UPLOADED ({uploadedDocs.length})
                            </div>
                            <div className="inbox-doc-cards">
                              {uploadedDocs.map(doc => {
                                const isInApproval =
                                  doc.approvalStatus === 'IN_APPROVAL' ||
                                  (!doc.hasOwnApproval && doc.stageStatus === 'WAITING_APPROVAL');
                                const isApproved =
                                  doc.approvalStatus === 'APPROVED' ||
                                  (!doc.hasOwnApproval && doc.stageStatus === 'APPROVED');
                                const isStageWaiting = !doc.hasOwnApproval && doc.stageStatus === 'WAITING_APPROVAL';
                                const isWaitingComparison = doc.approvalStatus === 'WAITING_COMPARISON';
                                const canReplace = !doc.blockManualUpload && !isInApproval && !isStageWaiting && !doc.stageLocked;
                                const canSubmitDoc =
                                  doc.hasOwnApproval &&
                                  doc.approvalStatus === 'NOT_STARTED' &&
                                  !isInApproval &&
                                  !doc.stageLocked;
                                const progress = doc.approvalProgress;
                                const isDrag = dragOverId === doc.id;
                                const isUploading = uploadingId === doc.id;
                                const highlighted = highlightChecklistDocs && matchesDoc(doc);

                                return (
                                  <div
                                    key={doc.id}
                                    data-inbox-highlight={highlighted ? 'true' : undefined}
                                    className={`inbox-doc-card ${isDrag && canReplace ? 'is-dragover' : ''} ${highlighted ? 'inbox-card--highlighted' : ''}`}
                                    onDragOver={e => {
                                      if (!canReplace) return;
                                      e.preventDefault();
                                      setDragOverId(doc.id);
                                    }}
                                    onDragLeave={() => setDragOverId(null)}
                                    onDrop={e => {
                                      if (!canReplace) return;
                                      e.preventDefault();
                                      setDragOverId(null);
                                      const f = e.dataTransfer.files?.[0];
                                      if (f && !isUploading) {
                                        uploadDocumentFile(selectedApp.id, doc.id, doc.documentCode, f);
                                      }
                                    }}
                                  >
                                    <div className="inbox-doc-upload-row">
                                      <div className="inbox-doc-title-wrap">
                                        {isApproved ? (
                                          <CheckCircle2 size={16} color="#16a34a" style={{marginTop: 2, flexShrink: 0}} />
                                        ) : isInApproval || isWaitingComparison ? (
                                          <Clock size={16} color="#d97706" style={{marginTop: 2, flexShrink: 0}} />
                                        ) : (
                                          <FileText size={16} color="#2563eb" style={{marginTop: 2, flexShrink: 0}} />
                                        )}
                                        <div>
                                          <div className="inbox-doc-title">{doc.documentName}</div>
                                          <div className="inbox-doc-sub">
                                            {doc.currentFile
                                              ? `${doc.currentFile.fileName}, ${formatBytes(doc.currentFile.fileSize, {style: 'b', placeholder: '0 B'})}`
                                              : 'Uploaded'}
                                            {isWaitingComparison
                                              ? ', Waiting for Document Comparison'
                                              : isInApproval
                                              ? ', In approval'
                                              : isApproved
                                                ? doc.blockManualUpload
                                                  ? ', Approved'
                                                  : ', Approved (drop a file to add a new one)'
                                                : ''}
                                          </div>
                                        </div>
                                      </div>

                                      <div style={{display: 'flex', alignItems: 'center', gap: 10, flexWrap: 'wrap'}}>
                                        {progress && progress.total > 0 && (
                                          <div className="inbox-approval-box">
                                            <div className="inbox-approval-box-top">
                                              <span className="inbox-approval-box-label">
                                                {progress.percent >= 100
                                                  ? 'All approved'
                                                  : isInApproval
                                                    ? `In approval (${progress.approved}/${progress.total})`
                                                    : `Approval (${progress.approved}/${progress.total})`}
                                              </span>
                                              {progress.percent >= 100 ? (
                                                <CheckCircle2 size={14} color="#16a34a" />
                                              ) : isInApproval ? (
                                                <Clock size={14} color="#d97706" />
                                              ) : (
                                                <Circle size={13} color="#94a3b8" />
                                              )}
                                            </div>
                                            <div className="inbox-approval-bar-row">
                                              <div className="inbox-approval-track">
                                                <div
                                                  className={`inbox-approval-fill ${progress.percent >= 100 ? 'is-complete' : ''}`}
                                                  style={{width: `${progress.percent}%`}}
                                                />
                                              </div>
                                              <span className="inbox-approval-pct">{progress.percent}%</span>
                                            </div>
                                          </div>
                                        )}

                                        {doc.currentFile && (
                                          <button
                                            type="button"
                                            className="inbox-btn"
                                            onClick={() => handleViewFile(selectedApp.id, doc.currentFile.id)}
                                          >
                                            <ExternalLink size={13} />
                                            <span>View</span>
                                          </button>
                                        )}
                                        {canReplace && (
                                          <button
                                            type="button"
                                            className="inbox-btn"
                                            disabled={isUploading}
                                            onClick={() => triggerFilePicker(selectedApp.id, doc.id, doc.documentCode)}
                                          >
                                            <Upload size={13} />
                                            <span>{isUploading ? 'Uploading...' : isApproved ? 'Re-upload' : 'Replace'}</span>
                                          </button>
                                        )}
                                        {canSubmitDoc && (
                                          <button
                                            type="button"
                                            className="inbox-btn inbox-btn--primary"
                                            disabled={busyKey === `doc:${doc.id}`}
                                            onClick={() => handleSubmitDocumentApproval(selectedApp.id, doc.id, doc.documentName)}
                                          >
                                            <Send size={13} />
                                            <span>{busyKey === `doc:${doc.id}` ? 'Submitting...' : 'Submit'}</span>
                                          </button>
                                        )}
                                        {doc.blockManualUpload && renderFormRedirectButton(selectedApp.id, doc)}
                                      </div>
                                    </div>
                                    <UploadError message={uploadErrors[doc.id]} />
                                  </div>
                                );
                              })}
                            </div>
                          </div>
                        )}
                      </>
                    );
                  })()}

                  {tab === 'submit' && (
                    <SubmitPanel
                      selectedApp={selectedApp}
                      stageChecks={stageChecks}
                      matchesStage={matchesStage}
                      matchesDoc={matchesDoc}
                      busyKey={busyKey}
                      remarksByKey={remarksByKey}
                      setRemarksByKey={setRemarksByKey}
                      onSubmitStage={handleSubmitStage}
                      onSubmitDocument={handleSubmitDocumentApproval}
                      onRetryStageCheck={checkSingleStage}
                    />
                  )}

                  {tab === 'approvals' && (
                    <ApprovalsPanel
                      selectedApp={selectedApp}
                      matchesStep={matchesStep}
                      busyKey={busyKey}
                      remarksByKey={remarksByKey}
                      setRemarksByKey={setRemarksByKey}
                      renderStepRedirectButton={renderStepRedirectButton}
                      onDecision={handleApprovalDecision}
                    />
                  )}
                </>
              )}
            </div>
          </div>
        )}
      </div>
      {viewer && <DocumentInspectModal row={viewer.row} application={viewer.application} initialFileId={viewer.fileId} onClose={() => setViewer(null)} />}
    </AccessGate>
  );
}
