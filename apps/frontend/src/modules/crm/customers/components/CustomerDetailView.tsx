import {type SystemActivity} from '@/modules/crm/activity/lib/types';
import {buildInspectRow} from '@/modules/crm/applications/components/workspace/ApprovalSummary';
import {
  cleanStageName,
  formatNpwpDisplay,
  formatShortDate,
  branchName,
  segmentBadgeClass,
} from '@/modules/crm/customers/components/CustomerDirectory';
import {DocumentInspectModal} from '@/modules/crm/documents/components/checklist/LazyDocumentInspectModal';
import type {ChecklistRow} from '@/modules/crm/documents/lib/checklist/types';
import {api} from '@/shared/lib/api';
import {hasAuthority} from '@/shared/lib/auth';
import {deriveDeedSync} from '@/shared/lib/format';
import {useMasterData} from '@/shared/master-data';
import {normalizeWilayahInput} from '@/shared/master-data/wilayah';
import {label} from '@liugong/shared';
import {
  Check,
  ChevronDown,
  ChevronRight,
  Eye,
  LayoutGrid,
  Paperclip,
  Plus,
  Upload,
  X,
} from 'lucide-react';
import {useEffect, useMemo, useRef, useState} from 'react';
import './CustomerDetailView.css';

function formatCompactRp(amount: number): string {
  if (!amount || amount <= 0) return 'Rp 0';
  if (amount >= 1_000_000_000) {
    const m = amount / 1_000_000_000;
    return `Rp ${m.toLocaleString('id-ID', {maximumFractionDigits: 1})} M`;
  }
  if (amount >= 1_000_000) {
    const jt = amount / 1_000_000;
    return `Rp ${jt.toLocaleString('id-ID', {maximumFractionDigits: 1})} Jt`;
  }
  return `Rp ${amount.toLocaleString('id-ID')}`;
}

function formatFullRp(amount: number): string {
  if (!amount || amount <= 0) return 'Rp 0';
  return `Rp ${amount.toLocaleString('id-ID')}`;
}

function getAppAmount(app: any, detail?: any): number {
  const n = Number(detail?.proposal?.financingValue ?? app?.financing_value ?? 0);
  return isNaN(n) ? 0 : n;
}

function formatKtpDisplay(raw?: string | null): string {
  const s = String(raw || '').trim();
  if (!s) return '—';
  const digits = s.replace(/\D/g, '');
  if (digits.length === 16 && /^\d+$/.test(s.replace(/\s+/g, ''))) {
    return `${digits.slice(0, 4)} ${digits.slice(4, 8)} ${digits.slice(8, 12)} ${digits.slice(12, 16)}`;
  }
  return s;
}

function initialsOf(name?: string | null): string {
  const parts = String(name || '')
    .trim()
    .split(/\s+/)
    .filter(Boolean);
  if (parts.length === 0) return 'C';
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return `${parts[0][0]}${parts[parts.length - 1][0]}`.toUpperCase();
}

function statusMeta(app: any): {
  label: string;
  tone: string;
  isApproved: boolean;
  isInProgress: boolean;
  isRejected: boolean;
} {
  const raw = String(app?.status || app?.approvalStatus || '').toUpperCase();
  if (raw === 'APPROVED') {
    return {label: 'Approved', tone: 'approved', isApproved: true, isInProgress: false, isRejected: false};
  }
  if (raw === 'REJECTED' || raw === 'NEEDS_CHANGES') {
    return {label: 'Rejected', tone: 'rejected', isApproved: false, isInProgress: false, isRejected: true};
  }
  if (raw === 'SUBMITTED' || raw === 'IN_APPROVAL' || raw === 'WAITING_APPROVAL' || raw === 'IN_REVIEW') {
    return {label: 'In approval', tone: 'waiting', isApproved: false, isInProgress: true, isRejected: false};
  }
  if (raw === 'NOT_STARTED' || raw === 'NEW') {
    return {label: 'Not started', tone: 'muted', isApproved: false, isInProgress: true, isRejected: false};
  }
  return {label: 'In progress', tone: 'progress', isApproved: false, isInProgress: true, isRejected: false};
}

type StageStepState = 'APPROVED' | 'WAITING_APPROVAL' | 'IN_PROGRESS' | 'NEEDS_CHANGES' | 'NOT_STARTED';

/** Exact SVG stage icons matching Flow 2 (green check, amber clock, blue half-circle, dashed grey circle). */
function StageStepIcon({state, size = 11}: {state: StageStepState; size?: number}) {
  if (state === 'APPROVED') {
    return (
      <svg width={size} height={size} viewBox="0 0 12 12" fill="none" aria-hidden="true" className="cdv-stage-svg">
        <circle cx="6" cy="6" r="5.5" fill="#15803D" />
        <path d="M8.6 4.2L5.1 7.7L3.4 6" stroke="#FFFFFF" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" />
      </svg>
    );
  }
  if (state === 'WAITING_APPROVAL') {
    return (
      <svg width={size} height={size} viewBox="0 0 12 12" fill="none" aria-hidden="true" className="cdv-stage-svg">
        <circle cx="6" cy="6" r="4.9" stroke="#B45309" strokeWidth="1.4" />
        <path d="M6 3.2V6L7.9 7.3" stroke="#B45309" strokeWidth="1.4" strokeLinecap="round" strokeLinejoin="round" />
      </svg>
    );
  }
  if (state === 'IN_PROGRESS') {
    return (
      <svg width={size} height={size} viewBox="0 0 12 12" fill="none" aria-hidden="true" className="cdv-stage-svg">
        <circle cx="6" cy="6" r="4.9" stroke="#1D4ED8" strokeWidth="1.4" />
        <path d="M6 1.8A4.2 4.2 0 0 1 6 10.2V1.8Z" fill="#1D4ED8" />
      </svg>
    );
  }
  if (state === 'NEEDS_CHANGES') {
    return (
      <svg width={size} height={size} viewBox="0 0 12 12" fill="none" aria-hidden="true" className="cdv-stage-svg">
        <circle cx="6" cy="6" r="5.5" fill="#DC2626" />
        <path d="M4.2 4.2L7.8 7.8M7.8 4.2L4.2 7.8" stroke="#FFFFFF" strokeWidth="1.6" strokeLinecap="round" />
      </svg>
    );
  }
  return (
    <svg width={size} height={size} viewBox="0 0 12 12" fill="none" aria-hidden="true" className="cdv-stage-svg">
      <circle cx="6" cy="6" r="4.9" stroke="#94A3B8" strokeWidth="1.4" strokeDasharray="2 1.6" />
    </svg>
  );
}

function appDisplayNo(a: any, d?: any): string {
  return (
    a?.application_number ||
    a?.applicationNumber ||
    d?.applicationNumber ||
    d?.fapNumber ||
    a?.fap_number ||
    a?.fapNumber ||
    a?.id ||
    '—'
  );
}

function buildStageItems(a: any, d?: any): {code: string; name: string; state: StageStepState}[] {
  const wfStages: any[] = d?.workflow?.stages || [];
  if (wfStages.length > 0) {
    const progress: any[] = d?.stageProgress || [];
    const currentRounds: any[] = d?.approval?.current || [];
    const listStages: any[] = a?.stages || [];
    const docChecks: any[] = d?.documentChecks || [];
    const appNotStarted = String(d?.status || a?.status || '').toUpperCase() === 'NOT_STARTED';

    return wfStages.map(ws => {
      const sp = progress.find(p => p.stage === ws.code);
      const round = currentRounds.find(c => c.scope === 'STAGE' && c.stageCode === ws.code);
      const listStage = listStages.find(ls => ls.code === ws.code);
      const hasDocs = docChecks.some(
        chk => chk.stageCode === ws.code && ((chk.files || []).length > 0 || (chk.approvalStatus && chk.approvalStatus !== 'NOT_STARTED')),
      );

      let state: StageStepState = 'NOT_STARTED';
      if (sp?.completed || (round?.steps?.length > 0 && round.steps.every((s: any) => s.status === 'APPROVED'))) {
        state = 'APPROVED';
      } else if (round?.steps?.some((s: any) => s.status === 'REJECTED' && !s.reopened)) {
        state = 'NEEDS_CHANGES';
      } else if (sp?.submitted || round?.steps?.some((s: any) => s.status === 'PENDING' || s.status === 'WAITING')) {
        state = 'WAITING_APPROVAL';
      } else if (
        !appNotStarted &&
        (listStage?.status === 'IN_PROGRESS' || hasDocs || d?.stage === ws.code)
      ) {
        state = 'IN_PROGRESS';
      }

      return {
        code: ws.code,
        name: cleanStageName(ws.name || ws.code) || ws.code,
        state,
      };
    });
  }

  const fallbackStages: any[] = a?.stages || [];
  return fallbackStages.map(ls => ({
    code: ls.code,
    name: cleanStageName(ls.name || ls.code) || ls.code,
    state: (ls.status as StageStepState) || 'NOT_STARTED',
  }));
}

