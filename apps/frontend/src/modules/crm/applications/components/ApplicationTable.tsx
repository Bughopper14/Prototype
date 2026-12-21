import {
  ArrowUpDown,
  Check,
  Circle,
  CircleAlert,
  CircleCheck,
  Clock,
  Download,
  HelpCircle,
  Minus,
  Search,
  Users,
  X,
} from 'lucide-react';
import {useSearchParams} from 'react-router';
import {forwardRef, useCallback, useEffect, useImperativeHandle, useMemo, useRef, useState} from 'react';
import {useCrm} from '@/modules/crm/shell/components/CrmProvider';
import {api} from '@/shared/lib/api';
import {hasAuthority} from '@/shared/lib/auth';
import {useMasterData} from '@/shared/master-data';
import {Modal} from '@/shared/ui/Modal';
import {DateRangeFilter} from './DateRangeFilter';
import './ApplicationTable.css';
import {formatNumberId} from '@/shared/lib/format';
import {matchesDateRange, matchesMultiSelect, matchesSearchFields} from '@/shared/lib/table-filters';
import {useClickOutside, useExclusivePopover} from '@/shared/lib/useClickOutside';
import {useEscapeKey} from '@/shared/lib/useEscapeKey';
import {useViewportPopoverPosition} from '@/shared/lib/useViewportPopoverPosition';
import {MultiSelectFilter} from '@/shared/ui/MultiSelectFilter';
import {Pagination} from '@/shared/ui/Pagination';
import {UserTeamFilter} from './application-table/UserTeamFilter';
import {exportApplicationsToExcel} from './application-table/application-export';
import {QuickViewPanel} from './application-table/QuickViewPanel';
import {STAGE_OPTIONS, STATUS_OPTIONS, getStageTargetTab, matchesStageOption, type StageItem} from './application-table/stage-model';
import {HalfCircleIcon, StagePill} from './application-table/StageHoverCard';
import {formatDisplayDate, getInitials, resolveBranchName} from './application-table/table-helpers';

export {STAGE_OPTIONS, STATUS_OPTIONS, matchesStageOption};
export type {StageDocItem, StageItem} from './application-table/stage-model';

export interface ApplicationTableHandle {
  exportApplicationToExcel: () => void;
}

export interface ApplicationTableProps {
  rows: any[];
  open: (id: string, tab?: number) => void;
  compact?: boolean;
  highlightId?: string | null;
  onViewAll?: () => void;
}

