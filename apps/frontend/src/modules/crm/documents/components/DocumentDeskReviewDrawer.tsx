import {ApprovalChain} from '@/modules/crm/applications/components/workspace/ApprovalChain';
import {buildInspectRow} from '@/modules/crm/applications/components/workspace/ApprovalSummary';
import {
  documentApproval,
  isMyTurn,
  layersOf,
  shownStatus,
  stageTitle,
  whoOf,
  type Scope,
  type Step,
} from '@/modules/crm/applications/components/workspace/approval-shared';
import {DocumentInspectModal} from '@/modules/crm/documents/components/checklist/LazyDocumentInspectModal';
import {useCrm} from '@/modules/crm/shell/components/CrmProvider';
import {formatBytes} from '@/shared/lib/format';
import type {ChecklistRow} from '@/modules/crm/documents/lib/checklist/types';
import {api} from '@/shared/lib/api';
import {hasAuthority} from '@/shared/lib/auth';
import {masterDisplayValue, useMasterData} from '@/shared/master-data';
import {COMPARISON_SECTION, comparisonProfileOfDocument, DEED_SECTION, documentFileBadgeInfo, label} from '@liugong/shared';
import {Check, ChevronRight, Loader2, X} from 'lucide-react';
import {useCallback, useEffect, useMemo, useState} from 'react';

const REJECT_REASONS = [
  'Data does not match',
  'Incomplete / missing pages',
  'Unreadable / blurry',
  'Wrong document',
  'Expired',
  'Signature or stamp missing',
  'Other',
];

const OWNER_FULL_NAMES: Record<string, string> = {
  MKT: 'Marketing',
  MARKETING: 'Marketing',
  BP: 'Business Partner',
  CA: 'Credit Analyst',
  BS: 'Business Support',
  LEGAL: 'Legal',
  MGT: 'Management',
  MGMT: 'Management',
  MANAGEMENT: 'Management',
};

function stepRoleTitle(step: Step): string {
  const raw = String(step.authorityName || '').trim();
  if (!raw || /pic\s*marketing/i.test(raw)) return 'PIC Marketing';
  const m =
    raw.match(/^CRM_[^_]+_([A-Za-z0-9-]+)_(?:APPROVE|APPROVAL|APPROVER)$/i) ||
    raw.match(/_([A-Za-z0-9-]+)_(?:APPROVE|APPROVAL|APPROVER)$/i);
  const token = (m?.[1] || '').toUpperCase();
  const ROLE_MAP: Record<string, string> = {
    CA: 'Credit Analyst',
    BP: 'Business Partner',
    BS: 'Business Support',
    LEGAL: 'Legal',
    LEGAL_BIZ: 'Legal',
    LEGAL_COMP: 'Legal',
    MGT: 'Management',
    MGMT: 'Management',
    MANAGEMENT: 'Management',
    MKT: 'Marketing',
    MARKETING: 'Marketing',
    PIC: 'PIC Marketing',
    QA: 'Quality Assurance',
    RISK: 'Risk Management',
  };
  return (token && ROLE_MAP[token]) || whoOf(step);
}

const LEGAL_TAB_CODES = new Set([
  'DEED',
  'DEEDS',
  'LEGAL-DEED',
  'LEGAL-DEEDS',
  'KTP-PASSPORT',
  'NPWP-EKITAS',
  'KTP',
  'PASSPORT',
  'KITAS',
  'E-KITAS',
  'EKITAS',
  'NPWP-STAKEHOLDER',
]);

function targetTabForDocument(item: any, doc: any): number {
  const code = String(doc?.documentCode || item?.document_code || '')
    .trim()
    .toUpperCase();
  if (LEGAL_TAB_CODES.has(code)) return 5;
  const inherited = doc?.approval?.inheritedFrom;
  if (inherited?.type === 'SECTION' && inherited?.code === DEED_SECTION) return 5;
  const name = String(doc?.documentName || item?.document_name || '').toLowerCase();
  if (
    /\blegal\s*deeds?\b/.test(name) ||
    /\bakta\b/.test(name) ||
    /\bktp\b/.test(name) ||
    /\bpass?por[t]?\b/.test(name) ||
    /\be?-?kitas\b/.test(name) ||
    (/npwp/.test(name) && /(stakeholder|pribadi|pengurus|pemegang)/.test(name))
  ) {
    return 5;
  }
  return 9;
}

