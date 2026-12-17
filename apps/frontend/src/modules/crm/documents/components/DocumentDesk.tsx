import {useCrm} from '@/modules/crm/shell/components/CrmProvider';
import {PageHeading} from '@/modules/crm/shell/components/PageHeading';
import {ErrorPage} from '@/shared/ui/ErrorPage';
import {cleanStageName} from '@/modules/crm/customers/components/CustomerDirectory';
import {DocumentDeskReviewDrawer} from '@/modules/crm/documents/components/DocumentDeskReviewDrawer';
import {api} from '@/shared/lib/api';
import {hasAuthority} from '@/shared/lib/auth';
import {
  Check,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  Clock,
  Download,
  FolderCheck,
  Paperclip,
  Search,
  X,
} from 'lucide-react';
import {useCallback, useEffect, useMemo, useRef, useState} from 'react';
import * as XLSX from 'xlsx';
import {safeSheetRows} from '@/shared/lib/spreadsheet';
import {deriveStageOptions, matchesSearchFields} from '@/shared/lib/table-filters';
import './DocumentDesk.css';

type StatusCardKey =
  | 'NEEDS_ACTION'
  | 'NEEDS_CHANGES'
  | 'WAITING_VERIFICATION'
  | 'MISSING_FILE'
  | 'VERIFIED'
  | 'ALL';

type CanonicalStatus = 'NEEDS_ACTION' | 'NEEDS_CHANGES' | 'WAITING_VERIFICATION' | 'MISSING_FILE' | 'VERIFIED';

type SortOrder = 'oldest' | 'newest' | 'company' | 'status';

const SORT_OPTIONS: {key: SortOrder; label: string}[] = [
  {key: 'oldest', label: 'Oldest first'},
  {key: 'newest', label: 'Newest first'},
  {key: 'company', label: 'Company name (A–Z)'},
  {key: 'status', label: 'Status'},
];

const PAGE_SIZE = 8;
const SHORT_OWNER_MAP: Record<string, string> = {
  MKT: 'Mkt',
  MARKETING: 'Mkt',
  MGMT: 'Mgt',
  MANAGEMENT: 'Mgt',
  MGT: 'Mgt',
  LEGAL: 'Legal',
  CA: 'CA',
  BP: 'BP',
  BS: 'BS',
  QA: 'QA',
  BM: 'BM',
  BOD: 'BOD',
  FIN: 'Fin',
  FINANCE: 'Fin',
};

function shortOwnerBadge(role?: string | null): string {
  const key = String(role || '').trim().toUpperCase();
  if (!key) return '—';
  return SHORT_OWNER_MAP[key] || role!.trim();
}

function formatAge(iso?: string | null): string {
  if (!iso) return '';
  const d = new Date(iso);
  if (isNaN(d.getTime())) return '';
  const diffDays = Math.floor((Date.now() - d.getTime()) / (1000 * 60 * 60 * 24));
  if (diffDays <= 0) return 'Today';
  if (diffDays === 1) return '1 day';
  return `${diffDays} days`;
}

function formatShortDate(iso?: string | null): string {
  if (!iso) return '';
  const d = new Date(iso);
  if (isNaN(d.getTime())) return '';
  return d.toLocaleDateString('en-GB', {day: 'numeric', month: 'short'});
}

function resolveFormStageLabel(d: any): string {
  const formCode = String(d.stage_form_code || '').trim().toUpperCase();
  if (formCode.includes('FAP')) return 'FAP';
  if (formCode.includes('PRE')) return 'Pre-analysis';
  if (formCode.includes('ICLF')) return 'ICLF';
  const stageText = String(d.stage_name || d.stage_code || '').trim().toUpperCase();
  if (stageText.includes('FAP')) return 'FAP';
  if (stageText.includes('PRE')) return 'Pre-analysis';
  if (stageText.includes('ICLF')) return 'ICLF';
  return cleanStageName(d.stage_name || d.stage_code) || String(d.stage_code || '—');
}