export const ApplicationTable = forwardRef<ApplicationTableHandle, ApplicationTableProps>(
  function ApplicationTable(
    {
      rows,
      open,
      compact = false,
      highlightId,
      onViewAll,
    },
    ref
  ) {
  const master = useMasterData();
  const {reload, user, startNewApplication} = useCrm();
  // the server lets only these authorities change the PIC (applications.controller.ts AUTH.bulkChangePic): nobody else is offered the action (BUG-010)
  const canChangePic = hasAuthority(user, 'CRM_APPLICATION_EDIT') || hasAuthority(user, 'CRM_APPLICATION_CREATE');
  const [search, setSearch] = useState('');
  const [selectedBranches, setSelectedBranches] = useState<string[]>([]);

  // Stage & Status Filter
  // the Overview pipeline opens this list with ?stage=<workflow stage code>; unknown codes are ignored
  const [searchParams] = useSearchParams();
  const [selectedStage, setSelectedStage] = useState<string | null>(() => {
    const code = searchParams.get('stage');
    if (!code) return null;
    return STAGE_OPTIONS.find(o => matchesStageOption({code, name: ''} as StageItem, o.key))?.key ?? null;
  });
  const [selectedStatuses, setSelectedStatuses] = useState<string[]>([]);
  const [stagePopoverOpen, setStagePopoverOpen] = useState(false);
  const [tempStage, setTempStage] = useState<string>('');
  const [tempStatuses, setTempStatuses] = useState<Set<string>>(new Set());
  const stagePopoverRef = useRef<HTMLDivElement>(null);
  const stagePanelRef = useRef<HTMLDivElement>(null);

  // User & Team Filter
  const [usersData, setUsersData] = useState<{
    users: { id: number; username: string; fullName: string | null; deptId: number | null; departmentName: string | null; departmentCode: string | null; roleName?: string | null }[];
    departments: { id: number; code: string; name: string }[];
  }>({ users: [], departments: [] });
  const [selectedUserIds, setSelectedUserIds] = useState<number[]>([]);

  // Date Range Filter
  const [dateFrom, setDateFrom] = useState<Date | null>(null);
  const [dateTo, setDateTo] = useState<Date | null>(null);

  const APP_PAGINATION_KEY = 'crm.applicationsTable.pagination';
  const readStoredPagination = (): {page?: number; pageSize?: number} => {
    if (compact || typeof window === 'undefined') return {};
    try {
      return JSON.parse(sessionStorage.getItem(APP_PAGINATION_KEY) || '{}') || {};
    } catch {
      return {};
    }
  };
  const [pageSize, setPageSize] = useState<number>(() => {
    if (compact) return 5;
    const stored = readStoredPagination();
    if ([10, 25, 50, 100].includes(Number(stored.pageSize))) return Number(stored.pageSize);
    return 10;
  });
  const [page, setPage] = useState<number>(() => {
    if (compact) return 0;
    const stored = readStoredPagination();
    if (Number.isInteger(stored.page) && Number(stored.page) >= 0) return Number(stored.page);
    return 0;
  });

  const persistPagination = useCallback(
    (nextPage: number, nextSize: number) => {
      if (compact) return;
      const safePage = Math.max(0, nextPage);
      try {
        sessionStorage.setItem(APP_PAGINATION_KEY, JSON.stringify({page: safePage, pageSize: nextSize}));
      } catch {}
    },
    [compact],
  );

  const goToPage = useCallback(
    (nextPage: number, nextSize = pageSize) => {
      const safePage = Math.max(0, nextPage);
      setPage(safePage);
      persistPagination(safePage, nextSize);
    },
    [pageSize, persistPagination],
  );
  const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set());
  const [quickViewApp, setQuickViewApp] = useState<any | null>(null);
  const [quickViewClosing, setQuickViewClosing] = useState(false);
  const quickViewCloseTimerRef = useRef<number | null>(null);
  const [changePicOpen, setChangePicOpen] = useState(false);
  const [mktPicOptions, setMktPicOptions] = useState<{id: number; name: string; username: string}[]>([]);
  const [mktPicLoading, setMktPicLoading] = useState(false);
  const [selectedNewPicId, setSelectedNewPicId] = useState<number | ''>('');
  const [picSearch, setPicSearch] = useState('');
  const [bulkBusy, setBulkBusy] = useState(false);
  const [bulkFeedback, setBulkFeedback] = useState<{type: 'success' | 'error'; message: string} | null>(null);
  const [sortField, setSortField] = useState<'company' | 'applied' | 'updated' | null>(null);
  const [sortOrder, setSortOrder] = useState<'asc' | 'desc'>('asc');

  const currentQuickViewApp = quickViewApp ? rows.find(r => r.id === quickViewApp.id) || quickViewApp : null;

  const openQuickView = useCallback((row: any) => {
    if (quickViewCloseTimerRef.current !== null) {
      window.clearTimeout(quickViewCloseTimerRef.current);
      quickViewCloseTimerRef.current = null;
    }
    setQuickViewClosing(false);
    setQuickViewApp(row);
  }, []);

  const closeQuickView = useCallback(() => {
    if (!quickViewApp || quickViewClosing) return;
    setQuickViewClosing(true);
    quickViewCloseTimerRef.current = window.setTimeout(() => {
      quickViewCloseTimerRef.current = null;
      setQuickViewApp(null);
      setQuickViewClosing(false);
    }, 220);
  }, [quickViewApp, quickViewClosing]);

  useEffect(() => {
    return () => {
      if (quickViewCloseTimerRef.current !== null) {
        window.clearTimeout(quickViewCloseTimerRef.current);
      }
    };
  }, []);

  useEscapeKey(closeQuickView, !!quickViewApp && !quickViewClosing);

  // Load users & departments from backend
  useEffect(() => {
    let alive = true;
    api('/users-and-departments')
      .then(res => {
        if (!alive) return;
        if (res && Array.isArray(res.users)) {
          setUsersData(res);
        }
      })
      .catch(() => {
        if (!alive) return;
        api('/marketing-pics')
          .then(data => {
            if (alive && Array.isArray(data)) {
              setUsersData({
                users: data.map((u: any) => ({
                  id: u.id,
                  username: u.username,
                  fullName: u.fullName || null,
                  deptId: null,
                  departmentName: u.departmentName || null,
                  departmentCode: u.departmentCode || null,
                })),
                departments: [],
              });
            }
          })
          .catch(() => {});
      });
    return () => {
      alive = false;
    };
  }, []);

  // Collect distinct branches only from existing application rows
  const branchList = useMemo(() => {
    const set = new Set<string>();
    for (const r of rows) {
      if (r.branch_code) set.add(r.branch_code);
    }
    return Array.from(set).sort();
  }, [rows]);

  // Stage filter visibility rule: hide Step 2 (ICLF) when all apps are still in Step 1, and only show stages present in current rows.
  const visibleStageOptions = useMemo(() => {
    if (!rows.length) {
      return STAGE_OPTIONS.filter(st => st.key !== 'ICLF');
    }
    const available = STAGE_OPTIONS.filter(st =>
      rows.some(r => Array.isArray(r.stages) && r.stages.some((s: StageItem) => matchesStageOption(s, st.key))),
    );
    return available.length > 0 ? available : STAGE_OPTIONS.filter(st => st.key !== 'ICLF');
  }, [rows]);

  useEffect(() => {
    if (selectedStage && rows.length > 0 && !visibleStageOptions.some(st => st.key === selectedStage)) {
      setSelectedStage(null);
      setSelectedStatuses([]);
    }
    if (tempStage && !visibleStageOptions.some(st => st.key === tempStage)) {
      setTempStage('');
    }
  }, [rows.length, visibleStageOptions, selectedStage, tempStage]);

  // Stage & Status Filter handlers
  const openStagePopover = () => {
    setTempStage(selectedStage && visibleStageOptions.some(st => st.key === selectedStage) ? selectedStage : '');
    setTempStatuses(new Set(selectedStatuses));
    setStagePopoverOpen(prev => !prev);
  };

  const handleSelectStage = (stageKey: string) => {
    setTempStage(stageKey);
    if (tempStatuses.size > 0) {
      setSelectedStage(stageKey);
      setSelectedStatuses(Array.from(tempStatuses));
    }
  };

  const toggleTempStatus = (key: string) => {
    setTempStatuses(prev => {
      const next = new Set(prev);
      if (next.has(key)) next.delete(key);
      else next.add(key);

      const stage = tempStage || selectedStage || '';
      if (next.size === 0 || !stage) {
        setSelectedStage(null);
        setSelectedStatuses([]);
      } else {
        setSelectedStage(stage);
        setSelectedStatuses(Array.from(next));
      }

      return next;
    });
  };

  const handleSelectAllStatuses = () => {
    let next: Set<string>;
    if (tempStatuses.size === STATUS_OPTIONS.length) {
      next = new Set();
    } else {
      next = new Set(STATUS_OPTIONS.map(s => s.key));
    }
    setTempStatuses(next);

    const stage = tempStage || selectedStage || '';
    if (next.size === 0 || !stage) {
      setSelectedStage(null);
      setSelectedStatuses([]);
    } else {
      setSelectedStage(stage);
      setSelectedStatuses(Array.from(next));
    }
  };

  const handleClearStageFilter = () => {
    setTempStage('');
    setTempStatuses(new Set());
    setSelectedStage(null);
    setSelectedStatuses([]);
  };

  const handleApplyStageFilter = () => {
    if (!tempStage || tempStatuses.size === 0) return;
    setSelectedStage(tempStage);
    setSelectedStatuses(Array.from(tempStatuses));
    setStagePopoverOpen(false);
  };

  const stageButtonLabel = useMemo(() => {
    if (!selectedStage || selectedStatuses.length === 0) {
      if (selectedStage) return `Stage: ${selectedStage}`;
      return 'Stage: All';
    }
    if (selectedStatuses.length === STATUS_OPTIONS.length) {
      return `Stage: ${selectedStage}, All`;
    }
    if (selectedStatuses.length === 1) {
      const s = selectedStatuses[0];
      const statusShortMap: Record<string, string> = {
        WAITING_APPROVAL: 'In approval',
        APPROVED: 'Approved',
        NEEDS_CHANGES: 'Rejected',
        IN_PROGRESS: 'In progress',
        NOT_STARTED: 'Not started',
      };
      return `Stage: ${selectedStage}, ${statusShortMap[s] || s}`;
    }
    return `Stage: ${selectedStage}, ${selectedStatuses.length} selected`;
  }, [selectedStage, selectedStatuses]);

  useClickOutside(stagePopoverRef, () => setStagePopoverOpen(false), stagePopoverOpen);
  useEscapeKey(() => setStagePopoverOpen(false), stagePopoverOpen);
  useExclusivePopover(stagePopoverOpen, () => setStagePopoverOpen(false));
  const stagePopoverStyle = useViewportPopoverPosition(stagePopoverOpen, stagePopoverRef, stagePanelRef, {
    fallbackWidth: 300,
    fallbackHeight: 390,
    minHeight: 200,
  });

  const hasActiveFilters = Boolean(
    search.trim() ||
      selectedBranches.length > 0 ||
      selectedStage !== null ||
      selectedStatuses.length > 0 ||
      selectedUserIds.length > 0 ||
      dateFrom !== null ||
      dateTo !== null
  );

  const clearAllFilters = () => {
    setSearch('');
    setSelectedBranches([]);
    setSelectedStage(null);
    setSelectedStatuses([]);
    setSelectedUserIds([]);
    setDateFrom(null);
    setDateTo(null);
  };

  // Filter rows
  const filtered = useMemo(() => {
    return rows.filter(r => {
      // Search / Free-text Name Filter
      if (
        !matchesSearchFields(search, [
          r.company_name,
          r.customer_name,
          r.applicant_name,
          r.application_number,
          r.fap_number,
          r.branch_code,
          resolveBranchName(master, r.branch_code),
          r.mkt_pic_name,
        ])
      ) {
        return false;
      }

      // Branch (Multi-select)
      if (!matchesMultiSelect(selectedBranches, r.branch_code)) {
        return false;
      }

      // Stage & Status
      if (selectedStage) {
        const stages: StageItem[] = r.stages || [];
        const targetStage = stages.find(s => matchesStageOption(s, selectedStage));
        if (!targetStage) return false;
        if (selectedStatuses.length > 0 && !selectedStatuses.includes(targetStage.status)) {
          return false;
        }
      }

      // User
      if (selectedUserIds.length > 0) {
        const picId = r.mkt_pic_id ? Number(r.mkt_pic_id) : null;
        const picName = r.mkt_pic_name || (r.mkt_pic_id ? `User #${r.mkt_pic_id}` : '');
        const matches = selectedUserIds.some(id => {
          if (picId === id) return true;
          if (picName === `User #${id}`) return true;
          return false;
        });
        if (!matches) return false;
      }

      // Date Range Filter
      if (!matchesDateRange(r.created_at || r.application_date, dateFrom, dateTo)) {
        return false;
      }

      return true;
    });
  }, [rows, master, search, selectedBranches, selectedStage, selectedStatuses, selectedUserIds, dateFrom, dateTo]);

  // Sort rows
  const sorted = useMemo(() => {
    if (!sortField) return filtered;
    return [...filtered].sort((a, b) => {
      if (sortField === 'company') {
        const cmp = String(a.company_name || '').localeCompare(String(b.company_name || ''));
        return sortOrder === 'asc' ? cmp : -cmp;
      }
      if (sortField === 'applied') {
        const da = new Date(a.created_at || a.application_date).getTime() || 0;
        const db = new Date(b.created_at || b.application_date).getTime() || 0;
        return sortOrder === 'asc' ? da - db : db - da;
      }
      if (sortField === 'updated') {
        const da = new Date(a.updated_at || a.created_at || a.application_date).getTime() || 0;
        const db = new Date(b.updated_at || b.created_at || b.application_date).getTime() || 0;
        return sortOrder === 'asc' ? da - db : db - da;
      }
      return 0;
    });
  }, [filtered, sortField, sortOrder]);

  // Reset page when filter or sort changes (skip initial mount so restored page stays intact)
  const filterSignature = JSON.stringify({
    search,
    selectedBranches,
    selectedStage,
    selectedStatuses,
    selectedUserIds,
    dateFrom: dateFrom?.getTime() ?? null,
    dateTo: dateTo?.getTime() ?? null,
    sortField,
    sortOrder,
    pageSize,
  });
  const prevFilterSigRef = useRef<string | null>(null);
  useEffect(() => {
    if (prevFilterSigRef.current === null) {
      prevFilterSigRef.current = filterSignature;
      return;
    }
    if (prevFilterSigRef.current !== filterSignature) {
      prevFilterSigRef.current = filterSignature;
      goToPage(0);
    }
  }, [filterSignature, goToPage]);

  // Pagination
  const totalPages = Math.max(1, Math.ceil(sorted.length / pageSize));
  const currentPage = Math.min(page, totalPages - 1);
  const visible = useMemo(() => {
    return sorted.slice(currentPage * pageSize, (currentPage + 1) * pageSize);
  }, [sorted, currentPage, pageSize]);

  // Checkbox select all
  const allVisibleSelected = visible.length > 0 && visible.every(r => selectedIds.has(r.id));
  const someSelected = selectedIds.size > 0 && !allVisibleSelected;
  const toggleSelectAll = () => {
    if (allVisibleSelected) {
      setSelectedIds(new Set());
    } else {
      setSelectedIds(new Set(visible.map(r => r.id)));
    }
  };

  const selectAllFiltered = () => {
    setSelectedIds(new Set(sorted.map(r => r.id)));
  };

  const clearSelection = () => {
    setSelectedIds(new Set());
  };

  const selectedRows = useMemo(() => {
    const inSorted = sorted.filter(r => selectedIds.has(r.id));
    if (inSorted.length === selectedIds.size) return inSorted;
    const seen = new Set(inSorted.map(r => r.id));
    const extra = rows.filter(r => selectedIds.has(r.id) && !seen.has(r.id));
    return [...inSorted, ...extra];
  }, [sorted, rows, selectedIds]);

  function exportApplicationsToExcelNow(targetRows: any[], filename: string) {
    exportApplicationsToExcel(master, targetRows, filename);
  }

  function exportSelectedExcel() {
    exportApplicationsToExcelNow(selectedRows, 'applications-selected.xlsx');
  }

  async function openChangePicModal() {
    setBulkFeedback(null);
    setPicSearch('');
    setSelectedNewPicId('');
    setChangePicOpen(true);
    setMktPicOptions([]);
    setMktPicLoading(true);
    try {
      const list = await api('/applications/mkt-pics');
      if (Array.isArray(list)) {
        setMktPicOptions(list);
      }
    } catch (e: any) {
      setChangePicOpen(false);
      setBulkFeedback({type: 'error', message: e?.message || 'The user list could not be loaded.'});
    } finally {
      setMktPicLoading(false);
    }
  }

  async function handleConfirmChangePic() {
    if (!selectedNewPicId || !selectedIds.size) return;
    setBulkBusy(true);
    setBulkFeedback(null);
    try {
      const res = await api('/applications/bulk/change-pic', 'POST', {
        applicationIds: Array.from(selectedIds),
        mktPicId: Number(selectedNewPicId),
      });
      await reload();
      setChangePicOpen(false);
      setSelectedIds(new Set());
      setBulkFeedback({
        type: 'success',
        message: `Marketing PIC updated to ${res?.mktPicName || 'selected user'} for ${res?.updatedCount ?? selectedIds.size} application(s).`,
      });
    } catch (err: any) {
      setBulkFeedback({
        type: 'error',
        message: err?.message || 'Failed to update Marketing PIC.',
      });
    } finally {
      setBulkBusy(false);
    }
  }

  const toggleSelect = (id: string) => {
    setSelectedIds(prev => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  const handleSort = (field: 'company' | 'applied' | 'updated') => {
    if (sortField === field) {
      setSortOrder(prev => (prev === 'asc' ? 'desc' : 'asc'));
    } else {
      setSortField(field);
      setSortOrder(field === 'company' ? 'asc' : 'desc');
    }
  };

  function exportApplicationToExcel() {
    exportApplicationsToExcelNow(sorted, 'applications-export.xlsx');
  }

  useImperativeHandle(ref, () => ({
    exportApplicationToExcel,
  }));

  return (
    <>
    <section className="app-table-panel">
      {bulkFeedback && (
        <div className={`app-bulk-feedback app-bulk-feedback--${bulkFeedback.type}`}>
          <span>{bulkFeedback.message}</span>
          <button
            type="button"
            className="app-bulk-feedback-close"
            onClick={() => setBulkFeedback(null)}
            aria-label="Dismiss"
          >
            <X size={14} />
          </button>
        </div>
      )}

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
              {allVisibleSelected && selectedIds.size >= sorted.length ? (
                <Check size={12} strokeWidth={3} />
              ) : (
                <Minus size={12} strokeWidth={3} />
              )}
            </button>
            <span className="app-bulk-count">{selectedIds.size} selected</span>
            <span className="app-bulk-divider" />
            {selectedIds.size < sorted.length ? (
              <button
                type="button"
                className="app-bulk-select-all-link"
                onClick={selectAllFiltered}
              >
                Select all {sorted.length} applications
              </button>
            ) : (
              <span className="app-bulk-all-selected-label">
                All {sorted.length} applications selected
              </span>
            )}
          </div>

          <div className="app-bulk-actions">
            <button
              type="button"
              className="app-bulk-btn"
              onClick={exportSelectedExcel}
            >
              <Download size={14} />
              <span>Export selected</span>
            </button>
            {canChangePic && (
              <button type="button" className="app-bulk-btn" onClick={openChangePicModal} disabled={bulkBusy}>
                <Users size={14} />
                <span>Change PIC</span>
              </button>
            )}
            <span className="app-bulk-divider" />
            <button
              type="button"
              className="app-bulk-btn app-bulk-btn--clear"
              onClick={clearSelection}
            >
              Clear selection
            </button>
          </div>
        </div>
      ) : (
      /* Table Toolbar */
      <div className="app-table-toolbar">
        {/* Search Name Input (First on the left, matching Image 2) */}
        <div className="app-table-search">
          <Search size={15} className="app-table-search-icon" />
          <input name="applicationSearch" aria-label="Search company or FAP number"
            type="text"
            placeholder="Search company or FAP number..."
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

        {/* Branch Filter (Multi-select from database master branch) */}
        <MultiSelectFilter
          label="Branch"
          noun={['branch', 'branches']}
          options={branchList.map(code => ({value: code, label: resolveBranchName(master, code)}))}
          selected={selectedBranches}
          onChange={setSelectedBranches}
          searchable
          upperHeading
        />

          {/* Stage Filter (Stage segmented control + Status checkboxes) */}
          <div className="app-table-select-wrapper" ref={stagePopoverRef}>
            <button
              type="button"
              className={`app-table-filter-select ${selectedStage ? 'is-active' : ''}`}
              onClick={openStagePopover}
              style={{
                display: 'inline-flex',
                alignItems: 'center',
                gap: '6px',
                textAlign: 'left',
              }}
            >
              <span>{stageButtonLabel}</span>
            </button>

            {stagePopoverOpen && (
              <div ref={stagePanelRef} className="app-stage-dropdown-popover" style={stagePopoverStyle}>
                {/* Section 1: STAGE */}
                <div className="app-stage-popover-section">
                  <span className="app-stage-header-title">STAGE</span>
                  <div className="app-stage-segmented-control">
                    {visibleStageOptions.map(st => (
                      <button
                        key={st.key}
                        type="button"
                        className={`app-stage-segment-btn ${tempStage === st.key ? 'active' : ''}`}
                        onClick={() => handleSelectStage(st.key)}
                      >
                        {st.label}
                      </button>
                    ))}
                  </div>
                </div>

                {/* Section 2: STATUS */}
                <div className="app-stage-popover-section" style={{marginBottom: '8px'}}>
                  <div className="app-stage-status-header">
                    <span className="app-stage-header-title" style={{margin: 0}}>STATUS</span>
                    <button
                      type="button"
                      className="app-stage-select-all-btn"
                      onClick={handleSelectAllStatuses}
                    >
                      Select all
                    </button>
                  </div>

                  {/* Status List with Icons */}
                  <div className="app-stage-status-list">
                    {STATUS_OPTIONS.map(st => {
                      const isChecked = tempStatuses.has(st.key);
                      return (
                        <div
                          key={st.key}
                          className={`app-stage-status-item ${isChecked ? 'checked' : ''}`}
                          onClick={() => toggleTempStatus(st.key)}
                        >
                          <input name={`status-${st.key}`} aria-label={`Filter status ${st.key}`}
                            type="checkbox"
                            className="app-table-checkbox"
                            checked={isChecked}
                            onChange={() => {}}
                            style={{margin: 0}}
                          />
                          <span className="app-stage-status-icon">
                            {st.key === 'NOT_STARTED' && (
                              <Circle size={13} strokeWidth={1.8} strokeDasharray="2 2" color="#94a3b8" />
                            )}
                            {st.key === 'IN_PROGRESS' && (
                              <HalfCircleIcon size={13} strokeWidth={2} color="#2563eb" />
                            )}
                            {st.key === 'WAITING_APPROVAL' && (
                              <Clock size={13} strokeWidth={2.5} color="#d97706" />
                            )}
                            {st.key === 'NEEDS_CHANGES' && (
                              <CircleAlert size={13} fill="#dc2626" color="#ffffff" strokeWidth={2.5} />
                            )}
                            {st.key === 'APPROVED' && (
                              <CircleCheck size={13} fill="#16a34a" color="#ffffff" strokeWidth={2.5} />
                            )}
                          </span>
                          <span>{st.label}</span>
                        </div>
                      );
                    })}
                  </div>
                </div>

                {(!tempStage || tempStatuses.size === 0) && (
                  <div className="app-stage-count" style={{padding: '0 12px 6px', color: '#b45309'}}>
                    {!tempStage && tempStatuses.size === 0
                      ? 'Select a stage and at least one status'
                      : !tempStage
                        ? 'Select a stage'
                        : 'Tick at least one status'}
                  </div>
                )}
                {/* Footer */}
                <div className="app-stage-popover-footer">
                  <span className="app-stage-count">
                    {tempStatuses.size === 1
                      ? '1 status selected'
                      : `${tempStatuses.size} statuses selected`}
                  </span>
                  <div className="app-stage-actions">
                    <button
                      type="button"
                      className="app-stage-clear-btn"
                      onClick={handleClearStageFilter}
                    >
                      Clear
                    </button>
                    <button
                      type="button"
                      className="app-stage-apply-btn"
                      onClick={handleApplyStageFilter}
                      disabled={!tempStage || tempStatuses.size === 0}
                    >
                      Apply
                    </button>
                  </div>
                </div>
              </div>
            )}
          </div>

          <UserTeamFilter rows={rows} usersData={usersData} selected={selectedUserIds} onChange={setSelectedUserIds} />

          <DateRangeFilter
            from={dateFrom}
            to={dateTo}
            footerLabel="Application date"
            onChange={(from, to) => {
              setDateFrom(from);
              setDateTo(to);
            }}
          />

        {/* Clear all text link */}
        {hasActiveFilters && (
          <button
            type="button"
            className="app-table-clear-all"
            onClick={clearAllFilters}
          >
            Clear all
          </button>
        )}

        {compact && onViewAll && (
          <button
            type="button"
            className="text-link"
            onClick={onViewAll}
            style={{fontSize: '13px', marginLeft: 'auto'}}
          >
            View all
          </button>
        )}
      </div>
      )}

      {/* Table Content */}
      <div className="app-table-container">
        <table className="app-table">
          <thead>
            <tr>
              {!compact && (
                <th className="th-checkbox">
                  <input name="selectAllRows"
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
              )}
              <th>APPLICATION</th>
              <th className="sortable" onClick={() => handleSort('company')}>
                <span style={{display: 'inline-flex', alignItems: 'center', gap: '4px'}}>
                  COMPANY <ArrowUpDown size={12} />
                </span>
              </th>
              <th>BRANCH</th>
              <th>PIC MARKETING</th>
              <th style={{textAlign: 'right'}}>AMOUNT (IDR)</th>
              <th className="th-stages" style={{textAlign: 'center'}}>STAGES</th>
              <th className="sortable" onClick={() => handleSort('applied')}>
                <span style={{display: 'inline-flex', alignItems: 'center', gap: '4px'}}>
                  APPLIED <ArrowUpDown size={12} />
                </span>
              </th>
              <th className="sortable" onClick={() => handleSort('updated')}>
                <span style={{display: 'inline-flex', alignItems: 'center', gap: '4px'}}>
                  UPDATED <ArrowUpDown size={12} />
                </span>
              </th>
            </tr>
          </thead>
          <tbody>
            {visible.map(r => {
              const isSelected = selectedIds.has(r.id);
              const isQuickViewActive = currentQuickViewApp?.id === r.id;
              const appNumber = r.application_number || r.fap_number || r.id;
              const picName = r.mkt_pic_name || (r.mkt_pic_id ? `User #${r.mkt_pic_id}` : '–');
              const picInitials = getInitials(r.mkt_pic_name, r.mkt_pic_id);

              const stages: StageItem[] = Array.isArray(r.stages) ? r.stages : [];

              return (
                <tr
                  key={r.id}
                  className={`app-table-row ${isQuickViewActive ? 'is-active-row' : ''} ${highlightId && r.id === highlightId ? 'na-row-created' : ''}`}
                  onClick={() => openQuickView(r)}
                  tabIndex={0}
                  onKeyDown={e => {
                    if (e.target === e.currentTarget && (e.key === 'Enter' || e.key === ' ')) {
                      e.preventDefault();
                      openQuickView(r);
                    }
                  }}
                  style={isSelected ? {backgroundColor: '#f1f5f9'} : undefined}
                >
                  {!compact && (
                    <td className="td-checkbox" onClick={e => e.stopPropagation()}>
                      <input name={`selectRow-${r.id}`}
                        type="checkbox"
                        className="app-table-checkbox"
                        checked={isSelected}
                        onChange={() => toggleSelect(r.id)}
                        aria-label={`Select ${r.company_name || appNumber}`}
                      />
                    </td>
                  )}
                  <td className="app-cell-application">{appNumber}</td>
                  <td className="app-cell-company">{r.company_name || '–'}</td>
                  <td>
                    <span className="app-cell-branch">{resolveBranchName(master, r.branch_code) || '–'}</span>
                  </td>
                  <td>
                    <div className="app-cell-pic">
                      <span className="app-cell-pic-avatar">{picInitials}</span>
                      <span className="app-cell-pic-name">{picName}</span>
                    </div>
                  </td>
                  <td className="app-cell-amount">{r.financing_value == null || r.financing_value === '' ? '—' : formatNumberId(r.financing_value)}</td>
                  <td className="td-stages" style={{textAlign: 'center'}}>
                    <div className="app-cell-stages">
                      {stages.map(st => (
                        <StagePill
                          key={st.code}
                          stage={st}
                          row={r}
                          onOpen={(row, stageItem) => {
                            const targetTab = getStageTargetTab(stageItem);
                            open(row.application_number || row.id, targetTab);
                          }}
                        />
                      ))}
                    </div>
                  </td>
                  <td className="app-cell-date">{formatDisplayDate(r.created_at || r.application_date)}</td>
                  <td className="app-cell-date">
                    {formatDisplayDate(r.updated_at || r.created_at || r.application_date)}
                  </td>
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
                ? `No applications match "${search.trim()}"`
                : hasActiveFilters
                  ? 'No applications match the selected filters'
                  : 'No applications yet'}
            </h3>
            {hasActiveFilters && (
              <p className="app-table-empty-desc">
                Check the spelling, or search by FAP number, company name or branch.
              </p>
            )}
            <div className="app-table-empty-actions">
              {search.trim() ? (
                <button
                  type="button"
                  className="app-table-empty-btn-primary"
                  onClick={() => setSearch('')}
                >
                  Clear search
                </button>
              ) : null}
              {hasActiveFilters && (
                <button
                  type="button"
                  className="app-table-empty-btn-secondary"
                  onClick={clearAllFilters}
                >
                  Reset all filters
                </button>
              )}
              {!hasActiveFilters && hasAuthority(user, 'CRM_APPLICATION_CREATE') && (
                <button
                  type="button"
                  className="app-table-empty-btn-secondary"
                  onClick={() => startNewApplication()}
                >
                  New application
                </button>
              )}
            </div>
          </div>
        )}
      </div>

      {/* Table Footer */}
      <div className="app-table-footer">
        <div>
          Showing{' '}
          {sorted.length ? (
            <>
              {currentPage * pageSize + 1}–{Math.min((currentPage + 1) * pageSize, sorted.length)} of{' '}
              <strong style={{color: '#0f172a'}}>{sorted.length}</strong> applications
            </>
          ) : (
            '0 applications'
          )}
        </div>

        {/* Legend */}
        <div className="app-table-legend">
          <span className="app-table-legend-item">
            <CircleCheck size={13} fill="#16a34a" color="#ffffff" strokeWidth={2.5} />
            <span>Approved</span>
          </span>
          <span className="app-table-legend-item">
            <Clock size={13} strokeWidth={2.5} style={{color: '#d97706'}} />
            <span>In approval</span>
          </span>
          <span className="app-table-legend-item">
            <CircleAlert size={13} fill="#dc2626" color="#ffffff" strokeWidth={2.5} />
            <span>Rejected</span>
          </span>
          <span className="app-table-legend-item">
            <HalfCircleIcon size={13} strokeWidth={2} style={{color: '#2563eb'}} />
            <span>In progress</span>
          </span>
          <span className="app-table-legend-item">
            <Circle size={13} strokeWidth={1.8} strokeDasharray="2 2" style={{color: '#94a3b8'}} />
            <span>Not started</span>
          </span>
        </div>

        {/* Rows per page & Pagination */}
        <Pagination
          total={sorted.length}
          page={currentPage}
          pageSize={pageSize}
          pageSizes={compact ? [5, 10, 25, 50, 100] : [10, 25, 50, 100]}
          onPage={goToPage}
          onPageSize={size => {
            const nextSize = Number(size);
            setPageSize(nextSize);
            goToPage(0, nextSize);
          }}
        />
      </div>

      {currentQuickViewApp && (
        <QuickViewPanel
          app={currentQuickViewApp}
          closing={quickViewClosing}
          onClose={closeQuickView}
          onOpen={open}
        />
      )}
    </section>

    {selectedIds.size > 0 && (
      <div className="app-bulk-notice">
        <HelpCircle size={14} />
        <span>Approve / reject is not available as a bulk action — credit decisions are reviewed one application at a time.</span>
      </div>
    )}

    {changePicOpen && (
      <Modal
        title={`Change Marketing PIC (${selectedIds.size} selected)`}
        onClose={() => !bulkBusy && setChangePicOpen(false)}
        className="app-bulk-modal"
      >
        <div className="app-bulk-modal-body">
          <p className="app-bulk-modal-desc">
            Select a new Marketing PIC for the {selectedIds.size} selected application{selectedIds.size > 1 ? 's' : ''}.
          </p>

          <div className="app-bulk-pic-search">
            <Search size={14} className="app-bulk-pic-search-icon" />
            <input name="marketingPicSearch" aria-label="Search Marketing PIC"
              type="text"
              placeholder="Search Marketing PIC..."
              value={picSearch}
              onChange={e => setPicSearch(e.target.value)}
              autoFocus
            />
          </div>

          <div className="app-bulk-pic-list">
            {mktPicLoading ? (
              <div className="app-bulk-pic-empty">Loading users...</div>
            ) : (
              mktPicOptions
                .filter(u => {
                  const q = picSearch.trim().toLowerCase();
                  if (!q) return true;
                  return (
                    u.name.toLowerCase().includes(q) ||
                    u.username.toLowerCase().includes(q)
                  );
                })
                .map(u => {
                  const active = selectedNewPicId === u.id;
                  return (
                    <button
                      key={u.id}
                      type="button"
                      className={`app-bulk-pic-option ${active ? 'is-selected' : ''}`}
                      onClick={() => setSelectedNewPicId(u.id)}
                    >
                      <span className="app-user-avatar">{getInitials(u.name, u.id)}</span>
                      <span className="app-bulk-pic-info">
                        <span className="app-bulk-pic-name">{u.name}</span>
                        <span className="app-bulk-pic-username">@{u.username}</span>
                      </span>
                      {active && <Check size={15} className="app-bulk-pic-check" />}
                    </button>
                  );
                })
            )}
            {!mktPicLoading && mktPicOptions.length === 0 && (
              <div className="app-bulk-pic-empty">No eligible users found.</div>
            )}
          </div>

          <div className="app-bulk-modal-footer">
            <button
              type="button"
              className="app-bulk-btn"
              onClick={() => setChangePicOpen(false)}
              disabled={bulkBusy}
            >
              Cancel
            </button>
            <button
              type="button"
              className="app-bulk-btn app-bulk-btn--primary"
              onClick={handleConfirmChangePic}
              disabled={!selectedNewPicId || bulkBusy}
            >
              {bulkBusy ? 'Updating...' : 'Update PIC'}
            </button>
          </div>
        </div>
      </Modal>
    )}
    </>
  );
});