function ownerDisplayName(rawRole?: string | null, fallbackBadge?: string): string {
  const key = String(rawRole || fallbackBadge || '').trim().toUpperCase();
  return OWNER_FULL_NAMES[key] || fallbackBadge || 'owner';
}

function fmtDate(v?: string | null): string {
  if (!v) return '';
  const d = new Date(v);
  if (isNaN(d.getTime())) return '';
  return d.toLocaleString('en-GB', {day: '2-digit', month: 'short', hour: '2-digit', minute: '2-digit'});
}

function fmtIdr(val: any): string {
  const num = Number(val);
  if (!val || Number.isNaN(num)) return '—';
  return `Rp ${num.toLocaleString('id-ID')}`;
}

function normalizeSteps(rawSteps: any[] = [], liveSteps: any[] = []): Step[] {
  const byId = new Map<string, any>();
  const byCode = new Map<string, any>();
  const byKey = new Map<string, any>();
  for (const s of liveSteps) {
    if (s.id) byId.set(s.id, s);
    if (s.code) byCode.set(s.code, s);
    byKey.set(`${s.sortOrder ?? s.order ?? ''}:${s.authorityName || s.authority || ''}`, s);
  }
  const source = rawSteps.length ? rawSteps : liveSteps;
  return source.map((s, idx) => {
    const order = Number(s.sortOrder ?? s.order ?? idx + 1);
    const auth = s.authorityName || s.authority || '';
    const live = (s.id && byId.get(s.id)) || (s.code && byCode.get(s.code)) || byKey.get(`${order}:${auth}`);
    return {
      id: live?.id || s.id || s.code || String(idx),
      name: s.name || live?.name || `Level ${order}`,
      status: live?.status ?? s.status ?? 'NOT_STARTED',
      reopened: live?.reopened ?? !!s.reopened,
      reopenedBy: live?.reopenedBy ?? s.reopenedBy ?? null,
      startedAt: live?.startedAt ?? s.startedAt ?? null,
      sortOrder: Number(live?.sortOrder ?? order),
      authorityName: auth || live?.authorityName || '',
      canAct: Boolean(live?.canAct ?? s.canAct),
      asAdmin: Boolean(live?.asAdmin ?? s.asAdmin),
      decisions: live?.decisions || s.decisions || [],
    };
  });
}

