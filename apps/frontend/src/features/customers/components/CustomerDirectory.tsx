import {type SystemActivity} from '@/features/activity/lib/types';
import {CustomerDetailView} from '@/features/customers/components/CustomerDetailView';
import {label} from '@liugong/shared';
import {
  Check,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  Download,
  LayoutGrid,
  Plus,
  Search,
  X,
} from 'lucide-react';
import {useEffect, useMemo, useRef, useState} from 'react';
import {useNavigate, useParams} from 'react-router';
import * as XLSX from 'xlsx';
import './CustomerDirectory.css';

const customerNumber = (n?: number | null) => (n ? String(n).padStart(3, '0') : '');
const PAGE_SIZE = 9;

const SORT_OPTIONS = [
  {value: 'created_desc', label: 'Newest customer'},
  {value: 'created_asc', label: 'Oldest customer'},
  {value: 'name_asc', label: 'Company A–Z'},
  {value: 'apps_desc', label: 'Most applications'},
  {value: 'latest_activity', label: 'Latest activity'},
] as const;

type SortValue = (typeof SORT_OPTIONS)[number]['value'];

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

export function formatShortDate(raw: any): string {
  if (!raw) return '—';
  const d = new Date(raw);
  if (isNaN(d.getTime())) return '—';
  return `${d.getDate()} ${MONTHS[d.getMonth()]} ${d.getFullYear()}`;
}

export function formatNpwpDisplay(raw?: string | null): string {
  const s = String(raw || '').trim();
  if (!s) return '—';
  if (/[.-]/.test(s)) return s;
  const digits = s.replace(/\D/g, '');
  if (digits.length === 15) {
    return `${digits.slice(0, 2)}.${digits.slice(2, 5)}.${digits.slice(5, 8)}.${digits.slice(8, 9)}-${digits.slice(9, 12)}.${digits.slice(12, 15)}`;
  }
  return s;
}

export function cleanStageName(raw?: string | null): string {
  const s = String(raw || '').trim();
  if (!s) return '';
  return s
    .replace(/[-_ ]?STAGE$/i, '')
    .replace(/^PRE[-_ ]?ANALYSIS$/i, 'Pre-analysis');
}

export function segmentBadgeClass(typeLabel?: string | null): string {
  const lower = String(typeLabel || '').toLowerCase();
  if (lower.includes('commercial')) return 'commercial';
  if (lower.includes('micro')) return 'micro';
  if (lower.includes('makro') || lower.includes('macro')) return 'makro';
  return 'corporate';
}

function appStatusMeta(app: any): {label: string; tone: string} {
  if (!app) return {label: 'Not started', tone: 'muted'};
  const raw = String(app.status || app.approvalStatus || '').toUpperCase();
  if (raw === 'APPROVED') return {label: 'Approved', tone: 'approved'};
  if (raw === 'REJECTED' || raw === 'NEEDS_CHANGES') return {label: 'Rejected', tone: 'rejected'};
  if (raw === 'SUBMITTED' || raw === 'IN_APPROVAL' || raw === 'WAITING_APPROVAL' || raw === 'IN_REVIEW') {
    return {label: 'Waiting for approval', tone: 'waiting'};
  }
  if (raw === 'NOT_STARTED' || raw === 'NEW') return {label: 'Not started', tone: 'muted'};
  return {label: 'In progress', tone: 'progress'};
}