function classifyDocument(d: any): CanonicalStatus {
  const approval = String(d.approvalStatus || '').toUpperCase();
  const status = String(d.status || '').toUpperCase();
  const fileCount = Number(d.file_count || 0);
  if (approval === 'REJECTED') return 'NEEDS_CHANGES';
  if (d.noApprovalNeeded) return fileCount <= 0 ? 'MISSING_FILE' : 'VERIFIED';
  if (approval === 'APPROVED' || (status === 'APPROVED' && approval !== 'WAITING_COMPARISON')) return 'VERIFIED';
  if (fileCount <= 0 && status === 'PENDING') return 'MISSING_FILE';
  if (d.needsMyAction) return 'NEEDS_ACTION';
  return 'WAITING_VERIFICATION';
}

function statusDisplay(d: any, bucket: CanonicalStatus, canManageDesk: boolean): {title: string; subtitle: string} {
  const actor = String(d.statusActor || '').trim();
  const waitingOn = String(d.waitingOn || '').trim();
  const time = d.statusAt || d.decided_at || d.latest_uploaded_at || d.updated_at || d.created_at;
  const age = formatAge(time);
  const date = formatShortDate(time);

  if (bucket === 'NEEDS_ACTION') {
    if (canManageDesk && !d.needsMyAction) {
      const base = actor ? `Waiting on ${actor}` : 'Pending approval';
      return {title: 'Needs action', subtitle: age ? `${base} - ${age}` : base};
    }
    const base = actor ? `Needs your approval - ${actor}` : 'Needs your approval';
    return {title: 'Waiting for you', subtitle: age ? `${base} - ${age}` : base};
  }
  if (bucket === 'NEEDS_CHANGES') {
    const base = actor ? `Rejected by ${actor}` : 'Rejected';
    return {title: 'Needs changes', subtitle: age ? `${base} - ${age}` : base};
  }
  if (bucket === 'VERIFIED') {
    if (d.noApprovalNeeded) {
      return {title: 'No approval needed', subtitle: date ? `Uploaded - ${date}` : 'Uploaded'};
    }
    const base = actor ? `Verified by ${actor}` : 'Verified';
    return {title: 'Verified', subtitle: date ? `${base} - ${date}` : base};
  }
  if (bucket === 'MISSING_FILE') {
    return {title: 'Missing file', subtitle: age ? `No file uploaded - ${age}` : 'No file uploaded'};
  }
  const approval = String(d.approvalStatus || '').toUpperCase();
  const status = String(d.status || '').toUpperCase();
  let base =
    (approval === 'NOT_STARTED' || !approval) && status !== 'SUBMITTED'
      ? 'Uploaded - not submitted'
      : 'Uploaded, waiting verification';
  if (d.approvedByMeWaitingOthers) {
    base = waitingOn ? `You approved - waiting on ${waitingOn}` : 'You approved - waiting on others';
  } else if (waitingOn) {
    base = `Waiting on ${waitingOn}`;
  } else if (approval === 'WAITING_COMPARISON') {
    base = actor ? `Waiting on ${actor}` : 'Waiting on Document Comparison';
  } else if (approval === 'IN_APPROVAL') {
    base = actor ? `Waiting on ${actor}` : 'Approval running';
  } else if (status === 'SUBMITTED') {
    base = actor ? `Waiting on ${actor}` : 'Submitted for verification';
  }
  return {title: 'Waiting verification', subtitle: age ? `${base} - ${age}` : base};
}

function buildPageRange(current: number, total: number): (number | 'ellipsis')[] {
  if (total <= 5) return Array.from({length: total}, (_, i) => i + 1);
  if (current <= 3) return [1, 2, 3, 'ellipsis', total];
  if (current >= total - 2) return [1, 'ellipsis', total - 2, total - 1, total];
  return [1, 'ellipsis', current - 1, current, current + 1, 'ellipsis', total];
}

const CARD_META: {
  key: StatusCardKey;
  label: string;
  headerLabel: string;
  sub: string;
  toneClass?: string;
}[] = [
  {key: 'NEEDS_ACTION', label: 'Needs action', headerLabel: 'NEEDS ACTION', sub: 'Waiting your approval', toneClass: 'is-blue'},
  {key: 'NEEDS_CHANGES', label: 'Needs changes', headerLabel: 'NEEDS CHANGES', sub: 'Rejected', toneClass: 'is-red'},
  {key: 'WAITING_VERIFICATION', label: 'Waiting verification', headerLabel: 'WAITING VERIFICATION', sub: 'Pending other approvers', toneClass: 'is-amber'},
  {key: 'MISSING_FILE', label: 'Missing file', headerLabel: 'MISSING FILE', sub: 'Not uploaded', toneClass: 'is-muted'},
  {key: 'VERIFIED', label: 'Verified', headerLabel: 'VERIFIED', sub: 'Fully approved', toneClass: 'is-green'},
  {key: 'ALL', label: 'All documents', headerLabel: 'ALL DOCUMENTS', sub: 'Every status'},
];