export function DocumentDeskReviewDrawer({
  item,
  ownerBadge,
  stageLabel,
  onClose,
  onOpenApplication,
  onDecisionDone,
}: {
  item: any;
  ownerBadge: string;
  stageLabel: string;
  onClose: () => void;
  onOpenApplication: (appIdOrNumber: string, tab: number, stageCode?: string) => void;
  onDecisionDone: () => Promise<void> | void;
}) {
  const {user} = useCrm();
  const master = useMasterData();
  const [appDetail, setAppDetail] = useState<any>(null);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState('');
  const [inspectTarget, setInspectTarget] = useState<{row: ChecklistRow; fileId?: string | null} | null>(null);
  const [pendingDecision, setPendingDecision] = useState<'APPROVED' | 'REJECTED' | null>(null);
  const [selectedReasons, setSelectedReasons] = useState<string[]>([]);
  const [remarks, setRemarks] = useState('');
  const [decisionBusy, setDecisionBusy] = useState(false);
  const [decisionError, setDecisionError] = useState('');

  const loadDetail = useCallback(async () => {
    if (!item?.application_id) return;
    setLoading(true);
    setLoadError('');
    try {
      const res = await api(`/applications/${item.application_id}`);
      setAppDetail(res);
    } catch (e: any) {
      setLoadError(e?.message || 'Failed to load document details');
    } finally {
      setLoading(false);
    }
  }, [item?.application_id]);

  useEffect(() => {
    loadDetail();
  }, [loadDetail]);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        if (pendingDecision && !decisionBusy) {
          setPendingDecision(null);
          return;
        }
        if (!inspectTarget && !pendingDecision) {
          onClose();
        }
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [onClose, inspectTarget, pendingDecision, decisionBusy]);

  const resolved = useMemo(() => {
    const docs: any[] = appDetail?.documentChecks || [];
    const doc =
      docs.find((d: any) => d.id === item.checklist_id) ||
      docs.find((d: any) => d.stageCode === item.stage_code && d.documentCode === item.document_code) ||
      null;

    const canUserDecideStep = (s?: Step | null): boolean => {
      if (!s || !s.canAct || s.status !== 'PENDING') return false;
      if (s.asAdmin) return false;
      if (s.authorityName && !/pic\s*marketing/i.test(s.authorityName)) {
        return hasAuthority(user, s.authorityName);
      }
      return true;
    };

    const currentScopes: Scope[] = appDetail?.approval?.current || [];
    const docScope = currentScopes.find(c => c.scope === 'DOCUMENT' && c.checklistId === (doc?.id || item.checklist_id));
    const comparisonScope = currentScopes.find(c => c.scope === 'SECTION' && c.sectionCode === (comparisonProfileOfDocument(doc?.documentCode)?.section || COMPARISON_SECTION));
    const inherited = doc?.approval?.inheritedFrom;
    const formStageCode =
      inherited?.type === 'FORM'
        ? (appDetail?.workflow?.stages || []).find((st: any) => st.formCode === inherited.code)?.code ||
          doc?.stageCode ||
          item.stage_code
        : doc?.stageCode || item.stage_code;
    const inheritedScope = inherited
      ? inherited.type === 'SECTION'
        ? currentScopes.find(c => c.scope === 'SECTION' && c.sectionCode === inherited.code && c.steps.some(s => canUserDecideStep(s))) ||
          currentScopes.find(c => c.scope === 'SECTION' && c.sectionCode === inherited.code && c.steps.some(s => s.canAct)) ||
          currentScopes.find(c => c.scope === 'SECTION' && c.sectionCode === inherited.code)
        : currentScopes.find(c => c.scope === 'STAGE' && c.stageCode === formStageCode)
      : null;
    const matchedScope = docScope || inheritedScope || null;

    const recorded = doc?.approval;
    const cleanDocApproval = documentApproval(recorded);
    const resetToFresh = Boolean(cleanDocApproval?.again || cleanDocApproval?.afterRejection);
    const rawDocSteps: any[] = cleanDocApproval?.steps || doc?.approval?.steps || [];
    const chainSteps = normalizeSteps(rawDocSteps, resetToFresh ? [] : matchedScope?.steps || []);
    const waitingSteps = cleanDocApproval?.waitingFor
      ? normalizeSteps(cleanDocApproval.waitingSteps || [], comparisonScope?.steps || [])
      : [];

    const notSubmitted =
      !chainSteps.length || chainSteps.every(s => !s.status || s.status === 'NOT_STARTED');

    const files: any[] = doc?.files || [];
    const inspectRow = doc
      ? buildInspectRow(doc, matchedScope, item.document_name)
      : null;

    const activeActionStep =
      waitingSteps.find(s => canUserDecideStep(s) && !s.asAdmin) ||
      chainSteps.find(s => canUserDecideStep(s) && !s.asAdmin) ||
      waitingSteps.find(canUserDecideStep) ||
      chainSteps.find(canUserDecideStep) ||
      null;

    return {
      doc,
      matchedScope,
      chainSteps,
      waitingFor: cleanDocApproval?.waitingFor as string | undefined,
      waitingSteps,
      notSubmitted,
      files,
      inspectRow,
      actionStep: activeActionStep,
      canDecide: Boolean(activeActionStep && files.length > 0),
    };
  }, [appDetail, item, user]);

  const {
    chainSteps,
    waitingFor,
    waitingSteps,
    notSubmitted,
    files,
    inspectRow,
    actionStep,
    canDecide,
  } = resolved;

  const activeChain = waitingSteps.length ? waitingSteps : chainSteps;
  const totalSteps = activeChain.length;
  const approvedSteps = activeChain.filter(s => s.status === 'APPROVED').length;
  const isAllApproved = totalSteps > 0 && approvedSteps === totalSteps && !waitingFor;
  const isRejected = activeChain.some(s => shownStatus(s) === 'REJECTED');
  const isReopened = !isRejected && activeChain.some(s => s.reopened);
  const pendingSteps = activeChain.filter(s => s.status === 'PENDING');
  const pendingNames = [...new Set(pendingSteps.map(whoOf))];
  const myTurn = isMyTurn(actionStep);

  const layers = layersOf(activeChain);
  const nextLayerAfterPending = useMemo(() => {
    const idx = layers.findIndex(l => l.some(s => s.status === 'PENDING'));
    if (idx < 0 || idx + 1 >= layers.length) return '';
    return layers[idx + 1].map(stepRoleTitle).join(', ');
  }, [layers]);

  const noApprovalNeeded =
    Boolean(item?.noApprovalNeeded) ||
    (/^CUSTOM_/i.test(String(item?.document_code || '')) && totalSteps === 0);

  const bannerTone = actionStep
    ? {bg: '#eff6ff', border: '#bfdbfe', title: '#1d4ed8', sub: '#1e40af', bar: '#16a34a'}
    : isAllApproved
      ? {bg: '#f0fdf4', border: '#bbf7d0', title: '#15803d', sub: '#166534', bar: '#16a34a'}
      : isRejected || isReopened
        ? {bg: '#fef2f2', border: '#fecaca', title: '#dc2626', sub: '#991b1b', bar: '#dc2626'}
        : files.length === 0
          ? {bg: '#f8fafc', border: '#e2e8f0', title: '#334155', sub: '#64748b', bar: '#94a3b8'}
          : noApprovalNeeded
            ? {bg: '#f0fdf4', border: '#bbf7d0', title: '#15803d', sub: '#166534', bar: '#16a34a'}
            : {bg: '#fffbeb', border: '#fde68a', title: '#92400e', sub: '#b45309', bar: '#16a34a'};

  const bannerHeadline = actionStep
    ? myTurn
      ? `Waiting on you - ${stepRoleTitle(actionStep)}`
      : `Waiting on ${stepRoleTitle(actionStep)} (Admin)`
    : isAllApproved
      ? 'All approvals complete'
      : isRejected || isReopened
        ? 'Needs changes'
        : files.length === 0
          ? 'Missing file'
          : noApprovalNeeded
            ? 'No approval needed'
            : pendingNames.length > 0
              ? `Waiting verification - ${pendingSteps.map(stepRoleTitle).filter((v, i, a) => a.indexOf(v) === i).join(' & ')}`
              : notSubmitted
                ? 'Uploaded - Not submitted for approval'
                : 'Uploaded, waiting verification';

  const bannerSubline = actionStep?.startedAt
    ? `Waiting since ${fmtDate(actionStep.startedAt)}${nextLayerAfterPending ? ` - ${nextLayerAfterPending} is next` : ''}`
    : isAllApproved
      ? `${approvedSteps} of ${totalSteps} approved`
      : isRejected || isReopened
        ? item.statusSubtitle || 'Re-upload or revise document'
        : files.length === 0
          ? 'No file uploaded yet'
          : noApprovalNeeded
            ? 'Uploaded — no approval required for this document'
            : notSubmitted
              ? totalSteps > 0
                ? `Not submitted yet - ${totalSteps} approval step${totalSteps === 1 ? '' : 's'} will start once submitted`
                : 'Not submitted for approval yet'
              : item.statusSubtitle || 'Approval in progress';

  const companyName = appDetail?.customer?.companyName || item.company_name || '—';
  const appNumber = appDetail?.applicationNumber || item.application_number || item.application_id || '—';
  const branchRaw = appDetail?.profile?.branchCode || appDetail?.branchCode || appDetail?.branch?.code;
  const branchDisplay = branchRaw ? masterDisplayValue(master, 'branchCode', branchRaw) : '—';
  const category = appDetail?.profile?.customerCategory || appDetail?.customerCategory;
  const customerSummary =
    [
      appDetail?.customer?.companyType ? label(appDetail.customer.companyType) : '',
      category ? label(category) : '',
    ]
      .filter(Boolean)
      .join(' - ') || '—';
  const requestedAmount = fmtIdr(
    appDetail?.proposal?.financingValue ??
      appDetail?.fap?.financing?.financingValue ??
      appDetail?.fap?.financing?.financingAmount,
  );
  const picName = appDetail?.mktPicName || '—';

  const ownerName = ownerDisplayName(item.assigned_role, ownerBadge);

  const openDecisionDialog = (kind: 'APPROVED' | 'REJECTED') => {
    setSelectedReasons([]);
    setRemarks('');
    setDecisionError('');
    setPendingDecision(kind);
  };

  const toggleReason = (reason: string) => {
    setSelectedReasons(prev => (prev.includes(reason) ? prev.filter(r => r !== reason) : [...prev, reason]));
  };

  async function submitDecision() {
    if (!actionStep || !pendingDecision) return;
    const noteText = remarks.trim();
    if (pendingDecision === 'REJECTED' && !noteText) {
      setDecisionError(`Please add a note for ${ownerName} explaining what needs to change.`);
      return;
    }
    const combinedRemarks =
      pendingDecision === 'REJECTED'
        ? selectedReasons.length > 0
          ? `[${selectedReasons.join(', ')}] ${noteText}`
          : noteText
        : noteText || undefined;
    setDecisionBusy(true);
    setDecisionError('');
    try {
      await api(`/applications/${item.application_id}/approvals/${actionStep.id}/decision`, 'POST', {
        decision: pendingDecision,
        remarks: combinedRemarks,
      });
      setPendingDecision(null);
      setSelectedReasons([]);
      setRemarks('');
      setInspectTarget(null);
      await Promise.all([loadDetail(), onDecisionDone()]);
    } catch (err: any) {
      setDecisionError(err?.message || 'Failed to record decision.');
    } finally {
      setDecisionBusy(false);
    }
  }

  return (
    <>
      <div
        className="r1-drawer-backdrop"
        style={{zIndex: 1050}}
        role="dialog"
        aria-modal="true"
        aria-label={item.document_name}
        onClick={e => e.target === e.currentTarget && onClose()}
      >
        <aside className="r1-drawer">
          <div className="r1-drawer-head">
            <div style={{minWidth: 0}}>
              <span
                style={{
                  display: 'inline-block',
                  padding: '3px 8px',
                  borderRadius: 6,
                  background: '#f1f5f9',
                  color: '#475569',
                  fontSize: 10.5,
                  fontWeight: 700,
                  letterSpacing: '0.05em',
                  textTransform: 'uppercase',
                  marginBottom: 8,
                }}
              >
                DOCUMENT
              </span>
              <h3>{item.document_name}</h3>
              <p>
                {companyName} - {appNumber} - {stageTitle(stageLabel)} - owner {ownerBadge}
              </p>
            </div>
            <button type="button" className="r1-icon-btn" onClick={onClose} aria-label="Close drawer">
              <X size={18} />
            </button>
          </div>

          <div className="r1-drawer-body">
            {loadError && <div className="error">{loadError}</div>}

            {loading && !appDetail ? (
              <div style={{display: 'flex', alignItems: 'center', gap: 8, padding: '24px 0', color: '#64748b', fontSize: 13}}>
                <Loader2 size={16} className="spin" />
                <span>Loading document approval details...</span>
              </div>
            ) : (
              <>
                {/* Top Status Banner */}
                <div
                  style={{
                    flexShrink: 0,
                    borderRadius: 10,
                    background: bannerTone.bg,
                    border: `1px solid ${bannerTone.border}`,
                    padding: '13px 15px',
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'space-between',
                    gap: 14,
                  }}
                >
                  <div style={{minWidth: 0}}>
                    <div style={{fontSize: 13.5, fontWeight: 700, color: bannerTone.title}}>{bannerHeadline}</div>
                    <div style={{fontSize: 12, color: bannerTone.sub, marginTop: 2}}>{bannerSubline}</div>
                  </div>
                  {totalSteps > 0 && (
                    <div style={{flexShrink: 0, textAlign: 'right', minWidth: 104}}>
                      <div style={{fontSize: 12, fontWeight: 700, color: '#0f172a', marginBottom: 6}}>
                        {approvedSteps} of {totalSteps} approved
                      </div>
                      <div style={{width: 104, height: 6, borderRadius: 999, background: '#e2e8f0', overflow: 'hidden'}}>
                        <div
                          style={{
                            width: `${totalSteps ? Math.round((approvedSteps / totalSteps) * 100) : 0}%`,
                            height: '100%',
                            background: bannerTone.bar,
                            borderRadius: 999,
                          }}
                        />
                      </div>
                    </div>
                  )}
                </div>

                {/* Approval Chain (for this document) */}
                <div>
                  <div className="r1-eyebrow" style={{marginBottom: 12}}>
                    APPROVAL CHAIN
                  </div>
                  {chainSteps.length > 0 ? (
                    <ApprovalChain
                      steps={chainSteps}
                      notSubmitted={notSubmitted && chainSteps.every(s => s.status === 'NOT_STARTED')}
                      notice="none"
                      formatStepName={stepRoleTitle}
                    />
                  ) : (
                    <div style={{fontSize: 12.5, color: '#64748b'}}>No approval needed for this document.</div>
                  )}
                  {waitingSteps.length > 0 && (
                    <div style={{marginTop: 14}}>
                      <div className="r1-eyebrow" style={{marginBottom: 10}}>
                        {String(waitingFor || '').toUpperCase()}
                      </div>
                      <ApprovalChain steps={waitingSteps} notice="none" formatStepName={stepRoleTitle} />
                    </div>
                  )}
                </div>

                {/* Files */}
                <div style={{borderTop: '1px solid #f1f5f9', paddingTop: 16}}>
                  <div className="r1-eyebrow" style={{marginBottom: 8}}>
                    FILES ({files.length})
                  </div>
                  {files.length > 0 ? (
                    <div style={{display: 'flex', flexDirection: 'column', gap: 8}}>
                      {files.map((f: any, idx: number) => {
                        const badge = documentFileBadgeInfo(f.fileName, f.mimeType);
                        return (
                          <div
                            key={f.id || idx}
                            style={{
                              display: 'flex',
                              alignItems: 'center',
                              justifyContent: 'space-between',
                              gap: 12,
                              padding: '10px 12px',
                              borderRadius: 10,
                              border: '1px solid #e2e8f0',
                              background: '#ffffff',
                            }}
                          >
                            <div style={{display: 'flex', alignItems: 'center', gap: 10, minWidth: 0}}>
                              <span className={`r1-file-badge ${badge.kind}`}>{badge.label}</span>
                              <div style={{minWidth: 0}}>
                                <span
                                  style={{
                                    display: 'block',
                                    fontSize: 13,
                                    fontWeight: 600,
                                    color: '#0f172a',
                                    overflow: 'hidden',
                                    textOverflow: 'ellipsis',
                                    whiteSpace: 'nowrap',
                                  }}
                                  title={f.fileName}
                                >
                                  {f.fileName || 'Uploaded file'}
                                </span>
                              </div>
                            </div>
                            <div style={{display: 'flex', alignItems: 'center', gap: 12, flexShrink: 0}}>
                              {f.fileSize ? (
                                <span style={{fontSize: 12, color: '#64748b'}}>{formatBytes(f.fileSize, {style: 'units', placeholder: '—'})}</span>
                              ) : null}
                              {inspectRow && (
                                <button
                                  type="button"
                                  className="r1-link-btn"
                                  onClick={() => setInspectTarget({row: inspectRow, fileId: f.id})}
                                >
                                  Preview
                                </button>
                              )}
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  ) : (
                    <div style={{fontSize: 12.5, color: '#64748b', padding: '4px 0'}}>No file uploaded yet.</div>
                  )}
                </div>

                {/* Application Metadata */}
                <div style={{borderTop: '1px solid #f1f5f9', paddingTop: 16}}>
                  <div className="r1-eyebrow" style={{marginBottom: 10}}>
                    APPLICATION
                  </div>
                  <div style={{display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '12px 20px'}}>
                    <div>
                      <div style={{fontSize: 11.5, color: '#64748b'}}>Company</div>
                      <div style={{fontSize: 13, fontWeight: 700, color: '#0f172a', marginTop: 2}}>{companyName}</div>
                    </div>
                    <div>
                      <div style={{fontSize: 11.5, color: '#64748b'}}>Application number</div>
                      <div style={{fontSize: 13, fontWeight: 700, color: '#0f172a', marginTop: 2}}>{appNumber}</div>
                    </div>
                    <div>
                      <div style={{fontSize: 11.5, color: '#64748b'}}>Branch</div>
                      <div style={{fontSize: 13, fontWeight: 700, color: '#0f172a', marginTop: 2}}>{branchDisplay}</div>
                    </div>
                    <div>
                      <div style={{fontSize: 11.5, color: '#64748b'}}>Customer</div>
                      <div style={{fontSize: 13, fontWeight: 700, color: '#0f172a', marginTop: 2}}>{customerSummary}</div>
                    </div>
                    <div>
                      <div style={{fontSize: 11.5, color: '#64748b'}}>Amount requested</div>
                      <div style={{fontSize: 13, fontWeight: 700, color: '#0f172a', marginTop: 2}}>{requestedAmount}</div>
                    </div>
                    <div>
                      <div style={{fontSize: 11.5, color: '#64748b'}}>PIC</div>
                      <div style={{fontSize: 13, fontWeight: 700, color: '#0f172a', marginTop: 2}}>{picName}</div>
                    </div>
                  </div>
                </div>
              </>
            )}
          </div>

          <div className="r1-drawer-foot">
            <button
              type="button"
              className="r1-link-btn"
              onClick={() => {
                const targetTab = targetTabForDocument(item, resolved.doc);
                const targetStage = targetTab === 9 ? (resolved.doc?.stageCode || item.stage_code || undefined) : undefined;
                onClose();
                onOpenApplication(item.application_number || item.application_id, targetTab, targetStage);
              }}
            >
              Open application <ChevronRight size={14} />
            </button>

            <div style={{display: 'flex', alignItems: 'center', gap: 8}}>
              {canDecide ? (
                <>
                  <button
                    type="button"
                    className="r1-btn-reject"
                    disabled={decisionBusy}
                    onClick={() => openDecisionDialog('REJECTED')}
                  >
                    <X size={14} strokeWidth={2.5} /> Reject
                  </button>
                  <button
                    type="button"
                    className="r1-btn-approve"
                    disabled={decisionBusy}
                    onClick={() => openDecisionDialog('APPROVED')}
                  >
                    <Check size={14} strokeWidth={2.5} /> Approve
                  </button>
                </>
              ) : (
                <button type="button" className="r1-btn-outline" onClick={onClose}>
                  Close
                </button>
              )}
            </div>
          </div>
        </aside>
      </div>

      {inspectTarget && (
        <DocumentInspectModal
          row={inspectTarget.row}
          application={appDetail}
          initialFileId={inspectTarget.fileId}
          canDecide={canDecide}
          decisionBusy={decisionBusy}
          onApprove={() => openDecisionDialog('APPROVED')}
          onReject={() => openDecisionDialog('REJECTED')}
          onClose={() => setInspectTarget(null)}
        />
      )}

      {pendingDecision === 'REJECTED' && (
        <div
          className="dd-decision-scrim"
          role="dialog"
          aria-modal="true"
          aria-label="Reject this document?"
          onMouseDown={e => e.target === e.currentTarget && !decisionBusy && setPendingDecision(null)}
        >
          <div className="dd-decision-modal">
            <div className="dd-decision-head">
              <h3>Reject this document?</h3>
              <button
                type="button"
                className="r1-icon-btn"
                disabled={decisionBusy}
                onClick={() => setPendingDecision(null)}
                aria-label="Close"
              >
                <X size={16} />
              </button>
            </div>
            <p className="dd-decision-sub">
              {item.document_name} - {companyName} - goes back to {ownerName}
            </p>

            <label className="dd-decision-label">
              Reason <span>- choose one or more</span>
            </label>
            <div className="dd-reason-chips">
              {REJECT_REASONS.map(reason => {
                const selected = selectedReasons.includes(reason);
                return (
                  <button
                    key={reason}
                    type="button"
                    className={`dd-reason-chip ${selected ? 'is-selected' : ''}`}
                    aria-pressed={selected}
                    onClick={() => toggleReason(reason)}
                  >
                    {reason}
                  </button>
                );
              })}
            </div>

            <label className="dd-decision-label" htmlFor="dd-decision-remarks">
              Note for {ownerName} <span>- required</span>
            </label>
            <div className="dd-textarea-wrap">
              <textarea name="decisionRemarks"
                id="dd-decision-remarks"
                className="dd-decision-textarea"
                rows={4}
                maxLength={500}
                placeholder={`Explain clearly what ${ownerName} needs to fix...`}
                value={remarks}
                onChange={e => setRemarks(e.target.value)}
              />
              <span className="dd-textarea-count">{remarks.length} / 500</span>
            </div>

            <div className="dd-next-box">
              <div className="dd-next-title">What happens next</div>
              <div className="dd-next-sub">{ownerName} uploads a new file. Approval restarts from level 1.</div>
            </div>

            {decisionError && <div className="error" style={{marginTop: 10}}>{decisionError}</div>}

            <div className="dd-decision-foot">
              <button
                type="button"
                className="r1-btn-outline"
                disabled={decisionBusy}
                onClick={() => setPendingDecision(null)}
              >
                Cancel
              </button>
              <button
                type="button"
                className="r1-btn-reject"
                style={{background: '#dc2626', color: '#ffffff', borderColor: '#dc2626'}}
                disabled={decisionBusy}
                onClick={submitDecision}
              >
                <X size={14} strokeWidth={2.5} />
                <span>{decisionBusy ? 'Rejecting...' : 'Reject document'}</span>
              </button>
            </div>
          </div>
        </div>
      )}

      {pendingDecision === 'APPROVED' && (
        <div
          className="dd-decision-scrim"
          role="dialog"
          aria-modal="true"
          aria-label="Approve this document?"
          onMouseDown={e => e.target === e.currentTarget && !decisionBusy && setPendingDecision(null)}
        >
          <div className="dd-decision-modal">
            <div className="dd-decision-head">
              <h3>Approve this document?</h3>
              <button
                type="button"
                className="r1-icon-btn"
                disabled={decisionBusy}
                onClick={() => setPendingDecision(null)}
                aria-label="Close"
              >
                <X size={16} />
              </button>
            </div>
            <p className="dd-decision-sub">
              Are you sure you want to approve <strong>{item.document_name}</strong> for {companyName} ({appNumber})?
            </p>

            <label className="dd-decision-label" htmlFor="dd-decision-remarks">
              Note <span>- optional</span>
            </label>
            <div className="dd-textarea-wrap">
              <textarea name="decisionRemarks"
                id="dd-decision-remarks"
                className="dd-decision-textarea"
                rows={3}
                maxLength={500}
                placeholder="Optional note for this approval..."
                value={remarks}
                onChange={e => setRemarks(e.target.value)}
              />
              <span className="dd-textarea-count">{remarks.length} / 500</span>
            </div>

            <div className="dd-next-box">
              <div className="dd-next-title">What happens next</div>
              <div className="dd-next-sub">
                {nextLayerAfterPending
                  ? `Approval moves forward to ${nextLayerAfterPending}.`
                  : 'All approval steps for this document will be completed.'}
              </div>
            </div>

            {decisionError && <div className="error" style={{marginTop: 10}}>{decisionError}</div>}

            <div className="dd-decision-foot">
              <button
                type="button"
                className="r1-btn-outline"
                disabled={decisionBusy}
                onClick={() => setPendingDecision(null)}
              >
                Cancel
              </button>
              <button
                type="button"
                className="r1-btn-approve"
                disabled={decisionBusy}
                onClick={submitDecision}
              >
                <Check size={14} strokeWidth={2.5} />
                <span>{decisionBusy ? 'Approving...' : 'Yes, approve document'}</span>
              </button>
            </div>
          </div>
        </div>
      )}
    </>
  );
}
