import {type SystemActivity} from '@/modules/crm/activity/lib/types';
import '@/modules/crm/applications/components/ApplicationTable.css';
import {DateRangeFilter} from '@/modules/crm/applications/components/DateRangeFilter';
import {CrmPageLoading} from '@/modules/crm/shell/components/CrmPageLoading';
import {PageHeading} from '@/modules/crm/shell/components/PageHeading';
import {ErrorPage} from '@/shared/ui/ErrorPage';
import {CustomerDetailView} from '@/modules/crm/customers/components/CustomerDetailView';
import {MultiSelectFilter} from '@/shared/ui/MultiSelectFilter';
import {Pagination} from '@/shared/ui/Pagination';
import {useMasterData} from '@/shared/master-data';
import {label} from '@liugong/shared';
import {
  ArrowUpDown,
  Check,
  Download,
  Minus,
  Search,
  X,
} from 'lucide-react';
import {useEffect, useMemo, useState} from 'react';
import {useNavigate, useParams} from 'react-router';
import * as XLSX from 'xlsx';
import {customerGroupKey, branchName, cleanStageName, formatNpwpDisplay, formatShortDate, segmentBadgeClass} from '@/modules/crm/customers/lib/customer-format';
import {safeSheetRows} from '@/shared/lib/spreadsheet';
import {matchesDateRange, matchesMultiSelect, normalizeSearchQuery} from '@/shared/lib/table-filters';
import './CustomerDirectory.css';

// Kept for older importers (DocumentDesk); the helpers live in customers/lib/customer-format.
export {branchName, cleanStageName, formatNpwpDisplay, formatShortDate, segmentBadgeClass};

const customerNumber = (n?: number | null) => (n ? String(n).padStart(3, '0') : '');

type SortField = 'code' | 'company' | 'apps' | 'since';