function buildStageSummaryLine(a: any, d?: any): string {
  const st = statusMeta(a);
  const rawStage = d?.stageName || a?.stage_name || a?.stageName || a?.stage || '';
  const stageClean = cleanStageName(rawStage);
  const stageWithWord =
    stageClean.toUpperCase() === 'FAP' ? 'FAP stage' : stageClean || 'FAP stage';

  if (st.isApproved) {
    const logs: any[] = d?.approvalLogs || [];
    const lastApproved = [...logs].reverse().find(l => String(l.action || '').toUpperCase() === 'APPROVED');
    const dt = formatShortDate(lastApproved?.actionTimestamp || a?.updated_at || a?.updatedAt || a?.created_at);
    const currentRounds: any[] = d?.approval?.current || [];
    const allSteps = currentRounds.flatMap(r => r.steps || []);
    const finalStep = allSteps[allSteps.length - 1];
    const byWho = finalStep?.authorityName || finalStep?.authority || '';
    return byWho ? `Approved ${dt} by ${byWho}` : `Approved ${dt}`;
  }

  if (st.tone === 'waiting') {
    const listWaiting = (a?.stages || []).find((s: any) => s.waiting)?.waiting;
    if (listWaiting) {
      const cleaned = String(listWaiting).replace(/,\s*level\s+\d+\s+of\s+\d+/i, '').replace(/^Waiting on\s+/i, 'waiting on ');
      return `${stageClean || 'Stage'}, ${cleaned}`;
    }
    const currentRounds: any[] = d?.approval?.current || [];
    const pendingStep = currentRounds
      .flatMap(r => r.steps || [])
      .find((s: any) => s.status === 'PENDING');
    if (pendingStep?.authorityName) {
      return `${stageClean || 'Stage'}, waiting on ${pendingStep.authorityName}`;
    }
    return `${stageClean || 'Stage'}, in approval`;
  }

  if (st.isRejected) {
    return `${stageClean || 'Stage'}, rejected`;
  }

  if (st.tone === 'muted') {
    return 'Not submitted';
  }

  const checks: any[] = d?.documentChecks || [];
  if (checks.length > 0) {
    const activeStageCode = d?.stage || a?.stage || '';
    const stageDocs = activeStageCode ? checks.filter(c => c.stageCode === activeStageCode) : [];
    const targetDocs = stageDocs.length > 0 ? stageDocs : checks;
    const uploaded = targetDocs.filter(c => (c.files || []).length > 0).length;
    return `${stageWithWord}, ${uploaded} of ${targetDocs.length} documents`;
  }

  if (Number(a?.total_docs || 0) > 0) {
    return `${stageWithWord}, ${Number(a?.approved_docs || 0)} of ${Number(a.total_docs)} documents`;
  }

  return stageWithWord;
}

function buildFinancingSummaryLine(a: any, d?: any): string {
  const parts: string[] = [];
  const methodCode = d?.proposal?.financingMethod || a?.financing_method;
  if (methodCode) {
    parts.push(label(methodCode));
  }

  const units: any[] = d?.proposal?.units || [];
  if (units.length > 0) {
    const totalQty = units.reduce((sum, u) => sum + (Number(u.quantity) || 1), 0);
    const names = [
      ...new Set(
        units
          .map(u => {
            const raw = u.unitType || u.assetName || u.unitCategory || '';
            return raw ? label(raw).toLowerCase() : '';
          })
          .filter(Boolean),
      ),
    ];
    const unitDesc = names.length === 1 ? ` ${names[0]}` : '';
    parts.push(`${totalQty} ${totalQty === 1 ? 'unit' : 'units'}${unitDesc}`);
  }

  const amt = getAppAmount(a, d);
  if (amt > 0) {
    parts.push(formatFullRp(amt));
  }

  if (parts.length > 0) return parts.join(', ');
  const created = a?.application_date || a?.created_at || a?.createdAt;
  return created ? `Created ${formatShortDate(created)}` : 'Financing application';
}

function docRowStatusMeta(chk: any): {label: string; tone: 'approved' | 'waiting' | 'ready' | 'rejected' | 'missing'} {
  const files: any[] = chk?.files || [];
  if (files.length === 0) return {label: 'Not uploaded', tone: 'missing'};
  const apStatus = String(chk?.approvalStatus || '').toUpperCase();
  const apState = String(chk?.approval?.state || '').toUpperCase();
  if (apStatus === 'APPROVED' || apState === 'APPROVED') {
    return {label: 'Approved', tone: 'approved'};
  }
  if (apStatus === 'REJECTED' || apState === 'REJECTED') {
    return {label: 'Rejected', tone: 'rejected'};
  }
  if (
    apStatus === 'IN_APPROVAL' ||
    apStatus === 'WAITING_COMPARISON' ||
    apState === 'IN_APPROVAL' ||
    apState === 'WAITING'
  ) {
    return {label: 'In approval', tone: 'waiting'};
  }
  return {label: 'Ready to submit', tone: 'ready'};
}

export interface CustomerDetailViewProps {
  customer: any;
  user: any;
  activities?: SystemActivity[];
  onBack: () => void;
  onOpenApplication: (id: string, tab?: number) => void;
  onStartNewApplication?: (customerId?: string) => void;
}

