import {type SystemActivity} from '@/modules/crm/activity/lib/types';
import {buildInspectRow} from '@/modules/crm/applications/components/workspace/ApprovalSummary';
import {
  cleanStageName,
  formatNpwpDisplay,
  formatShortDate,
  branchName,
  segmentBadgeClass,
} from '@/modules/crm/customers/lib/customer-format';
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
import {ActivityTab} from './customer-detail/ActivityTab';
import {ContactsTab} from './customer-detail/ContactsTab';
import {getAppAmount, formatKtpDisplay, initialsOf, statusMeta, StageStepIcon, appDisplayNo, buildStageItems, buildStageSummaryLine, buildFinancingSummaryLine, docRowStatusMeta} from './customer-detail/detail-helpers';
import {formatCompactRp, formatFullRp} from '@/shared/lib/format';
import {useClickOutside} from '@/shared/lib/useClickOutside';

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

  useClickOutside(kpiRef, () => setPopover(null), !!popover);
  useClickOutside(companyPickerRef, () => setCompanyMenuOpen(false), companyMenuOpen);
  useClickOutside(docPickerRef, () => setDocMenuOpen(false), docMenuOpen);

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

      {subTab === 'contacts' && <ContactsTab ownersAndBoard={ownersAndBoard} primaryContactInfo={primaryContactInfo} loadingDocs={loadingDocs}
          canOpenStakeholders={canOpenStakeholders}
          canOpenLegal={canOpenLegal}
          onOpenApplication={onOpenApplication}
        />}

      {subTab === 'activity' && <ActivityTab groupedActivities={groupedActivities} />}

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