export function DocumentDesk({
  rows,
  open,
}: {
  rows: any[];
  open: (id: string, tab?: number, stage?: string) => void;
}) {
  const {user, reload, refreshInboxCount} = useCrm();
  const isDeskAdmin = hasAuthority(user, 'CRM_APPLICATION_VIEW_ALL');
  const [items, setItems] = useState<any[]>([]);
  const [statusCard, setStatusCard] = useState<StatusCardKey>('ALL');
  const [search, setSearch] = useState('');
  const [stageFilter, setStageFilter] = useState('ALL');
  const [sortOrder, setSortOrder] = useState<SortOrder>('oldest');
  const [sortOpen, setSortOpen] = useState(false);
  const sortRef = useRef<HTMLDivElement>(null);
  const [page, setPage] = useState(1);
  const [loadError, setLoadError] = useState<unknown>(null);
  const [loaded, setLoaded] = useState(false);
  const [reviewItem, setReviewItem] = useState<any | null>(null);

  useEffect(() => {
    if (!sortOpen) return;
    const onMouseDown = (e: MouseEvent) => {
      if (sortRef.current && !sortRef.current.contains(e.target as Node)) setSortOpen(false);
    };
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setSortOpen(false);
    };
    document.addEventListener('mousedown', onMouseDown);
    document.addEventListener('keydown', onKeyDown);
    return () => {
      document.removeEventListener('mousedown', onMouseDown);
      document.removeEventListener('keydown', onKeyDown);
    };
  }, [sortOpen]);

  const loadDesk = useCallback(() => {
    return api('/document-desk')
      .then(data => {
        setItems(Array.isArray(data) ? data : []);
        setLoaded(true);
        setLoadError(null);
      })
      .catch(setLoadError);
  }, []);

  useEffect(() => {
    loadDesk();
  }, [rows, loadDesk]);

  const enriched = useMemo(
    () =>
      items.map(d => {
        const bucket = classifyDocument(d);
        const stageLabel = resolveFormStageLabel(d);
        const info = statusDisplay(d, bucket, isDeskAdmin);
        const ts = new Date(d.statusAt || d.decided_at || d.latest_uploaded_at || d.updated_at || d.created_at || 0).getTime();
        return {
          ...d,
          bucket,
          stageLabel,
          statusTitle: info.title,
          statusSubtitle: info.subtitle,
          activityTs: Number.isFinite(ts) ? ts : 0,
        };
      }),
    [items, isDeskAdmin],
  );

  const stageOptions = useMemo(() => deriveStageOptions(enriched, d => d.stageLabel), [enriched]);

  const scopedItems = useMemo(() => {
    return enriched.filter(d => {
      if (stageFilter !== 'ALL' && d.stageLabel !== stageFilter) return false;
      if (!matchesSearchFields(search, [d.company_name, d.application_number || d.application_id, d.document_name, d.document_code])) {
        return false;
      }
      return true;
    });
  }, [enriched, stageFilter, search]);

  const counts = useMemo(() => {
    let needsAction = 0;
    let needsChanges = 0;
    let waitingVerification = 0;
    let missingFile = 0;
    let verified = 0;
    for (const d of scopedItems) {
      if (d.bucket === 'NEEDS_ACTION') needsAction += 1;
      else if (d.bucket === 'NEEDS_CHANGES') needsChanges += 1;
      else if (d.bucket === 'WAITING_VERIFICATION') waitingVerification += 1;
      else if (d.bucket === 'MISSING_FILE') missingFile += 1;
      else if (d.bucket === 'VERIFIED') verified += 1;
    }
    return {
      NEEDS_ACTION: needsAction,
      NEEDS_CHANGES: needsChanges,
      WAITING_VERIFICATION: waitingVerification,
      MISSING_FILE: missingFile,
      VERIFIED: verified,
      ALL: scopedItems.length,
    };
  }, [scopedItems]);

  const filtered = useMemo(() => {
    const list = scopedItems.filter(d => {
      if (statusCard !== 'ALL' && d.bucket !== statusCard) return false;
      return true;
    });

    const PRIORITY_RANK: Record<CanonicalStatus, number> = {
      NEEDS_ACTION: 0,
      NEEDS_CHANGES: 1,
      WAITING_VERIFICATION: 2,
      MISSING_FILE: 3,
      VERIFIED: 4,
    };

    return [...list].sort((a, b) => {
      if (sortOrder === 'status') {
        const pr = PRIORITY_RANK[a.bucket as CanonicalStatus] - PRIORITY_RANK[b.bucket as CanonicalStatus];
        if (pr !== 0) return pr;
        return a.activityTs - b.activityTs;
      }
      if (sortOrder === 'company') {
        const cmp = String(a.company_name || '').localeCompare(String(b.company_name || ''));
        if (cmp !== 0) return cmp;
        return a.activityTs - b.activityTs;
      }
      if (sortOrder === 'newest') return b.activityTs - a.activityTs;
      return a.activityTs - b.activityTs;
    });
  }, [scopedItems, statusCard, sortOrder]);

  useEffect(() => {
    setPage(1);
  }, [statusCard, stageFilter, search, sortOrder]);

  const totalPages = Math.max(1, Math.ceil(filtered.length / PAGE_SIZE));
  const currentPage = Math.min(page, totalPages);
  const startOffset = (currentPage - 1) * PAGE_SIZE;
  const visible = filtered.slice(startOffset, startOffset + PAGE_SIZE);
  const showingFrom = filtered.length ? startOffset + 1 : 0;
  const showingTo = Math.min(filtered.length, startOffset + visible.length);
  const pageButtons = buildPageRange(currentPage, totalPages);
  const activeCard = CARD_META.find(c => c.key === statusCard) || CARD_META[CARD_META.length - 1];

  const handleExport = () => {
    if (!filtered.length) return;
    const data = filtered.map(d => ({
      Document: d.document_name || '',
      Code: /^CUSTOM_/i.test(String(d.document_code || '')) ? 'CUSTOM' : (d.document_code || ''),
      Requirement: d.is_mandatory ? 'Required' : 'Optional',
      Company: d.company_name || '',
      'Application Number': d.application_number || d.application_id || '',
      Stage: d.stageLabel,
      Owner: shortOwnerBadge(d.assigned_role),
      Files: Number(d.file_count || 0),
      Status: d.statusTitle,
      Details: d.statusSubtitle,
    }));
    const ws = XLSX.utils.json_to_sheet(safeSheetRows(data));
    ws['!cols'] = [{wch: 36}, {wch: 16}, {wch: 12}, {wch: 30}, {wch: 22}, {wch: 14}, {wch: 10}, {wch: 8}, {wch: 20}, {wch: 32}];
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, ws, 'Document Desk');
    XLSX.writeFile(wb, 'document-desk-export.xlsx');
  };

  // nothing to show yet: the error screen instead of an empty list
  if (loadError && !loaded) return <ErrorPage error={loadError} />;

  return (
    <>
      <PageHeading page="Document desk" />
      <div className="dd-wrap">
        <div className="dd-stats-grid" role="tablist" aria-label="Document status filters">
          {CARD_META.map(card => (
            <button
              key={card.key}
              type="button"
              role="tab"
              aria-selected={statusCard === card.key}
              className={`dd-stat-card ${statusCard === card.key ? 'is-active' : ''}`}
              onClick={() => setStatusCard(card.key)}
            >
              <span className="dd-stat-label">{card.label}</span>
              <div className="dd-stat-value-row">
                <strong className={`dd-stat-count ${card.toneClass || ''}`}>{counts[card.key]}</strong>
                <span className="dd-stat-sub">
                  {card.key === 'NEEDS_ACTION' && isDeskAdmin ? 'Pending approval' : card.sub}
                </span>
              </div>
            </button>
          ))}
        </div>

        <div className="dd-toolbar">
          <div className="dd-toolbar-left">
            <div className="dd-search">
              <Search size={15} className="dd-search-icon" />
              <input
                type="text"
                id="document-desk-search"
                name="documentDeskSearch"
                aria-label="Search documents"
                placeholder="Search company, FAP number or document..."
                value={search}
                onChange={e => setSearch(e.target.value)}
              />
              {search && (
                <button
                  type="button"
                  className="dd-search-clear"
                  aria-label="Clear search"
                  onClick={() => setSearch('')}
                >
                  <X size={13} />
                </button>
              )}
            </div>

            <div className="dd-select-wrap">
              <select
                className="dd-select"
                id="document-desk-stage-filter"
                name="documentDeskStageFilter"
                aria-label="Filter stage"
                value={stageFilter}
                onChange={e => setStageFilter(e.target.value)}
              >
                <option value="ALL">All stages</option>
                {stageOptions.map(st => (
                  <option value={st} key={st}>
                    {st}
                  </option>
                ))}
              </select>
              <ChevronDown size={14} className="dd-select-chevron" aria-hidden="true" />
            </div>

            <div className="dd-sort-wrap" ref={sortRef}>
              <button
                type="button"
                className={`dd-sort-btn ${sortOpen ? 'is-open' : ''}`}
                aria-haspopup="menu"
                aria-expanded={sortOpen}
                aria-label="Sort documents"
                onClick={() => setSortOpen(o => !o)}
              >
                <span>Sort: {SORT_OPTIONS.find(o => o.key === sortOrder)?.label || 'Oldest first'}</span>
                <ChevronDown size={14} />
              </button>

              {sortOpen && (
                <div className="dd-sort-menu" role="menu" aria-label="Sort by">
                  <div className="dd-sort-header">SORT BY</div>
                  {SORT_OPTIONS.map(opt => {
                    const selected = sortOrder === opt.key;
                    return (
                      <button
                        key={opt.key}
                        type="button"
                        role="menuitemradio"
                        aria-checked={selected}
                        className={`dd-sort-item ${selected ? 'is-selected' : ''}`}
                        onClick={() => {
                          setSortOrder(opt.key);
                          setSortOpen(false);
                        }}
                      >
                        <span>{opt.label}</span>
                        {selected && <Check size={15} strokeWidth={2.5} className="dd-sort-check" />}
                      </button>
                    );
                  })}
                </div>
              )}
            </div>
          </div>

          <button
            type="button"
            className="dd-export-btn"
            disabled={!filtered.length}
            onClick={handleExport}
          >
            <Download size={14} />
            Export
          </button>
        </div>

        {loadError ? <div className="error">{(loadError as Error).message}</div> : null}

        <section className="dd-panel">
          <div className="dd-table-scroll">
            <table className="dd-table">
              <thead>
                <tr>
                  <th>DOCUMENT - {activeCard.headerLabel}</th>
                  <th>APPLICATION</th>
                  <th>STAGE</th>
                  <th>OWNER</th>
                  <th>FILES</th>
                  <th>STATUS</th>
                  <th>ACTION</th>
                </tr>
              </thead>
              <tbody>
                {visible.map(d => {
                  const fileCount = Number(d.file_count || 0);
                  const bucketClass = d.bucket.toLowerCase();
                  return (
                    <tr
                      key={d.checklist_id}
                      onClick={() => setReviewItem(d)}
                      tabIndex={0}
                      onKeyDown={e => {
                        if (e.key === 'Enter' || e.key === ' ') {
                          e.preventDefault();
                          setReviewItem(d);
                        }
                      }}
                    >
                      <td>
                        <div className="dd-doc-cell">
                          <span className={`dd-status-icon is-${bucketClass}`} aria-hidden="true">
                            {d.bucket === 'NEEDS_CHANGES' && (
                              <svg width="14" height="14" viewBox="0 0 14 14" fill="none" aria-hidden="true">
                                <path d="M7 3.2v4.3" stroke="currentColor" strokeWidth="2.1" strokeLinecap="round" />
                                <circle cx="7" cy="10.4" r="1.15" fill="currentColor" />
                              </svg>
                            )}
                            {d.bucket === 'VERIFIED' && <Check size={14} strokeWidth={2.75} />}
                            {(d.bucket === 'NEEDS_ACTION' || d.bucket === 'WAITING_VERIFICATION') && <Clock size={14} strokeWidth={2.2} />}
                          </span>
                          <div>
                            <div className="dd-doc-title">{d.document_name}</div>
                            <div className="dd-doc-meta">
                              <span className="dd-code-pill">
                                {/^CUSTOM_/i.test(String(d.document_code || '')) ? 'CUSTOM' : d.document_code}
                              </span>
                              <span className="dd-req-text">{d.is_mandatory ? 'Required' : 'Optional'}</span>
                            </div>
                          </div>
                        </div>
                      </td>
                      <td>
                        <div className="dd-app-cell">
                          <div className="dd-company-name">{d.company_name || '—'}</div>
                          <div className="dd-app-num">{d.application_number || d.application_id}</div>
                        </div>
                      </td>
                      <td>
                        <span className="dd-stage-text">{d.stageLabel}</span>
                      </td>
                      <td>
                        <span className="dd-owner-pill">{shortOwnerBadge(d.assigned_role)}</span>
                      </td>
                      <td>
                        {fileCount > 0 ? (
                          <span className="dd-file-pill">
                            <Paperclip size={12} />
                            {fileCount} {fileCount === 1 ? 'file' : 'files'}
                          </span>
                        ) : (
                          <span className="dd-empty-dash">—</span>
                        )}
                      </td>
                      <td>
                        <div className="dd-status-cell">
                          <div className={`dd-status-title is-${bucketClass}`}>{d.statusTitle}</div>
                          <div className="dd-status-sub">{d.statusSubtitle}</div>
                        </div>
                      </td>
                      <td className="dd-action-cell">
                        <button
                          type="button"
                          className="dd-review-btn"
                          onClick={e => {
                            e.stopPropagation();
                            setReviewItem(d);
                          }}
                        >
                          Review
                        </button>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>

            {!visible.length && (
              <div className="dd-empty-state">
                <FolderCheck size={28} />
                <h3>{items.length ? 'No checklist items found' : 'No documents assigned to you'}</h3>
                <p>
                  {items.length
                    ? 'Try another filter or search query.'
                    : 'Documents routed to your approval authorities across applications will appear here.'}
                </p>
              </div>
            )}
          </div>

          <div className="dd-footer">
            <span className="dd-footer-info">
              {filtered.length ? `Showing ${showingFrom}–${showingTo} of ${filtered.length}` : 'Showing 0 of 0'}
            </span>

            {totalPages > 1 && (
              <div className="dd-page-nav" role="navigation" aria-label="Document desk pagination">
                <button
                  type="button"
                  className="dd-page-btn"
                  disabled={currentPage <= 1}
                  aria-label="Previous page"
                  onClick={() => setPage(p => Math.max(1, p - 1))}
                >
                  <ChevronLeft size={14} />
                </button>

                {pageButtons.map((item, idx) =>
                  item === 'ellipsis' ? (
                    <span key={`e-${idx}`} className="dd-page-ellipsis">
                      …
                    </span>
                  ) : (
                    <button
                      key={item}
                      type="button"
                      className={`dd-page-btn ${item === currentPage ? 'is-active' : ''}`}
                      aria-current={item === currentPage ? 'page' : undefined}
                      onClick={() => setPage(item)}
                    >
                      {item}
                    </button>
                  ),
                )}

                <button
                  type="button"
                  className="dd-page-btn"
                  disabled={currentPage >= totalPages}
                  aria-label="Next page"
                  onClick={() => setPage(p => Math.min(totalPages, p + 1))}
                >
                  <ChevronRight size={14} />
                </button>
              </div>
            )}
          </div>
        </section>

        {reviewItem && (
          <DocumentDeskReviewDrawer
            item={reviewItem}
            ownerBadge={shortOwnerBadge(reviewItem.assigned_role)}
            stageLabel={reviewItem.stageLabel}
            onClose={() => setReviewItem(null)}
            onOpenApplication={(appId, tab, stageCode) => open(appId, tab, stageCode)}
            onDecisionDone={async () => {
              await Promise.all([loadDesk(), reload(), refreshInboxCount()]);
            }}
          />
        )}
      </div>
    </>
  );
}