export function CustomerDetailView({
  customer,
  user,
  activities = [],
  onBack,
  onOpenApplication,
  onStartNewApplication,
}: CustomerDetailViewProps) {
  const master = useMasterData();
  const [subTab, setSubTab] = useState<'overview' | 'applications' | 'documents' | 'contacts' | 'activity'>('overview');
  const [popover, setPopover] = useState<'approved' | 'progress' | 'pic' | null>(null);
  const [detailsByAppId, setDetailsByAppId] = useState<Record<string, any>>({});
  const [appActivitiesMap, setAppActivitiesMap] = useState<Record<string, SystemActivity[]>>({});
  const [loadingDocs, setLoadingDocs] = useState(false);

  const [companyAppId, setCompanyAppId] = useState<string>('');
  const [companyMenuOpen, setCompanyMenuOpen] = useState(false);

  const [appTabFilter, setAppTabFilter] = useState<'ALL' | 'IN_PROGRESS' | 'APPROVED' | 'REJECTED'>('ALL');

  const [docAppId, setDocAppId] = useState<string>('');
  const [docMenuOpen, setDocMenuOpen] = useState(false);
  const [inspectViewer, setInspectViewer] = useState<{row: ChecklistRow; application: any} | null>(null);

  const kpiRef = useRef<HTMLDivElement>(null);
  const companyPickerRef = useRef<HTMLDivElement>(null);
  const docPickerRef = useRef<HTMLDivElement>(null);

  const apps: any[] = customer.custApps || [];
  const latestApp = apps[0] || null;
  const detailApp = latestApp ? detailsByAppId[latestApp.id] || null : null;

  useEffect(() => {
    setSubTab('overview');
    setPopover(null);
    setDetailsByAppId({});
    setAppActivitiesMap({});
    setCompanyAppId(latestApp?.id || '');
    setDocAppId(latestApp?.id || '');
    setCompanyMenuOpen(false);
    setDocMenuOpen(false);
    setAppTabFilter('ALL');
    setInspectViewer(null);

    if (!apps.length) return;
    let alive = true;
    setLoadingDocs(true);

    const canFetchAppActivity =
      hasAuthority(user, 'CRM_APPLICATION-ACTIVITY_VIEW') || hasAuthority(user, 'CRM_ACTIVITY_VIEW');

    // At most 3 applications are read at a time: a customer with many applications no longer sends all of its requests at once.
    const loadOne = async (a: any) => {
      const [detailRes, actRes] = await Promise.all([
        api(`/applications/${encodeURIComponent(a.id)}`).catch(() => null),
        canFetchAppActivity
          ? api(`/applications/${encodeURIComponent(a.id)}/activity`).catch(() => null)
          : Promise.resolve(null),
      ]);
      return {id: a.id, detail: detailRes, acts: Array.isArray(actRes) ? actRes : null};
    };
    const loaded: {id: string; detail: any; acts: SystemActivity[] | null}[] = [];
    let cursor = 0;
    const worker = async () => {
      while (alive && cursor < apps.length) loaded.push(await loadOne(apps[cursor++]));
    };
    Promise.all(Array.from({length: Math.min(3, apps.length)}, worker))
      .then(() => loaded)
      .then(results => {
        if (!alive) return;
        const dMap: Record<string, any> = {};
        const aMap: Record<string, SystemActivity[]> = {};
        for (const r of results) {
          if (r.detail) dMap[r.id] = r.detail;
          if (r.acts) aMap[r.id] = r.acts;
        }
        setDetailsByAppId(dMap);
        setAppActivitiesMap(aMap);
      })
      .finally(() => {
        if (alive) setLoadingDocs(false);
      });

    return () => {
      alive = false;
    };
  }, [customer.groupKey]);

  useEffect(() => {
    if (!popover && !companyMenuOpen && !docMenuOpen) return;
    const onDocClick = (e: MouseEvent) => {
      const target = e.target as Node;
      if (popover && kpiRef.current && !kpiRef.current.contains(target)) {
        setPopover(null);
      }
      if (companyMenuOpen && companyPickerRef.current && !companyPickerRef.current.contains(target)) {
        setCompanyMenuOpen(false);
      }
      if (docMenuOpen && docPickerRef.current && !docPickerRef.current.contains(target)) {
        setDocMenuOpen(false);
      }
    };
    document.addEventListener('mousedown', onDocClick);
    return () => document.removeEventListener('mousedown', onDocClick);
  }, [popover, companyMenuOpen, docMenuOpen]);

  const {approvedApps, inProgressApps, rejectedApps, totalApprovedAmt, totalInProgressAmt} = useMemo(() => {
    const approved: any[] = [];
    const progress: any[] = [];
    const rejected: any[] = [];
    let appAmt = 0;
    let progAmt = 0;
    for (const a of apps) {
      const m = statusMeta(a);
      const amt = getAppAmount(a, detailsByAppId[a.id]);
      if (m.isApproved) {
        approved.push(a);
        appAmt += amt;
      } else if (m.isRejected) {
        rejected.push(a);
      } else if (m.isInProgress) {
        progress.push(a);
        progAmt += amt;
      }
    }
    return {
      approvedApps: approved,
      inProgressApps: progress,
      rejectedApps: rejected,
      totalApprovedAmt: appAmt,
      totalInProgressAmt: progAmt,
    };
  }, [apps, detailsByAppId]);

  const picEntries = useMemo(() => {
    const map = new Map<string, {name: string; branch: string; apps: any[]}>();
    for (const a of apps) {
      const d = detailsByAppId[a.id];
      const name =
        a.mktPicName ||
        a.mkt_pic_name ||
        d?.mktPicName ||
        d?.mktPic?.name ||
        '';
      if (!name) continue;
      const code = a.branchCode || a.branch_code || d?.branchCode;
      const branch = code ? branchName(master, code) : customer.branch || '—';
      const existing = map.get(name);
      if (existing) {
        existing.apps.push(a);
      } else {
        map.set(name, {name, branch, apps: [a]});
      }
    }
    return [...map.values()];
  }, [apps, detailsByAppId, customer.branch, master]);

  const headerLocationText = useMemo(() => {
    const src = detailApp || latestApp || customer;
    const cityRaw = src?.city || customer?.city;
    const provRaw = src?.province || customer?.province;
    const cityItem = cityRaw
      ? (master?.city || []).find((x: any) => String(x.value) === String(cityRaw) || x.name === cityRaw)
      : null;
    const provItem = provRaw
      ? (master?.province || []).find((x: any) => String(x.value) === String(provRaw) || x.name === provRaw)
      : null;
    const cityName = cityItem ? normalizeWilayahInput(cityItem.name) : '';
    const provName = provItem ? normalizeWilayahInput(provItem.name) : '';
    if (cityName && provName) return `${cityName}, ${provName}`;
    if (cityName || provName) return cityName || provName;
    const fallbackAddr =
      detailApp?.companyAddress ||
      detailApp?.companyFullAddress ||
      latestApp?.company_address ||
      customer?.companyAddress ||
      '';
    return String(fallbackAddr || '').trim();
  }, [detailApp, latestApp, customer, master]);

  const companyFieldsFor = (appId: string) => {
    const d = detailsByAppId[appId];
    const rowApp = apps.find(x => x.id === appId);
    const src = d ? [d, d.customer, rowApp] : [rowApp, customer];
    const pick = (...getters: ((s: any) => any)[]) => {
      for (const s of src) {
        if (!s) continue;
        for (const g of getters) {
          const v = g(s);
          if (v !== null && v !== undefined && String(v).trim() !== '') return String(v).trim();
        }
      }
      return '';
    };
    return {
      legalName: pick(s => s.companyName, s => s.company_name) || customer.companyName || '—',
      business:
        pick(
          s => s.mainBusiness,
          s => s.main_business,
          s => (s.industrySegment ? label(s.industrySegment) : ''),
          s => (s.industry_segment ? label(s.industry_segment) : ''),
          s => (s.businessRole ? label(s.businessRole) : ''),
        ) || '—',
      customerType:
        pick(
          s => (s.companyType ? label(s.companyType) : ''),
          s => (s.company_type ? label(s.company_type) : ''),
        ) ||
        customer.typeLabel ||
        '—',
      address:
        pick(
          s => s.companyAddress,
          s => s.companyFullAddress,
          s => s.company_address,
          s => s.company_full_address,
          s => s.address,
        ) || '—',
      phone: pick(s => s.phoneFax, s => s.phone_fax, s => s.companyPhone, s => s.phone) || '—',
      website: pick(s => s.website) || '—',
    };
  };

  const activeCompanyAppId = companyAppId || latestApp?.id || '';
  const selectedCompanyFields = companyFieldsFor(activeCompanyAppId);

  const {changedFieldKeys, differingAppIds} = useMemo(() => {
    const keys = ['legalName', 'business', 'customerType', 'address', 'phone', 'website'] as const;
    const changed = new Set<string>();
    const diffApps = new Set<string>();
    if (apps.length < 2) return {changedFieldKeys: changed, differingAppIds: diffApps};

    const entries = apps.map(a => ({id: a.id, fields: companyFieldsFor(a.id)}));
    for (const k of keys) {
      const vals = new Set(entries.map(e => e.fields[k]));
      if (vals.size > 1) changed.add(k);
    }

    if (changed.size > 0) {
      const sigOf = (f: ReturnType<typeof companyFieldsFor>) => keys.map(k => f[k]).join('||');
      const sigCounts = new Map<string, number>();
      for (const e of entries) {
        const s = sigOf(e.fields);
        sigCounts.set(s, (sigCounts.get(s) || 0) + 1);
      }
      let modeSig = '';
      let modeMax = 0;
      for (const [s, cnt] of sigCounts.entries()) {
        if (cnt > modeMax) {
          modeMax = cnt;
          modeSig = s;
        }
      }
      if (modeMax >= 2) {
        for (const e of entries) {
          if (sigOf(e.fields) !== modeSig) diffApps.add(e.id);
        }
      } else {
        const baseSig = sigOf(companyFieldsFor(activeCompanyAppId));
        for (const e of entries) {
          if (sigOf(e.fields) !== baseSig) diffApps.add(e.id);
        }
      }
    }

    return {changedFieldKeys: changed, differingAppIds: diffApps};
  }, [apps, detailsByAppId, activeCompanyAppId]);

  const activeCompanyApp = apps.find(a => a.id === activeCompanyAppId) || latestApp;
  const activeCompanyAppIdx = apps.findIndex(a => a.id === activeCompanyAppId);

  const companyAppOptionSub = (a: any, forTrigger: boolean, idx: number) => {
    const d = detailsByAppId[a.id];
    const st = statusMeta(a);
    const dt = a.application_date || a.created_at || a.createdAt;
    if (forTrigger && idx === 0) {
      return dt ? `Latest, ${formatShortDate(dt)}` : 'Latest';
    }
    if (st.isApproved) {
      const logs: any[] = d?.approvalLogs || [];
      const lastApproved = [...logs].reverse().find(l => String(l.action || '').toUpperCase() === 'APPROVED');
      const appDt = lastApproved?.actionTimestamp || a.updated_at || dt;
      return appDt ? `Approved, ${formatShortDate(appDt)}` : 'Approved';
    }
    const rawStage = d?.stageName || a.stage_name || a.stageName || a.stage || '';
    const stageClean = cleanStageName(rawStage);
    const stageLabel = stageClean.toUpperCase() === 'FAP' ? 'FAP stage' : stageClean;
    return stageLabel ? `${st.label}, ${stageLabel}` : st.label;
  };

  /* ----- Applications Tab Filtered List ----- */
  const filteredTabApps = useMemo(() => {
    if (appTabFilter === 'APPROVED') return approvedApps;
    if (appTabFilter === 'IN_PROGRESS') return inProgressApps;
    if (appTabFilter === 'REJECTED') return rejectedApps;
    return apps;
  }, [apps, approvedApps, inProgressApps, rejectedApps, appTabFilter]);

  /* ----- Documents Tab Selected Application ----- */
  const activeDocAppId = docAppId || latestApp?.id || '';
  const selectedDocApp = apps.find(a => a.id === activeDocAppId) || latestApp;
  const selectedDocDetail = selectedDocApp ? detailsByAppId[selectedDocApp.id] : null;
  const selectedDocChecks: any[] = selectedDocDetail?.documentChecks || [];

  /* ----- Contacts Tab: Owners & Board + Company Contact (PIC) ----- */
  const ownersAndBoard = useMemo(() => {
    // 1. Prefer the newest deed approved by Legal with stakeholders
    for (const a of apps) {
      const d = detailsByAppId[a.id];
      if (!d) continue;
      const deeds: any[] = d.legal?.deeds || [];
      const approvedDeeds = deeds
        .filter(
          deed =>
            (String(deed.approval?.status || deed.approvalStatus || '').toUpperCase() === 'APPROVED') &&
            Array.isArray(deed.stakeholders) &&
            deed.stakeholders.length > 0,
        )
        .sort((x, y) => String(y.deedDate || '').localeCompare(String(x.deedDate || '')));
      if (approvedDeeds.length > 0) {
        return {
          app: a,
          detail: d,
          deed: approvedDeeds[0],
          isApprovedByLegal: true,
          stakeholders: approvedDeeds[0].stakeholders as any[],
        };
      }
    }
    // 2. Fallback to latest deed with stakeholders across applications
    for (const a of apps) {
      const d = detailsByAppId[a.id];
      if (!d) continue;
      const synced = deriveDeedSync(d.legal, d);
      if (synced.latestStakeholders.length > 0) {
        const isApproved =
          String(synced.latestDeed?.approval?.status || synced.latestDeed?.approvalStatus || '').toUpperCase() ===
          'APPROVED';
        return {
          app: a,
          detail: d,
          deed: synced.latestDeed,
          isApprovedByLegal: isApproved,
          stakeholders: synced.latestStakeholders,
        };
      }
    }
    return {app: latestApp, detail: detailApp, deed: null, isApprovedByLegal: false, stakeholders: [] as any[]};
  }, [apps, detailsByAppId, latestApp, detailApp]);

  const primaryContactInfo = useMemo(() => {
    for (let i = 0; i < apps.length; i++) {
      const a = apps[i];
      const pic = detailsByAppId[a.id]?.pic;
      if (pic && String(pic.picName || '').trim()) {
        return {
          pic,
          appNo: appDisplayNo(a, detailsByAppId[a.id]),
          isLatest: i === 0,
        };
      }
    }
    return null;
  }, [apps, detailsByAppId]);

  /* ----- Activity Tab: Merged & Grouped by Date ----- */
  const groupedActivities = useMemo(() => {
    const appIdSet = new Set(apps.map(a => a.id));
    const appById = new Map(apps.map(a => [a.id, a]));

    type TimelineItem = {
      id: string;
      ts: number;
      title: string;
      subtitle: string;
      timeStr: string;
      dateKey: string;
      kind: 'approved' | 'rejected' | 'upload' | 'plus';
    };

    const rawItems: TimelineItem[] = [];
    const seenIds = new Set<string>();

    const toDateKey = (d: Date) =>
      `${d.getDate()} ${['JAN', 'FEB', 'MAR', 'APR', 'MAY', 'JUN', 'JUL', 'AUG', 'SEP', 'OCT', 'NOV', 'DEC'][d.getMonth()]} ${d.getFullYear()}`;
    const toTimeStr = (d: Date) =>
      `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;

    const classifyKind = (actionType: string, title: string): TimelineItem['kind'] => {
      const upper = `${actionType} ${title}`.toUpperCase();
      if (upper.includes('REJECT') || upper.includes('RETURN')) return 'rejected';
      if (upper.includes('APPROV') || upper.includes('VERIF')) return 'approved';
      if (upper.includes('UPLOAD') || upper.includes('SCAN') || upper.includes('FILE')) return 'upload';
      return 'plus';
    };

    const allFetchedActs: SystemActivity[] = [
      ...Object.values(appActivitiesMap).flat(),
      ...activities.filter(act => appIdSet.has(act.applicationId)),
    ];

    for (const act of allFetchedActs) {
      if (!act?.id || seenIds.has(act.id)) continue;
      seenIds.add(act.id);
      const d = new Date(act.timestamp);
      if (isNaN(d.getTime())) continue;
      const a = appById.get(act.applicationId);
      const dispNo = a ? appDisplayNo(a, detailsByAppId[a.id]) : act.applicationNumber || '';
      const subParts: string[] = [];
      if (act.actionBy) subParts.push(`by ${act.actionBy}`);
      if (dispNo && !String(act.title || '').includes(dispNo)) subParts.push(dispNo);
      if (act.details && subParts.length < 2) {
        const cleanDetail = String(act.details).replace(/\s+/g, ' ').trim();
        if (cleanDetail && cleanDetail.length <= 90) subParts.push(cleanDetail);
      }

      rawItems.push({
        id: act.id,
        ts: d.getTime(),
        title: act.title || act.actionType || 'Activity',
        subtitle: subParts.join(', ') || act.section || '',
        timeStr: toTimeStr(d),
        dateKey: toDateKey(d),
        kind: classifyKind(act.actionType || '', act.title || ''),
      });
    }

    // Fallback to approvalLogs + application creation events when activity feed has no rows
    if (rawItems.length === 0) {
      for (const a of apps) {
        const det = detailsByAppId[a.id];
        const dispNo = appDisplayNo(a, det);
        for (const log of det?.approvalLogs || []) {
          const d = new Date(log.actionTimestamp);
          if (isNaN(d.getTime())) continue;
          const actUpper = String(log.action || '').toUpperCase();
          rawItems.push({
            id: `ap-${a.id}-${log.id}`,
            ts: d.getTime(),
            title: `${dispNo} ${actUpper === 'APPROVED' ? 'approved' : actUpper === 'REJECTED' ? 'rejected' : log.action}`,
            subtitle: [log.step, log.actionBy ? `by ${log.actionBy}` : ''].filter(Boolean).join(', '),
            timeStr: toTimeStr(d),
            dateKey: toDateKey(d),
            kind: actUpper === 'REJECTED' ? 'rejected' : 'approved',
          });
        }
        const cRaw = a.created_at || a.createdAt || a.application_date;
        if (cRaw) {
          const d = new Date(cRaw);
          if (!isNaN(d.getTime())) {
            rawItems.push({
              id: `create-${a.id}`,
              ts: d.getTime(),
              title: `Application ${dispNo} created`,
              subtitle: det?.createdBy
                ? `by ${det.createdBy}`
                : `Branch ${a.branch_code ? branchName(master, a.branch_code) : customer.branch}`,
              timeStr: toTimeStr(d),
              dateKey: toDateKey(d),
              kind: 'plus',
            });
          }
        }
      }
    }

    rawItems.sort((x, y) => y.ts - x.ts);

    const groups: {dateKey: string; items: TimelineItem[]}[] = [];
    for (const item of rawItems) {
      const last = groups[groups.length - 1];
      if (last && last.dateKey === item.dateKey) {
        last.items.push(item);
      } else {
        groups.push({dateKey: item.dateKey, items: [item]});
      }
    }
    return groups;
  }, [apps, appActivitiesMap, activities, detailsByAppId, customer.branch, master]);

  const segClass = segmentBadgeClass(customer.typeLabel);
  const subtitleParts = [
    customer.nib ? `NIB ${customer.nib}` : 'NIB —',
    customer.npwp ? `NPWP ${formatNpwpDisplay(customer.npwp)}` : '',
    headerLocationText,
    customer.createdTs > 0 ? `Customer since ${formatShortDate(customer.createdTs)}` : '',
  ].filter(Boolean);

  const primaryPic = picEntries[0] || null;
  const canOpenStakeholders = hasAuthority(user, 'CRM_STAKEHOLDER_VIEW');
  const canOpenLegal = hasAuthority(user, 'CRM_LEGAL_VIEW');

  return (
    <div className="cdv-wrap">
      {/* Breadcrumb */}
      <div className="cdv-breadcrumb">
        <button type="button" className="cdv-crumb-link" onClick={onBack}>
          Customers
        </button>
        <ChevronRight size={12} strokeWidth={1.8} className="cdv-crumb-sep" />
        <span className="cdv-crumb-current">{customer.companyName}</span>
      </div>

      {/* Header */}
      <div className="cdv-header">
        <div className="cdv-header-left">
          <span className="cdv-logo-box">
            <LayoutGrid size={20} strokeWidth={1.7} />
          </span>
          <div className="cdv-header-meta">
            <div className="cdv-title-row">
              <h2 className="cdv-title">{customer.companyName}</h2>
              {customer.typeLabel && (
                <span className={`cust-seg-badge cdv-seg-badge ${segClass}`}>{customer.typeLabel}</span>
              )}
            </div>
            <p className="cdv-subtitle">{subtitleParts.join(', ')}</p>
          </div>
        </div>

        {hasAuthority(user, 'CRM_APPLICATION_CREATE') && onStartNewApplication && (
          <button type="button" className="cdv-new-btn" onClick={() => onStartNewApplication(customer.primaryId)}>
            <Plus size={14} strokeWidth={2.2} />
            <span>New application</span>
          </button>
        )}
      </div>

      {/* 4 KPI Cards */}
      <div className="cdv-kpi-grid" ref={kpiRef}>
        <div className="cdv-kpi-card">
          <div className="cdv-kpi-label">Applications</div>
          <div className="cdv-kpi-value-row">
            <span className="cdv-kpi-value">{apps.length}</span>
            <span className="cdv-kpi-sub">
              {approvedApps.length} approved, {inProgressApps.length} in progress
            </span>
          </div>
        </div>

        <div
          className={`cdv-kpi-card is-clickable ${popover === 'approved' ? 'is-open' : ''}`}
          onClick={() => setPopover(p => (p === 'approved' ? null : 'approved'))}
        >
          <div className="cdv-kpi-label">Total approved</div>
          <div className="cdv-kpi-value-row">
            <span className="cdv-kpi-value">{formatCompactRp(totalApprovedAmt)}</span>
            <span className="cdv-kpi-link">
              from {approvedApps.length} application{approvedApps.length !== 1 ? 's' : ''} ›
            </span>
          </div>

          {popover === 'approved' && (
            <div className="cdv-popover" onClick={e => e.stopPropagation()}>
              <div className="cdv-popover-title">APPROVED APPLICATIONS</div>
              {approvedApps.length > 0 ? (
                <>
                  <div className="cdv-popover-list">
                    {approvedApps.map(a => {
                      const d = detailsByAppId[a.id];
                      const appNo = appDisplayNo(a, d);
                      const dt = a.updated_at || a.updatedAt || a.created_at || a.createdAt;
                      return (
                        <div
                          key={a.id}
                          className="cdv-popover-row"
                          onClick={() => onOpenApplication(a.application_number || a.id)}
                        >
                          <div className="cdv-popover-left">
                            <span className="cdv-pop-approved-icon">
                              <Check size={10} strokeWidth={3} />
                            </span>
                            <div>
                              <div className="cdv-popover-app">{appNo}</div>
                              <div className="cdv-popover-sub">
                                {dt ? `Approved ${formatShortDate(dt)}` : 'Approved'}
                              </div>
                            </div>
                          </div>
                          <span className="cdv-popover-amt">{formatFullRp(getAppAmount(a, d))}</span>
                        </div>
                      );
                    })}
                  </div>
                  <div className="cdv-popover-total">
                    <span>Total</span>
                    <span>{formatFullRp(totalApprovedAmt)}</span>
                  </div>
                </>
              ) : (
                <div className="cdv-popover-sub">No approved applications yet.</div>
              )}
            </div>
          )}
        </div>

        <div
          className={`cdv-kpi-card is-clickable ${popover === 'progress' ? 'is-open' : ''}`}
          onClick={() => setPopover(p => (p === 'progress' ? null : 'progress'))}
        >
          <div className="cdv-kpi-label">In progress</div>
          <div className="cdv-kpi-value-row">
            <span className="cdv-kpi-value">{formatCompactRp(totalInProgressAmt)}</span>
            <span className="cdv-kpi-link">
              from {inProgressApps.length} application{inProgressApps.length !== 1 ? 's' : ''} ›
            </span>
          </div>

          {popover === 'progress' && (
            <div className="cdv-popover" onClick={e => e.stopPropagation()}>
              <div className="cdv-popover-title">APPLICATIONS IN PROGRESS</div>
              {inProgressApps.length > 0 ? (
                <>
                  <div className="cdv-popover-list">
                    {inProgressApps.map(a => {
                      const d = detailsByAppId[a.id];
                      const appNo = appDisplayNo(a, d);
                      return (
                        <div
                          key={a.id}
                          className="cdv-popover-row"
                          onClick={() => onOpenApplication(a.application_number || a.id)}
                        >
                          <div className="cdv-popover-left">
                            <span className="cdv-pop-progress-icon">
                              <StageStepIcon state="IN_PROGRESS" size={13} />
                            </span>
                            <div>
                              <div className="cdv-popover-app">{appNo}</div>
                              <div className="cdv-popover-sub">{buildStageSummaryLine(a, d)}</div>
                            </div>
                          </div>
                          <span className="cdv-popover-amt">{formatFullRp(getAppAmount(a, d))}</span>
                        </div>
                      );
                    })}
                  </div>
                  <div className="cdv-popover-total">
                    <span>Total</span>
                    <span>{formatFullRp(totalInProgressAmt)}</span>
                  </div>
                </>
              ) : (
                <div className="cdv-popover-sub">No applications in progress.</div>
              )}
            </div>
          )}
        </div>

        <div
          className={`cdv-kpi-card ${picEntries.length > 1 ? 'is-clickable' : ''} ${popover === 'pic' ? 'is-open' : ''}`}
          onClick={() => {
            if (picEntries.length > 1) setPopover(p => (p === 'pic' ? null : 'pic'));
          }}
        >
          <div className="cdv-kpi-label">PIC Marketing</div>
          <div className="cdv-kpi-value-row">
            <span className="cdv-kpi-value">{primaryPic ? primaryPic.name : '—'}</span>
            {picEntries.length > 1 ? (
              <span className="cdv-kpi-link">
                +{picEntries.length - 1} more, Branch {primaryPic?.branch || customer.branch} ›
              </span>
            ) : (
              <span className="cdv-kpi-sub">Branch {primaryPic?.branch || customer.branch}</span>
            )}
          </div>

          {popover === 'pic' && picEntries.length > 1 && (
            <div className="cdv-popover cdv-popover-right" onClick={e => e.stopPropagation()}>
              <div className="cdv-popover-title">PIC MARKETING ({picEntries.length})</div>
              <div className="cdv-popover-list">
                {picEntries.map(pic => (
                  <div
                    key={pic.name}
                    className="cdv-popover-row"
                    onClick={() => {
                      const target = pic.apps[0];
                      if (target) onOpenApplication(target.application_number || target.id);
                    }}
                  >
                    <div className="cdv-popover-left">
                      <span className="cdv-avatar-sm">{initialsOf(pic.name)}</span>
                      <div>
                        <div className="cdv-popover-app">{pic.name}</div>
                        <div className="cdv-popover-sub">
                          Branch {pic.branch}, {pic.apps.length} application{pic.apps.length !== 1 ? 's' : ''}
                        </div>
                      </div>
                    </div>
                    <ChevronRight size={14} color="#94a3b8" />
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>
      </div>

      {/* Sub-tabs */}
      <div className="cdv-tabs" role="tablist">
        {(
          [
            ['overview', 'Overview'],
            ['applications', 'Applications'],
            ['documents', 'Documents'],
            ['contacts', 'Contacts'],
            ['activity', 'Activity'],
          ] as const
        ).map(([key, lbl]) => (
          <button
            key={key}
            type="button"
            role="tab"
            aria-selected={subTab === key}
            className={`cdv-tab-btn ${subTab === key ? 'is-active' : ''}`}
            onClick={() => setSubTab(key)}
          >
            {lbl}
          </button>
        ))}
      </div>

      {/* ===== TAB 1: OVERVIEW ===== */}
      {subTab === 'overview' && (
        <div className="cdv-overview-grid">
          <div className="cdv-card cdv-overview-apps-card">
            <div className="cdv-card-head cdv-card-head-bordered">
              <div className="cdv-card-title-group">
                <h3 className="cdv-card-title">Applications</h3>
                <span className="cdv-card-count">{apps.length}</span>
              </div>
              <button type="button" className="cdv-link-btn" onClick={() => setSubTab('applications')}>
                Open Applications tab ›
              </button>
            </div>

            <div className="cdv-app-rows">
              {apps.map(a => {
                const d = detailsByAppId[a.id];
                const appNo = appDisplayNo(a, d);
                const stages = buildStageItems(a, d);
                const stageLine = buildStageSummaryLine(a, d);
                const finLine = buildFinancingSummaryLine(a, d);

                return (
                  <div
                    key={a.id}
                    className="cdv-app-row-item"
                    onClick={() => onOpenApplication(a.application_number || a.id)}
                  >
                    <div className="cdv-app-row-left">
                      <div className="cdv-app-row-top">
                        <strong className="cdv-app-no">{appNo}</strong>
                      </div>
                      <div className="cdv-app-row-fin">{finLine}</div>
                    </div>

                    <div className="cdv-app-row-right-wrap">
                      <div className="cdv-app-right">
                        {stages.length > 0 && (
                          <div className="cdv-stage-stepper">
                            {stages.map((stg, idx) => (
                              <span key={stg.code} className="cdv-stage-step-wrap">
                                {idx > 0 && <ChevronRight size={11} className="cdv-stage-sep" />}
                                <span className="cdv-stage-step">
                                  <StageStepIcon state={stg.state} />
                                  <span>{stg.name}</span>
                                </span>
                              </span>
                            ))}
                          </div>
                        )}
                        <div className="cdv-app-stage-sub">{stageLine}</div>
                      </div>
                      <ChevronRight size={14} className="cdv-row-chevron" />
                    </div>
                  </div>
                );
              })}
              {apps.length === 0 && <div className="cdv-empty-inline">No applications yet.</div>}
            </div>
          </div>

          <div className="cdv-card cdv-company-card">
            <div className="cdv-card-head" style={{marginBottom: 14}}>
              <h3 className="cdv-card-title">Company details</h3>
            </div>

            {apps.length > 0 && activeCompanyApp && (
              <div className="cdv-as-written" ref={companyPickerRef}>
                <span className="cdv-as-written-lbl">As written in</span>
                <div className="cdv-custom-picker-wrap">
                  <button
                    type="button"
                    className={`cdv-picker-trigger ${companyMenuOpen ? 'is-open' : ''}`}
                    onClick={() => setCompanyMenuOpen(o => !o)}
                    aria-haspopup="listbox"
                    aria-expanded={companyMenuOpen}
                  >
                    <span className="cdv-picker-trigger-text">
                      <b className="cdv-picker-app">
                        {appDisplayNo(activeCompanyApp, detailsByAppId[activeCompanyApp.id])}
                      </b>
                      <span className="cdv-picker-meta">
                        {companyAppOptionSub(activeCompanyApp, true, Math.max(0, activeCompanyAppIdx))}
                      </span>
                    </span>
                    <ChevronDown size={14} className="cdv-picker-chevron" />
                  </button>

                  {companyMenuOpen && (
                    <div className="cdv-picker-menu cdv-company-picker-menu" role="listbox">
                      {apps.map((a, idx) => {
                        const selected = a.id === activeCompanyAppId;
                        const appNo = appDisplayNo(a, detailsByAppId[a.id]);
                        const hasDiff = differingAppIds.has(a.id);
                        return (
                          <button
                            key={a.id}
                            type="button"
                            role="option"
                            aria-selected={selected}
                            className={`cdv-picker-option ${selected ? 'is-selected' : ''}`}
                            onClick={() => {
                              setCompanyAppId(a.id);
                              setCompanyMenuOpen(false);
                            }}
                          >
                            <div className="cdv-picker-opt-left">
                              <div className="cdv-picker-opt-title">{appNo}</div>
                              <div className="cdv-picker-opt-sub">{companyAppOptionSub(a, false, idx)}</div>
                            </div>
                            {hasDiff && <span className="cdv-differs-tag">differs</span>}
                          </button>
                        );
                      })}
                    </div>
                  )}
                </div>
              </div>
            )}

            <dl className="cdv-dl">
              <dt>Legal name</dt>
              <dd className="cdv-dd-row">
                <span>{selectedCompanyFields.legalName}</span>
                {changedFieldKeys.has('legalName') && <span className="cdv-changed-pill">Changed</span>}
              </dd>

              <dt>Business</dt>
              <dd className="cdv-dd-row">
                <span>{selectedCompanyFields.business}</span>
                {changedFieldKeys.has('business') && <span className="cdv-changed-pill">Changed</span>}
              </dd>

              <dt>Category</dt>
              <dd className="cdv-dd-row">
                <span>{selectedCompanyFields.customerType}</span>
                {changedFieldKeys.has('customerType') && <span className="cdv-changed-pill">Changed</span>}
              </dd>

              <dt>Address</dt>
              <dd className="cdv-dd-row">
                <span>{selectedCompanyFields.address}</span>
                {changedFieldKeys.has('address') && <span className="cdv-changed-pill">Changed</span>}
              </dd>

              <dt>Phone</dt>
              <dd className="cdv-dd-row">
                <span>{selectedCompanyFields.phone}</span>
                {changedFieldKeys.has('phone') && <span className="cdv-changed-pill">Changed</span>}
              </dd>

              <dt>Website</dt>
              <dd className="cdv-dd-row">
                <span>{selectedCompanyFields.website}</span>
                {changedFieldKeys.has('website') && <span className="cdv-changed-pill">Changed</span>}
              </dd>
            </dl>

            {changedFieldKeys.size > 0 && (
              <div className="cdv-diff-note">
                {changedFieldKeys.size} field{changedFieldKeys.size !== 1 ? 's' : ''} differ between applications
              </div>
            )}
          </div>
        </div>
      )}

      {/* ===== TAB 2: APPLICATIONS ===== */}
      {subTab === 'applications' && (
        <div className="cdv-card cdv-tab-panel-card">
          <div className="cdv-card-head" style={{marginBottom: 18}}>
            <div className="cdv-card-title-group">
              <h3 className="cdv-card-title">Applications</h3>
              <span className="cdv-card-count">{apps.length}</span>
            </div>

            <div className="cdv-app-filter-pills" role="tablist" aria-label="Filter applications">
              <button
                type="button"
                className={`cdv-app-filter-pill ${appTabFilter === 'ALL' ? 'is-active' : ''}`}
                onClick={() => setAppTabFilter('ALL')}
              >
                All {apps.length}
              </button>
              <button
                type="button"
                className={`cdv-app-filter-pill ${appTabFilter === 'IN_PROGRESS' ? 'is-active' : ''}`}
                onClick={() => setAppTabFilter('IN_PROGRESS')}
              >
                In progress {inProgressApps.length}
              </button>
              <button
                type="button"
                className={`cdv-app-filter-pill ${appTabFilter === 'APPROVED' ? 'is-active' : ''}`}
                onClick={() => setAppTabFilter('APPROVED')}
              >
                Approved {approvedApps.length}
              </button>
              {rejectedApps.length > 0 && (
                <button
                  type="button"
                  className={`cdv-app-filter-pill ${appTabFilter === 'REJECTED' ? 'is-active' : ''}`}
                  onClick={() => setAppTabFilter('REJECTED')}
                >
                  Rejected {rejectedApps.length}
                </button>
              )}
            </div>
          </div>

          <div className="cdv-apps-tab-list">
            {filteredTabApps.map(a => {
              const d = detailsByAppId[a.id];
              const appNo = appDisplayNo(a, d);
              const stages = buildStageItems(a, d);
              const stageLine = buildStageSummaryLine(a, d);
              const finLine = buildFinancingSummaryLine(a, d);
              const created = a.application_date || a.created_at || a.createdAt;
              const createdBy = d?.createdBy || '';

              return (
                <div
                  key={a.id}
                  className="cdv-app-full-card"
                  onClick={() => onOpenApplication(a.application_number || a.id)}
                >
                  <div className="cdv-app-full-left">
                    <div className="cdv-app-row-top">
                      <strong className="cdv-app-no-lg">{appNo}</strong>
                    </div>
                    <div className="cdv-app-full-fin">{finLine}</div>
                    <div className="cdv-app-full-created">
                      {created ? `Created ${formatShortDate(created)}` : 'Created'}
                      {createdBy ? ` by ${createdBy}` : ''}
                    </div>
                  </div>

                  <div className="cdv-app-full-right">
                    <div className="cdv-app-full-stage-col">
                      {stages.length > 0 && (
                        <div className="cdv-stage-stepper">
                          {stages.map((stg, idx) => (
                            <span key={stg.code} className="cdv-stage-step-wrap">
                              {idx > 0 && <ChevronRight size={11} className="cdv-stage-sep" />}
                              <span className="cdv-stage-step">
                                <StageStepIcon state={stg.state} />
                                <span>{stg.name}</span>
                              </span>
                            </span>
                          ))}
                        </div>
                      )}
                      <div className="cdv-app-stage-sub">{stageLine}</div>
                    </div>
                    <button
                      type="button"
                      className="cdv-open-app-inline"
                      onClick={e => {
                        e.stopPropagation();
                        onOpenApplication(a.application_number || a.id);
                      }}
                    >
                      Open application ›
                    </button>
                  </div>
                </div>
              );
            })}

            {filteredTabApps.length === 0 && (
              <div className="cdv-empty-inline">No applications in this filter.</div>
            )}

            {hasAuthority(user, 'CRM_APPLICATION_CREATE') && onStartNewApplication && (
              <button
                type="button"
                className="cdv-start-app-bar"
                onClick={() => onStartNewApplication(customer.primaryId)}
              >
                <span className="cdv-start-app-left">
                  <Plus size={15} strokeWidth={2.2} />
                  <span>Start a new application for this customer</span>
                </span>
                <span className="cdv-start-app-right">
                  Company data is filled in for you, documents stay per application
                </span>
              </button>
            )}
          </div>
        </div>
      )}

      {/* ===== TAB 3: DOCUMENTS ===== */}
      {subTab === 'documents' && (
        <div className="cdv-docs-tab-wrap">
          <div className="cdv-card cdv-docs-card">
            <div className="cdv-docs-topbar">
              <div className="cdv-docs-topbar-left" ref={docPickerRef}>
                <h3 className="cdv-card-title">Documents</h3>
                <span className="cdv-docs-of-lbl">of application</span>

                {selectedDocApp && (
                  <div className="cdv-doc-picker-box">
                    <button
                      type="button"
                      className={`cdv-picker-trigger cdv-doc-picker-trigger ${docMenuOpen ? 'is-open' : ''}`}
                      onClick={() => setDocMenuOpen(o => !o)}
                      aria-haspopup="listbox"
                      aria-expanded={docMenuOpen}
                    >
                      <span className="cdv-picker-trigger-text">
                        <b className="cdv-picker-app">
                          {appDisplayNo(selectedDocApp, detailsByAppId[selectedDocApp.id])}
                        </b>
                        <span className="cdv-picker-meta">{companyAppOptionSub(selectedDocApp, false, 0)}</span>
                      </span>
                      <ChevronDown size={14} className="cdv-picker-chevron" />
                    </button>

                    {docMenuOpen && (
                      <div className="cdv-picker-menu cdv-doc-picker-menu" role="listbox">
                        {apps.map((a, idx) => {
                          const selected = a.id === activeDocAppId;
                          const appNo = appDisplayNo(a, detailsByAppId[a.id]);
                          return (
                            <button
                              key={a.id}
                              type="button"
                              role="option"
                              aria-selected={selected}
                              className={`cdv-picker-option ${selected ? 'is-selected' : ''}`}
                              onClick={() => {
                                setDocAppId(a.id);
                                setDocMenuOpen(false);
                              }}
                            >
                              <div className="cdv-picker-opt-left">
                                <div className="cdv-picker-opt-title">{appNo}</div>
                                <div className="cdv-picker-opt-sub">{companyAppOptionSub(a, false, idx)}</div>
                              </div>
                              {selected && <Check size={14} strokeWidth={2.4} className="cdv-picker-check" />}
                            </button>
                          );
                        })}
                      </div>
                    )}
                  </div>
                )}
              </div>

              {selectedDocApp && (
                <button
                  type="button"
                  className="cdv-link-btn"
                  onClick={() => onOpenApplication(selectedDocApp.application_number || selectedDocApp.id, 9)}
                >
                  Open application ›
                </button>
              )}
            </div>

            {apps.length === 0 ? (
              <div className="cdv-empty-inline" style={{padding: 24}}>
                No applications found for this customer.
              </div>
            ) : loadingDocs && !selectedDocDetail ? (
              <div className="cdv-empty-inline" style={{padding: 24}}>
                Loading documents...
              </div>
            ) : (
              <div className="cust-table-wrap">
                <table className="cdv-docs-table">
                  <thead>
                    <tr>
                      <th>Document</th>
                      <th>File</th>
                      <th>Status in this application</th>
                      <th className="cdv-docs-eye-th" aria-label="Preview" />
                    </tr>
                  </thead>
                  <tbody>
                    {selectedDocChecks.map((chk: any) => {
                      const files: any[] = chk.files || [];
                      const hasFiles = files.length > 0;
                      const st = docRowStatusMeta(chk);
                      const code = chk.documentCode || 'DOC';
                      const fileLabel =
                        files.length === 1
                          ? files[0].fileName || files[0].file_name || '1 file'
                          : files.length > 1
                            ? `${files.length} files`
                            : '—';

                      return (
                        <tr key={chk.id || code}>
                          <td>
                            <div className="cdv-doc-name-cell">
                              <span className="cdv-doc-code-badge">{code}</span>
                              <span className="cdv-doc-title-text">{chk.documentName || code}</span>
                            </div>
                          </td>
                          <td>
                            {hasFiles ? (
                              <span className="cdv-doc-file-cell">
                                <Paperclip size={13} strokeWidth={1.8} />
                                <span>{fileLabel}</span>
                              </span>
                            ) : (
                              <span className="cdv-doc-file-empty">—</span>
                            )}
                          </td>
                          <td>
                            <span className={`cdv-doc-status-text ${st.tone}`}>{st.label}</span>
                          </td>
                          <td className="cdv-docs-eye-td">
                            {hasFiles && (
                              <button
                                type="button"
                                className="cdv-doc-eye-btn"
                                title="Preview document"
                                aria-label={`Preview ${chk.documentName || code}`}
                                onClick={() => {
                                  const row = buildInspectRow(chk);
                                  if (row) setInspectViewer({row, application: selectedDocDetail});
                                }}
                              >
                                <Eye size={15} strokeWidth={1.8} />
                              </button>
                            )}
                          </td>
                        </tr>
                      );
                    })}
                    {selectedDocDetail && selectedDocChecks.length === 0 && (
                      <tr>
                        <td colSpan={4} className="cdv-empty-inline" style={{padding: 24}}>
                          No documents configured for this application.
                        </td>
                      </tr>
                    )}
                  </tbody>
                </table>
              </div>
            )}
          </div>

          <p className="cdv-docs-footnote">
            Each application keeps its own documents and approvals. Switch the application to see its files.
          </p>
        </div>
      )}

      {/* ===== TAB 4: CONTACTS ===== */}
      {subTab === 'contacts' && (
        <div className="cdv-contacts-stack">
          {/* Card 1: Owners & board */}
          <div className="cdv-card cdv-contacts-card">
            <div className="cdv-contacts-head">
              <div>
                <h3 className="cdv-card-title">Owners &amp; board</h3>
                <p className="cdv-contacts-sub">
                  {ownersAndBoard.deed
                    ? `From ${ownersAndBoard.deed.type === 'amendment' ? 'Amendment' : 'Establishment'} deed${
                        ownersAndBoard.deed.deedNumber ? ` No. ${ownersAndBoard.deed.deedNumber}` : ''
                      }${
                        ownersAndBoard.deed.deedDate ? ` (${formatShortDate(ownersAndBoard.deed.deedDate)})` : ''
                      }${
                        ownersAndBoard.isApprovedByLegal ? ', the latest deed approved by Legal' : ''
                      }. Same data as the Stakeholders tab of each application.`
                    : 'Same data as the Stakeholders tab of each application.'}
                </p>
              </div>
              {ownersAndBoard.app && (
                <button
                  type="button"
                  className="cdv-link-btn"
                  onClick={() =>
                    onOpenApplication(
                      ownersAndBoard.app.application_number || ownersAndBoard.app.id,
                      canOpenStakeholders ? 1 : canOpenLegal ? 5 : undefined,
                    )
                  }
                >
                  Open in application ›
                </button>
              )}
            </div>

            {ownersAndBoard.stakeholders.length > 0 ? (
              <div className="cust-table-wrap">
                <table className="cdv-owners-table">
                  <thead>
                    <tr>
                      <th>Name</th>
                      <th>Position</th>
                      <th>Can sign</th>
                      <th>ID (KTP)</th>
                      <th>Shares</th>
                    </tr>
                  </thead>
                  <tbody>
                    {ownersAndBoard.stakeholders.map((s: any, idx: number) => {
                      const fullName =
                        [s.firstName, s.middleName, s.lastName].filter(Boolean).join(' ') || s.name || '—';
                      const posRaw = s.positions || s.designation || s.stakeholderType || '';
                      const posLabel = posRaw ? label(posRaw) : '—';
                      const canSign =
                        String(s.signatory || '').toUpperCase() === 'YES' ||
                        s.signatory === true ||
                        String(s.representativeType || '').toUpperCase().includes('SIGN');
                      const sharePct =
                        s.sharePercentage !== null && s.sharePercentage !== undefined
                          ? Number(s.sharePercentage)
                          : null;
                      const safePct = sharePct !== null && !isNaN(sharePct) ? Math.max(0, Math.min(100, sharePct)) : 0;

                      return (
                        <tr key={s.id || idx}>
                          <td>
                            <div className="cdv-owner-name-cell">
                              <span className="cdv-owner-avatar">{initialsOf(fullName)}</span>
                              <span className="cdv-owner-name">{fullName}</span>
                            </div>
                          </td>
                          <td>{posLabel}</td>
                          <td>
                            <span className={canSign ? 'cdv-sign-yes' : 'cdv-sign-no'}>
                              {canSign ? 'Yes' : 'No'}
                            </span>
                          </td>
                          <td className="cust-mono">{formatKtpDisplay(s.idNumber)}</td>
                          <td className="cdv-shares-td">
                            <div className="cdv-shares-cell">
                              <span className="cdv-shares-pct">
                                {sharePct !== null && !isNaN(sharePct) ? `${sharePct}%` : '0%'}
                              </span>
                              <div className="cdv-shares-track">
                                <div className="cdv-shares-fill" style={{width: `${safePct}%`}} />
                              </div>
                            </div>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            ) : (
              <div className="cdv-empty-inline" style={{padding: '18px 24px'}}>
                {loadingDocs ? 'Loading stakeholders...' : 'No owners or board members recorded yet.'}
              </div>
            )}
          </div>

          {/* Card 2: Company contact (PIC) */}
          <div className="cdv-card cdv-contacts-card">
            <div className="cdv-contacts-head cdv-contacts-head-bordered">
              <div>
                <h3 className="cdv-card-title">Company contact (PIC)</h3>
                <p className="cdv-contacts-sub">
                  Who LiuGong talks to day to day.
                  {primaryContactInfo
                    ? ` From the FAP form of ${primaryContactInfo.appNo}${
                        primaryContactInfo.isLatest ? ' (latest application)' : ''
                      }.`
                    : ''}
                </p>
              </div>
            </div>

            {primaryContactInfo ? (
              <div className="cdv-pic-contact-body">
                <div className="cdv-owner-name-cell">
                  <span className="cdv-pic-avatar">{initialsOf(primaryContactInfo.pic.picName)}</span>
                  <div>
                    <div className="cdv-owner-name">{primaryContactInfo.pic.picName}</div>
                    <div className="cdv-pic-role">
                      {primaryContactInfo.pic.position
                        ? label(primaryContactInfo.pic.position)
                        : 'Primary Contact (PIC)'}
                    </div>
                  </div>
                </div>
                <div className="cdv-pic-phone cust-mono">{primaryContactInfo.pic.phone || '—'}</div>
                <div className="cdv-pic-email">{primaryContactInfo.pic.email || '—'}</div>
              </div>
            ) : (
              <div className="cdv-empty-inline" style={{padding: '18px 24px'}}>
                {loadingDocs ? 'Loading contact...' : 'No company contact (PIC) recorded yet.'}
              </div>
            )}
          </div>
        </div>
      )}

      {/* ===== TAB 5: ACTIVITY ===== */}
      {subTab === 'activity' && (
        <div className="cdv-card cdv-activity-card">
          <h3 className="cdv-card-title" style={{marginBottom: 18}}>
            Activity
          </h3>

          {groupedActivities.length > 0 ? (
            <div className="cdv-activity-groups">
              {groupedActivities.map((grp, gIdx) => (
                <div key={grp.dateKey} className="cdv-activity-group">
                  <div className="cdv-activity-date-head">{grp.dateKey}</div>
                  <div className="cdv-activity-items">
                    {grp.items.map((item, idx) => {
                      const isVeryLast =
                        gIdx === groupedActivities.length - 1 && idx === grp.items.length - 1;
                      return (
                        <div key={item.id} className="cdv-activity-row">
                          <div className="cdv-activity-rail">
                            <span className={`cdv-act-icon ${item.kind}`}>
                              {item.kind === 'approved' ? (
                                <Check size={12} strokeWidth={3} />
                              ) : item.kind === 'rejected' ? (
                                <X size={12} strokeWidth={2.8} />
                              ) : item.kind === 'upload' ? (
                                <Upload size={11} strokeWidth={2.2} />
                              ) : (
                                <Plus size={12} strokeWidth={2.5} />
                              )}
                            </span>
                            {!isVeryLast && <span className="cdv-act-line" />}
                          </div>

                          <div className="cdv-activity-body">
                            <div className="cdv-activity-main">
                              <div className="cdv-activity-title">{item.title}</div>
                              {item.subtitle && <div className="cdv-activity-sub">{item.subtitle}</div>}
                            </div>
                            <span className="cdv-activity-time">{item.timeStr}</span>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </div>
              ))}
            </div>
          ) : (
            <div className="cdv-empty-inline">No activity recorded for this customer yet.</div>
          )}
        </div>
      )}

      {inspectViewer && (
        <DocumentInspectModal
          row={inspectViewer.row}
          application={inspectViewer.application}
          onClose={() => setInspectViewer(null)}
        />
      )}
    </div>
  );
}