export function CustomerDirectory({
  customers,
  rows,
  user,
  activities = [],
  open,
  startNewApplication,
  notify,
  dataLoaded = true,
  loading = false,
  loadError = null,
  onRetry,
}: {
  customers: any[];
  rows: any[];
  user: any;
  activities?: SystemActivity[];
  open: (id: string, tab?: number) => void;
  startNewApplication?: (customerId?: string) => void;
  notify: (msg: string) => void;
  /** False until the customers are loaded: an unknown key then waits instead of showing 'Customer not found'. */
  dataLoaded?: boolean;
  loading?: boolean;
  /** What the last load failed with: an unknown key then shows that problem instead of 'Customer not found'. */
  loadError?: unknown;
  onRetry?: () => void;
}) {
  const [search, setSearch] = useState('');
  const [selectedSegments, setSelectedSegments] = useState<string[]>([]);
  const [selectedBranches, setSelectedBranches] = useState<string[]>([]);
  const [dateFrom, setDateFrom] = useState<Date | null>(null);
  const [dateTo, setDateTo] = useState<Date | null>(null);
  // Newest customer first until a column header is clicked
  const [sort, setSort] = useState<{field: SortField; order: 'asc' | 'desc'}>({field: 'since', order: 'desc'});
  const [page, setPage] = useState(0);
  const [pageSize, setPageSize] = useState(10);
  const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set());
  const navigate = useNavigate();
  const master = useMasterData();
  const {customerKey} = useParams<{customerKey?: string}>();

  const enriched = useMemo(() => {
    const groups = new Map<string, any[]>();
    for (const c of customers) {
      const key = customerGroupKey(c);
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
      const branchCode =
        latestApp?.branchCode || latestApp?.branch_code || records.map(r => r.branchCode).find(Boolean) || '';
      // shown, filtered and exported by name
      const branch = branchCode ? branchName(master, branchCode) : '—';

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
        firstAppTs: firstAppTs && !isNaN(firstAppTs) ? firstAppTs : null,
        branch,
      };
    });
  }, [customers, rows, master]);

  // Only the segments some customer has, in the usual order
  const segmentList = useMemo(() => {
    const present = [...new Set<string>(enriched.map(c => c.typeLabel).filter(Boolean))];
    const preferredOrder = ['Corporate', 'Commercial', 'Micro', 'Makro'];
    return [...preferredOrder.filter(k => present.includes(k)), ...present.filter(k => !preferredOrder.includes(k))];
  }, [enriched]);

  const branchList = useMemo(
    () => [...new Set<string>(enriched.map(c => c.branch).filter(b => b !== '—'))].sort(),
    [enriched],
  );

  const filteredAndSorted = useMemo(() => {
    const term = normalizeSearchQuery(search);
    const termDigits = term.replace(/\D/g, '');
    const list = enriched.filter(c => {
      // Every option ticked is the same as none: customers without a segment or branch stay in the list
      if (!matchesMultiSelect(selectedSegments, c.typeLabel, segmentList.length)) return false;
      if (!matchesMultiSelect(selectedBranches, c.branch, branchList.length)) return false;
      // Date range on "Customer Since", both days included
      if (!matchesDateRange(c.createdTs, dateFrom, dateTo)) return false;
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

    const direction = sort.order === 'asc' ? 1 : -1;
    list.sort((a, b) => {
      const cmp =
        sort.field === 'company'
          ? (a.companyName || '').localeCompare(b.companyName || '')
          : sort.field === 'code'
            ? (a.customerNo || 0) - (b.customerNo || 0)
            : sort.field === 'apps'
              ? a.appCount - b.appCount
              : (a.createdTs || 0) - (b.createdTs || 0);
      // Equal values: newest customer first
      return cmp * direction || (b.createdTs || 0) - (a.createdTs || 0);
    });

    return list;
  }, [enriched, search, segmentList, branchList, selectedSegments, selectedBranches, dateFrom, dateTo, sort]);

  useEffect(() => {
    setPage(0);
  }, [search, selectedSegments, selectedBranches, dateFrom, dateTo, sort, pageSize]);

  const totalPages = Math.max(1, Math.ceil(filteredAndSorted.length / pageSize));
  const currentPage = Math.min(page, totalPages - 1);
  const visible = filteredAndSorted.slice(currentPage * pageSize, (currentPage + 1) * pageSize);

  // Selection, as in the application list: the header box ticks the page, the bulk bar can take every filtered row
  const allVisibleSelected = visible.length > 0 && visible.every(c => selectedIds.has(c.groupKey));
  const someSelected = selectedIds.size > 0 && !allVisibleSelected;
  const toggleSelectAll = () =>
    setSelectedIds(allVisibleSelected ? new Set() : new Set(visible.map(c => c.groupKey)));
  const selectAllFiltered = () => setSelectedIds(new Set(filteredAndSorted.map(c => c.groupKey)));
  const clearSelection = () => setSelectedIds(new Set());
  const toggleSelect = (key: string) =>
    setSelectedIds(prev => {
      const next = new Set(prev);
      if (next.has(key)) next.delete(key);
      else next.add(key);
      return next;
    });
  // In the order on screen; ticked rows a filter now hides come last
  const selectedRows = [
    ...filteredAndSorted.filter(c => selectedIds.has(c.groupKey)),
    ...enriched.filter(c => selectedIds.has(c.groupKey) && !filteredAndSorted.includes(c)),
  ];

  const exportCustomers = (targets: typeof enriched, filename: string) => {
    if (!targets.length) return;
    const data = targets.map(c => ({
      Customer: customerNumber(c.customerNo),
      'Company Name': c.companyName || '',
      Category: c.typeLabel || '',
      NIB: c.nib || '',
      NPWP: c.npwp ? formatNpwpDisplay(c.npwp) : '',
      Apps: c.appCount,
      Branch: c.branch === '—' ? '' : c.branch,
      'Customer Since': c.createdTs ? formatShortDate(c.createdTs) : '',
    }));
    const worksheet = XLSX.utils.json_to_sheet(safeSheetRows(data));
    worksheet['!cols'] = [{wch: 12}, {wch: 36}, {wch: 14}, {wch: 18}, {wch: 24}, {wch: 8}, {wch: 18}, {wch: 16}];
    const workbook = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(workbook, worksheet, 'Customers');
    XLSX.writeFile(workbook, filename);
    notify(`Exported ${targets.length} customers`);
  };

  // A second click on the same column flips the order; codes and names start ascending, counts and dates high to low
  const handleSort = (field: SortField) =>
    setSort(prev => ({
      field,
      order:
        prev.field === field ? (prev.order === 'asc' ? 'desc' : 'asc') : field === 'code' || field === 'company' ? 'asc' : 'desc',
    }));
  const ariaSort = (field: SortField) =>
    sort.field !== field ? undefined : sort.order === 'asc' ? ('ascending' as const) : ('descending' as const);

  const hasActiveFilters =
    search.trim().length > 0 ||
    selectedSegments.length > 0 ||
    selectedBranches.length > 0 ||
    dateFrom !== null ||
    dateTo !== null;

  const clearAllFilters = () => {
    setSearch('');
    setSelectedSegments([]);
    setSelectedBranches([]);
    setDateFrom(null);
    setDateTo(null);
  };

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

  // a key that matches no customer: say so, as for an unknown application, instead of showing the list under its URL (BUG-012)
  if (decodedKey) {
    if (!dataLoaded || (loadError && loading)) return <CrmPageLoading label="Loading customer..." />;
    // the customers could not be loaded, so nobody knows whether this one exists
    if (loadError)
      return (
        <ErrorPage error={loadError} subject="Customer" onRetry={onRetry} homeHref="/crm-dashboard/customers" homeLabel="Back to customers" />
      );
    return <ErrorPage kind="data-not-found" subject="Customer" homeHref="/crm-dashboard/customers" homeLabel="Back to customers" />;
  }

  return (
    <div className="cust-list">
      <PageHeading page="Customers" exportButton onExport={() => exportCustomers(filteredAndSorted, 'customers-export.xlsx')} />

      {/* The same card, toolbar, table and footer as the application list */}
      <section className="app-table-panel">
        {selectedIds.size > 0 ? (
          <div className="app-bulk-toolbar">
            <div className="app-bulk-left">
              <button
                type="button"
                className="app-bulk-check-btn"
                onClick={clearSelection}
                title="Clear selection"
                aria-label="Clear selection"
              >
                {allVisibleSelected && selectedIds.size >= filteredAndSorted.length ? (
                  <Check size={12} strokeWidth={3} />
                ) : (
                  <Minus size={12} strokeWidth={3} />
                )}
              </button>
              <span className="app-bulk-count">{selectedIds.size} selected</span>
              <span className="app-bulk-divider" />
              {selectedIds.size < filteredAndSorted.length ? (
                <button type="button" className="app-bulk-select-all-link" onClick={selectAllFiltered}>
                  Select all {filteredAndSorted.length} customers
                </button>
              ) : (
                <span className="app-bulk-all-selected-label">All {filteredAndSorted.length} customers selected</span>
              )}
            </div>

            <div className="app-bulk-actions">
              <button
                type="button"
                className="app-bulk-btn"
                onClick={() => exportCustomers(selectedRows, 'customers-selected.xlsx')}
              >
                <Download size={14} />
                <span>Export selected</span>
              </button>
              <span className="app-bulk-divider" />
              <button type="button" className="app-bulk-btn app-bulk-btn--clear" onClick={clearSelection}>
                Clear selection
              </button>
            </div>
          </div>
        ) : (
          <div className="app-table-toolbar">
            <div className="app-table-search">
              <Search size={15} className="app-table-search-icon" />
              <input
                type="text"
                id="customer-search"
                name="customerSearch"
                aria-label="Search customer"
                placeholder="Search company, NIB or NPWP"
                value={search}
                onChange={e => setSearch(e.target.value)}
              />
              {search && (
                <button
                  type="button"
                  className="app-table-search-clear"
                  onClick={() => setSearch('')}
                  title="Clear search"
                  aria-label="Clear search"
                >
                  <X size={14} />
                </button>
              )}
            </div>

            <MultiSelectFilter
              label="Category"
              noun={['category', 'categories']}
              options={segmentList}
              selected={selectedSegments}
              onChange={setSelectedSegments}
            />

            <MultiSelectFilter
              label="Branch"
              noun={['branch', 'branches']}
              options={branchList}
              selected={selectedBranches}
              onChange={setSelectedBranches}
              searchable
            />

            <DateRangeFilter
              from={dateFrom}
              to={dateTo}
              footerLabel="Customer since"
              onChange={(from, to) => {
                setDateFrom(from);
                setDateTo(to);
              }}
            />

            {hasActiveFilters && (
              <button type="button" className="app-table-clear-all" onClick={clearAllFilters}>
                Clear all
              </button>
            )}
          </div>
        )}

        <div className="app-table-container">
          <table className="app-table">
            <thead>
              <tr>
                <th className="th-checkbox">
                  <input name="selectAllCustomers"
                    type="checkbox"
                    className="app-table-checkbox"
                    checked={allVisibleSelected}
                    ref={el => {
                      if (el) el.indeterminate = someSelected;
                    }}
                    onChange={toggleSelectAll}
                    aria-label="Select all rows"
                  />
                </th>
              <th className="sortable" aria-sort={ariaSort('code')} onClick={() => handleSort('code')}>
                <span style={{display: 'inline-flex', alignItems: 'center', gap: '4px'}}>
                  CUSTOMER <ArrowUpDown size={12} />
                </span>
              </th>
              <th className="sortable" aria-sort={ariaSort('company')} onClick={() => handleSort('company')}>
                <span style={{display: 'inline-flex', alignItems: 'center', gap: '4px'}}>
                  COMPANY NAME <ArrowUpDown size={12} />
                </span>
              </th>
              <th>CATEGORY</th>
              <th>NIB</th>
              <th>NPWP</th>
              <th className="sortable" aria-sort={ariaSort('apps')} onClick={() => handleSort('apps')}>
                <span style={{display: 'inline-flex', alignItems: 'center', gap: '4px'}}>
                  APPS <ArrowUpDown size={12} />
                </span>
              </th>
              <th>BRANCH</th>
              <th className="sortable" aria-sort={ariaSort('since')} onClick={() => handleSort('since')}>
                <span style={{display: 'inline-flex', alignItems: 'center', gap: '4px'}}>
                  CUSTOMER SINCE <ArrowUpDown size={12} />
                </span>
              </th>
              </tr>
            </thead>
            <tbody>
              {visible.map(c => {
                const isSelected = selectedIds.has(c.groupKey);
                return (
                  <tr
                    key={c.groupKey}
                    className="app-table-row"
                    onClick={() => navigate(`/crm-dashboard/customers/${encodeURIComponent(c.primaryId || c.groupKey)}`)}
                    tabIndex={0}
                    onKeyDown={e => {
                      if (e.target === e.currentTarget && (e.key === 'Enter' || e.key === ' ')) {
                        e.preventDefault();
                        navigate(`/crm-dashboard/customers/${encodeURIComponent(c.primaryId || c.groupKey)}`);
                      }
                    }}
                    style={isSelected ? {backgroundColor: '#f1f5f9'} : undefined}
                  >
                    <td className="td-checkbox" onClick={e => e.stopPropagation()}>
                      <input name={`selectCustomer-${c.groupKey}`}
                        type="checkbox"
                        className="app-table-checkbox"
                        checked={isSelected}
                        onChange={() => toggleSelect(c.groupKey)}
                        aria-label={`Select ${c.companyName || customerNumber(c.customerNo)}`}
                      />
                    </td>
                    <td className="app-cell-application">{customerNumber(c.customerNo) || '–'}</td>
                    <td className="app-cell-company">{c.companyName || '–'}</td>
                    <td>
                      {c.typeLabel ? (
                        <span className={`cust-seg-badge ${segmentBadgeClass(c.typeLabel)}`}>{c.typeLabel}</span>
                      ) : (
                        '–'
                      )}
                    </td>
                    <td>{c.nib || '–'}</td>
                    <td>{c.npwp ? formatNpwpDisplay(c.npwp) : '–'}</td>
                    <td>{c.appCount}</td>
                    <td>
                      <span className="app-cell-branch">{c.branch === '—' ? '–' : c.branch}</span>
                    </td>
                    <td className="app-cell-date">{c.createdTs ? formatShortDate(c.createdTs) : '–'}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>

          {!visible.length && (
            <div className="app-table-empty-state">
              <div className="app-table-empty-icon-wrap">
                <Search size={22} className="app-table-empty-search-icon" />
              </div>
              <h3 className="app-table-empty-title">
                {search.trim()
                  ? `No customers match "${search.trim()}"`
                  : hasActiveFilters
                    ? 'No customers match the selected filters'
                    : 'No customers yet'}
              </h3>
              <p className="app-table-empty-desc">
                Check the spelling, or search by customer number, company name, NIB or NPWP. New customers are created with
                their first application.
              </p>
              <div className="app-table-empty-actions">
                {search.trim() ? (
                  <button type="button" className="app-table-empty-btn-primary" onClick={() => setSearch('')}>
                    Clear search
                  </button>
                ) : null}
                {hasActiveFilters && (
                  <button type="button" className="app-table-empty-btn-secondary" onClick={clearAllFilters}>
                    Reset all filters
                  </button>
                )}
                {startNewApplication && (
                  <button type="button" className="app-table-empty-btn-secondary" onClick={() => startNewApplication()}>
                    New application
                  </button>
                )}
              </div>
            </div>
          )}
        </div>

        <div className="app-table-footer">
          <div>
            Showing{' '}
            {filteredAndSorted.length ? (
              <>
                {currentPage * pageSize + 1}–{Math.min((currentPage + 1) * pageSize, filteredAndSorted.length)} of{' '}
                <strong style={{color: '#0f172a'}}>{filteredAndSorted.length}</strong> customers
              </>
            ) : (
              '0 customers'
            )}
          </div>

          <Pagination
            total={filteredAndSorted.length}
            page={currentPage}
            pageSize={pageSize}
            onPage={setPage}
            onPageSize={size => {
              setPageSize(Number(size));
              setPage(0);
            }}
          />
        </div>
      </section>
    </div>
  );
}