export function CustomerDirectory({
  customers,
  rows,
  user,
  activities = [],
  open,
  startNewApplication,
  notify,
}: {
  customers: any[];
  rows: any[];
  user: any;
  activities?: SystemActivity[];
  open: (id: string, tab?: number) => void;
  startNewApplication?: (customerId?: string) => void;
  notify: (msg: string) => void;
}) {
  const [search, setSearch] = useState('');
  const [typeFilter, setTypeFilter] = useState<string>('ALL');
  const [sortBy, setSortBy] = useState<SortValue>('created_desc');
  const [sortOpen, setSortOpen] = useState(false);
  const sortRef = useRef<HTMLDivElement>(null);
  const searchInputRef = useRef<HTMLInputElement>(null);
  const [page, setPage] = useState(1);
  const navigate = useNavigate();
  const {customerKey} = useParams<{customerKey?: string}>();

  useEffect(() => {
    if (!sortOpen) return;
    const onDocClick = (e: MouseEvent) => {
      if (sortRef.current && !sortRef.current.contains(e.target as Node)) {
        setSortOpen(false);
      }
    };
    document.addEventListener('mousedown', onDocClick);
    return () => document.removeEventListener('mousedown', onDocClick);
  }, [sortOpen]);

  const enriched = useMemo(() => {
    const groups = new Map<string, any[]>();
    for (const c of customers) {
      const normName = String(c.companyName || '').trim().replace(/\s+/g, ' ').toLowerCase();
      const key = normName || `id:${c.id}`;
      const arr = groups.get(key) || [];
      arr.push(c);
      groups.set(key, arr);
    }

    return [...groups.entries()].map(([groupKey, records]) => {
      const idSet = new Set(records.map(r => r.id));
      const custApps = rows
        .filter(r => idSet.has(r.business_partner_id))
        .sort((a, b) => {
          const tb = new Date(b.created_at || b.createdAt || b.application_date || 0).getTime();
          const ta = new Date(a.created_at || a.createdAt || a.application_date || 0).getTime();
          return tb - ta;
        });

      const latestApp = custApps[0] || null;
      const appDates = custApps
        .map(a => new Date(a.application_date || a.created_at || a.createdAt).getTime())
        .filter(t => !isNaN(t) && t > 0);
      const recordFirstAppDates = records
        .map(r => (r.firstApplicationDate ? new Date(r.firstApplicationDate).getTime() : 0))
        .filter(t => !isNaN(t) && t > 0);
      const allFirstCandidates = [...appDates, ...recordFirstAppDates];
      const firstAppTs = allFirstCandidates.length > 0 ? Math.min(...allFirstCandidates) : null;

      const createdCandidates = records
        .map(r => {
          const raw = r.createdAt || r.created_at;
          return raw ? new Date(raw).getTime() : 0;
        })
        .filter(t => !isNaN(t) && t > 0);
      const sinceCandidates = [...createdCandidates, ...allFirstCandidates];
      const createdTs = sinceCandidates.length > 0 ? Math.min(...sinceCandidates) : 0;

      const primary =
        records.find(r => r.npwp && r.nib) ||
        records.find(r => r.nib || r.npwp) ||
        records[0];

      const companyName = records.map(r => r.companyName).find(Boolean) || latestApp?.company_name || '';
      const nib = records.map(r => r.nib).find(Boolean) || latestApp?.nib || '';
      const npwp = records.map(r => r.npwp).find(Boolean) || latestApp?.npwp || '';
      const customerNo = records.map(r => r.customerNo).find(Boolean) || null;
      const rawType = records.map(r => r.companyType).find(Boolean) || latestApp?.company_type || '';
      const typeLabel = rawType ? label(rawType) : '';
      const branch =
        latestApp?.branchCode ||
        latestApp?.branch_code ||
        records.map(r => r.branchCode).find(Boolean) ||
        '—';

      const activityCandidates = [
        ...custApps.map(a =>
          new Date(a.updated_at || a.updatedAt || a.created_at || a.createdAt || a.application_date || 0).getTime(),
        ),
        ...records.map(r => new Date(r.updated_at || r.updatedAt || r.created_at || r.createdAt || 0).getTime()),
      ].filter(t => !isNaN(t) && t > 0);
      const latestActivityTs = activityCandidates.length > 0 ? Math.max(...activityCandidates) : createdTs;

      return {
        ...primary,
        groupKey,
        recordIds: [...idSet],
        primaryId: primary.id,
        companyName,
        nib,
        npwp,
        customerNo,
        typeLabel,
        custApps,
        latestApp,
        appCount: custApps.length,
        createdTs: isNaN(createdTs) ? 0 : createdTs,
        latestActivityTs: isNaN(latestActivityTs) ? 0 : latestActivityTs,
        firstAppTs: firstAppTs && !isNaN(firstAppTs) ? firstAppTs : null,
        branch,
      };
    });
  }, [customers, rows]);

  const typeCounts = useMemo(() => {
    const counts = new Map<string, number>();
    for (const c of enriched) {
      if (!c.typeLabel) continue;
      counts.set(c.typeLabel, (counts.get(c.typeLabel) || 0) + 1);
    }
    const preferredOrder = ['Corporate', 'Commercial', 'Micro', 'Makro'];
    const orderedKeys = [
      ...preferredOrder.filter(k => (counts.get(k) || 0) > 0),
      ...[...counts.keys()].filter(k => !preferredOrder.includes(k) && (counts.get(k) || 0) > 0),
    ];
    return orderedKeys.map(k => ({key: k, count: counts.get(k) || 0}));
  }, [enriched]);

  useEffect(() => {
    if (typeFilter !== 'ALL' && !typeCounts.some(t => t.key === typeFilter)) {
      setTypeFilter('ALL');
    }
  }, [typeCounts, typeFilter]);

  const filteredAndSorted = useMemo(() => {
    const term = search.trim().toLowerCase();
    const termDigits = term.replace(/\D/g, '');
    const list = enriched.filter(c => {
      if (typeFilter !== 'ALL') {
        const key = c.typeLabel || 'Other';
        if (key !== typeFilter) return false;
      }
      if (!term) return true;
      const npwpFormatted = formatNpwpDisplay(c.npwp).toLowerCase();
      const npwpDigits = String(c.npwp || '').replace(/\D/g, '');
      const nibStr = String(c.nib || '').toLowerCase();
      return (
        (c.companyName || '').toLowerCase().includes(term) ||
        customerNumber(c.customerNo).includes(term) ||
        nibStr.includes(term) ||
        npwpFormatted.includes(term) ||
        (termDigits.length >= 3 && npwpDigits.includes(termDigits))
      );
    });

    list.sort((a, b) => {
      if (sortBy === 'created_desc') return (b.createdTs || 0) - (a.createdTs || 0);
      if (sortBy === 'created_asc') return (a.createdTs || 0) - (b.createdTs || 0);
      if (sortBy === 'name_asc') return (a.companyName || '').localeCompare(b.companyName || '');
      if (sortBy === 'apps_desc') return b.appCount - a.appCount || (b.createdTs || 0) - (a.createdTs || 0);
      if (sortBy === 'latest_activity') return (b.latestActivityTs || 0) - (a.latestActivityTs || 0);
      return 0;
    });

    return list;
  }, [enriched, search, typeFilter, sortBy]);

  useEffect(() => {
    setPage(1);
  }, [search, typeFilter, sortBy]);

  const totalPages = Math.max(1, Math.ceil(filteredAndSorted.length / PAGE_SIZE));
  const safePage = Math.min(page, totalPages);
  const startIdx = (safePage - 1) * PAGE_SIZE;
  const pageItems = filteredAndSorted.slice(startIdx, startIdx + PAGE_SIZE);

  const handleExport = () => {
    const data = filteredAndSorted.map(c => ({
      Company: c.companyName || '',
      Type: c.typeLabel || '',
      'Customer No': customerNumber(c.customerNo) || '',
      NIB: c.nib || '',
      NPWP: formatNpwpDisplay(c.npwp) === '—' ? '' : formatNpwpDisplay(c.npwp),
      Apps: c.appCount,
      'Latest Status': c.latestApp ? appStatusMeta(c.latestApp).label : 'No applications',
      'Latest Stage': cleanStageName(c.latestApp?.stage_name || c.latestApp?.stageName || c.latestApp?.stage),
      Branch: c.branch === '—' ? '' : c.branch,
      'Customer Since': c.createdTs ? formatShortDate(c.createdTs) : '',
    }));
    const ws = XLSX.utils.json_to_sheet(data);
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, ws, 'Customers');
    XLSX.writeFile(wb, `customers-${new Date().toISOString().slice(0, 10)}.xlsx`);
    notify(`Exported ${filteredAndSorted.length} customers`);
  };

  const activeSortLabel = SORT_OPTIONS.find(o => o.value === sortBy)?.label || 'Newest customer';
  const isSortHighlighted = sortOpen || sortBy !== 'created_desc';
  const hasSearchText = search.trim().length > 0;

  const decodedKey = customerKey ? decodeURIComponent(customerKey) : null;
  const selectedCustomer = decodedKey
    ? enriched.find(
        c => c.primaryId === decodedKey || c.groupKey === decodedKey || (c.recordIds || []).includes(decodedKey),
      ) || null
    : null;

  if (selectedCustomer) {
    return (
      <CustomerDetailView
        customer={selectedCustomer}
        user={user}
        activities={activities}
        onBack={() => navigate('/crm-dashboard/customers')}
        onOpenApplication={open}
        onStartNewApplication={startNewApplication}
      />
    );
  }

  return (
    <div className="cust-page-wrap">
      {/* Page Header */}
      <div className="cust-page-header">
        <div className="cust-page-header-text">
          <h1 className="cust-page-title">Customers</h1>
          <p className="cust-page-subtitle">
            Every company you finance, with its applications and documents in one place.
          </p>
        </div>
        <button type="button" className="cust-export-btn" onClick={handleExport}>
          <Download size={14} strokeWidth={1.8} />
          <span>Export</span>
        </button>
      </div>

      {/* Filter & Search Toolbar */}
      <div className="cust-toolbar-outer">
        <div className="cust-type-pills" role="tablist" aria-label="Filter customer type">
          <button
            type="button"
            role="tab"
            aria-selected={typeFilter === 'ALL'}
            className={`cust-type-pill ${typeFilter === 'ALL' ? 'is-active' : ''}`}
            onClick={() => setTypeFilter('ALL')}
          >
            All {enriched.length}
          </button>
          {typeCounts.map(t => (
            <button
              key={t.key}
              type="button"
              role="tab"
              aria-selected={typeFilter === t.key}
              className={`cust-type-pill ${typeFilter === t.key ? 'is-active' : ''}`}
              onClick={() => setTypeFilter(t.key)}
            >
              {t.key} {t.count}
            </button>
          ))}
        </div>

        <div className="cust-controls">
          <div className="cust-sort-wrap" ref={sortRef}>
            <button
              type="button"
              className={`cust-sort-btn ${isSortHighlighted ? 'is-highlighted' : ''}`}
              onClick={() => setSortOpen(o => !o)}
              aria-haspopup="listbox"
              aria-expanded={sortOpen}
            >
              <span>Sort: {activeSortLabel}</span>
              <ChevronDown size={14} className="cust-sort-chevron" />
            </button>
            {sortOpen && (
              <div className="cust-sort-menu" role="listbox">
                <div className="cust-sort-menu-head">SORT BY</div>
                {SORT_OPTIONS.map(opt => {
                  const selected = sortBy === opt.value;
                  return (
                    <button
                      key={opt.value}
                      type="button"
                      role="option"
                      aria-selected={selected}
                      className={`cust-sort-option ${selected ? 'is-selected' : ''}`}
                      onClick={() => {
                        setSortBy(opt.value);
                        setSortOpen(false);
                      }}
                    >
                      <span>{opt.label}</span>
                      {selected && <Check size={14} strokeWidth={2.4} />}
                    </button>
                  );
                })}
              </div>
            )}
          </div>

          <div className={`cust-search-wrap ${hasSearchText ? 'has-value' : ''}`}>
            <Search size={15} className="cust-search-icon" />
            <input
              ref={searchInputRef}
              className="cust-search-input"
              aria-label="Search customer"
              placeholder="Search company, NIB or NPWP"
              value={search}
              onChange={e => setSearch(e.target.value)}
            />
            {hasSearchText && (
              <button
                type="button"
                className="cust-search-clear"
                aria-label="Clear search"
                onClick={() => {
                  setSearch('');
                  searchInputRef.current?.focus();
                }}
              >
                <X size={14} />
              </button>
            )}
          </div>
        </div>
      </div>

      {/* Main Directory Card */}
      <section className="cust-panel">
        {pageItems.length > 0 ? (
          <>
            <div className="cust-table-wrap">
              <table className="cust-table">
                <thead>
                  <tr>
                    <th>Company</th>
                    <th>NIB</th>
                    <th>NPWP</th>
                    <th>Apps</th>
                    <th>Latest Application</th>
                    <th>Branch</th>
                    <th>Customer Since</th>
                    <th className="cust-th-chevron" aria-label="Open customer" />
                  </tr>
                </thead>
                <tbody>
                  {pageItems.map(c => {
                    const status = appStatusMeta(c.latestApp);
                    const rawStage = c.latestApp?.stage_name || c.latestApp?.stageName || c.latestApp?.stage || '';
                    const stageLabel = cleanStageName(rawStage);
                    const isNotStarted = !c.latestApp || status.tone === 'muted';
                    const segClass = segmentBadgeClass(c.typeLabel);

                    return (
                      <tr
                        key={c.groupKey}
                        className="cust-row"
                        onClick={() =>
                          navigate(`/crm-dashboard/customers/${encodeURIComponent(c.primaryId || c.groupKey)}`)
                        }
                      >
                        <td>
                          <div className="cust-company-cell">
                            <span className="cust-company-icon">
                              <LayoutGrid size={15} strokeWidth={1.75} />
                            </span>
                            <div className="cust-company-meta">
                              <div className="cust-company-name">{c.companyName || '—'}</div>
                              {c.typeLabel && <span className={`cust-seg-badge ${segClass}`}>{c.typeLabel}</span>}
                            </div>
                          </div>
                        </td>
                        <td className="cust-mono">{c.nib || '—'}</td>
                        <td className="cust-mono">{formatNpwpDisplay(c.npwp)}</td>
                        <td className="cust-apps-cell">{c.appCount}</td>
                        <td>
                          <div className="cust-latest-cell">
                            {c.latestApp ? (
                              <>
                                <span className={`cust-status-pill ${status.tone}`}>
                                  <span className="cust-status-dot" />
                                  {status.label}
                                </span>
                                <div className="cust-stage-sub">
                                  {isNotStarted
                                    ? 'Not submitted yet'
                                    : stageLabel
                                      ? `Stage: ${stageLabel}`
                                      : 'Not submitted yet'}
                                </div>
                              </>
                            ) : (
                              <>
                                <span className="cust-status-pill muted">
                                  <span className="cust-status-dot" />
                                  Not started
                                </span>
                                <div className="cust-stage-sub">No applications yet</div>
                              </>
                            )}
                          </div>
                        </td>
                        <td>{c.branch}</td>
                        <td>{c.createdTs ? formatShortDate(c.createdTs) : '—'}</td>
                        <td className="cust-td-chevron">
                          <ChevronRight size={15} strokeWidth={1.8} />
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>

            <div className="cust-footer">
              <span>
                Showing {startIdx + 1}–{Math.min(startIdx + PAGE_SIZE, filteredAndSorted.length)} of{' '}
                {filteredAndSorted.length}
              </span>
              <div className="cust-pager">
                <button
                  type="button"
                  className="cust-page-btn"
                  disabled={safePage <= 1}
                  onClick={() => setPage(p => Math.max(1, p - 1))}
                  aria-label="Previous page"
                >
                  <ChevronLeft size={14} />
                </button>
                {Array.from({length: totalPages}, (_, i) => i + 1).map(n => (
                  <button
                    key={n}
                    type="button"
                    className={`cust-page-btn ${n === safePage ? 'is-active' : ''}`}
                    onClick={() => setPage(n)}
                  >
                    {n}
                  </button>
                ))}
                <button
                  type="button"
                  className="cust-page-btn"
                  disabled={safePage >= totalPages}
                  onClick={() => setPage(p => Math.min(totalPages, p + 1))}
                  aria-label="Next page"
                >
                  <ChevronRight size={14} />
                </button>
              </div>
            </div>
          </>
        ) : (
          <div className="cust-empty-state">
            <div className="cust-empty-circle">
              <Search size={22} strokeWidth={2} />
            </div>
            <h3 className="cust-empty-title">
              {hasSearchText
                ? `No customer matches “${search.trim()}”`
                : typeFilter !== 'ALL'
                  ? `No ${typeFilter.toLowerCase()} customers found`
                  : 'No customers found'}
            </h3>
            <p className="cust-empty-desc">
              Check the spelling or search by NIB / NPWP. New customers are created with their first application.
            </p>
            <div className="cust-empty-actions">
              {(hasSearchText || typeFilter !== 'ALL') && (
                <button
                  type="button"
                  className="cust-empty-clear-btn"
                  onClick={() => {
                    setSearch('');
                    setTypeFilter('ALL');
                  }}
                >
                  Clear search
                </button>
              )}
              {startNewApplication && (
                <button type="button" className="cust-empty-new-btn" onClick={() => startNewApplication()}>
                  <Plus size={14} strokeWidth={2.2} />
                  <span>New application</span>
                </button>
              )}
            </div>
          </div>
        )}
      </section>
    </div>
  );
}
