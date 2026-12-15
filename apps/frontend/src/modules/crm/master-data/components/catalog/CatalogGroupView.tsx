import {useCrm} from '@/modules/crm/shell/components/CrmProvider';
import {useCanManageMasterData} from '@/modules/crm/master-data/hooks/useCanManageMasterData';
import {api} from '@/shared/lib/api';
import {
  MasterItemDialog,
  currentMasterData,
  locationGroups,
  refreshAttachedDocumentRules,
  saveCatalog,
  saveMasterItem,
  setMasterData,
} from '@/shared/master-data';
import {
  describeRule,
  masterGroups,
  sortableMasterGroups,
  type BusinessRule,
  type MasterCatalog,
  type MasterItem,
} from '@liugong/shared';
import {useMasterTableSelection} from '@/modules/crm/master-data/hooks/useMasterTableSelection';
import {MasterExportActions} from '../MasterExportActions';
import {downloadCsv, formatMasterDate, formatUsedInCount, type MasterGroupUsagePayload} from '../../masterFormat';
import {GripVertical, Pencil, Search} from 'lucide-react';
import {useCallback, useEffect, useMemo, useRef, useState} from 'react';
import {singularLabelForGroup} from '../../catalogConfig';

type StatusFilter = 'all' | 'active' | 'inactive';

export function CatalogGroupView({
  groupKey,
  data,
  hideHeader = false,
  externalAddTrigger = 0,
}: {
  groupKey: string;
  data: Record<string, MasterItem[]>;
  hideHeader?: boolean;
  externalAddTrigger?: number;
}) {
  const {notify} = useCrm();
  const canManage = useCanManageMasterData();
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState<StatusFilter>('all');
  const [editing, setEditing] = useState<MasterItem | null | undefined>(undefined);
  const [usage, setUsage] = useState<MasterGroupUsagePayload | null>(null);
  const [fileRulesByCode, setFileRulesByCode] = useState<Map<string, BusinessRule>>(new Map());
  const [togglingValue, setTogglingValue] = useState<string | null>(null);
  const [dragValue, setDragValue] = useState<string | null>(null);
  const [overValue, setOverValue] = useState<string | null>(null);
  const savingOrder = useRef(false);
  const prevTriggerRef = useRef(externalAddTrigger);

  const group = masterGroups.find(g => g.key === groupKey) || masterGroups[0];
  const parentGroup = group.parent ? masterGroups.find(g => g.key === group.parent) : undefined;
  const singular = singularLabelForGroup(groupKey);
  const isLocation = locationGroups.has(groupKey);
  const sortable = sortableMasterGroups.has(groupKey);
  const hasActiveToggle = usage ? usage.hasActiveToggle : groupKey !== 'documents';

  const usageRequest = useRef(0);
  const loadUsage = useCallback(async () => {
    // only the newest request may set the state (the group can change while an answer is on its way)
    const mine = ++usageRequest.current;
    try {
      const res: MasterGroupUsagePayload = await api(`/master-data/groups/${encodeURIComponent(groupKey)}/usage`);
      if (mine === usageRequest.current) setUsage(res);
    } catch {
      if (mine === usageRequest.current) setUsage(null);
    }
  }, [groupKey]);

  const isDocuments = groupKey === 'documents';

  const loadFileRules = useCallback(async () => {
    if (!isDocuments) return;
    try {
      const rules: BusinessRule[] = await api('/master-data/business-rules');
      setFileRulesByCode(new Map(rules.filter(r => r.valueType === 'FILE').map(r => [r.code, r])));
    } catch {
      setFileRulesByCode(new Map());
    }
  }, [isDocuments]);

  useEffect(() => {
    setSearch('');
    setStatusFilter('all');
    void loadUsage();
    void loadFileRules();
  }, [loadFileRules, loadUsage]);

  useEffect(() => {
    if (externalAddTrigger !== prevTriggerRef.current) {
      prevTriggerRef.current = externalAddTrigger;
      setEditing(null);
    }
  }, [externalAddTrigger]);

  const [error, setError] = useState('');
  const rawList = data[groupKey] || [];
  const allItems = useMemo(() => {
    if (!sortable) return rawList;
    return [...rawList].sort((a, b) => (a.sortOrder ?? 9999) - (b.sortOrder ?? 9999));
  }, [rawList, sortable]);

  const activeCount = useMemo(() => allItems.filter(x => x.active).length, [allItems]);
  const inactiveCount = allItems.length - activeCount;

  const canDrag = sortable && canManage && !search && statusFilter === 'all';

  const rows = useMemo(() => {
    const q = search.trim().toLowerCase();
    return allItems.filter(x => {
      if (hasActiveToggle) {
        if (statusFilter === 'active' && !x.active) return false;
        if (statusFilter === 'inactive' && x.active) return false;
      }
      if (!q) return true;
      return x.name.toLowerCase().includes(q) || x.value.toLowerCase().includes(q);
    });
  }, [allItems, hasActiveToggle, search, statusFilter]);

  const allKeys = useMemo(() => allItems.map(x => x.value), [allItems]);
  const visibleKeys = useMemo(() => rows.map(x => x.value), [rows]);
  const {
    selectedKeys,
    selectedCount,
    allVisibleSelected,
    someVisibleSelected,
    toggleRow,
    toggleAllVisible,
    clearSelection,
  } = useMasterTableSelection(allKeys, visibleKeys);

  const selectedRows = useMemo(
    () => allItems.filter(x => selectedKeys.has(x.value)),
    [allItems, selectedKeys],
  );

  const saveGroupWithRetry = useCallback(
    async (buildNext: (catalog: MasterCatalog) => MasterCatalog) => {
      const attempt = async (catalog: MasterCatalog) => {
        await saveCatalog(buildNext(catalog), groupKey);
      };
      try {
        await attempt(currentMasterData());
      } catch (e: any) {
        if (e?.code !== 'STALE_DATA') throw e;
        setMasterData(await api('/master-data'));
        await attempt(currentMasterData());
      }
    },
    [groupKey],
  );

  /** One item changed (switched on or off): only that item is sent, with the same retry as a whole list when the master data changed meanwhile. */
  const saveItemWithRetry = useCallback(
    async (item: MasterItem) => {
      try {
        await saveMasterItem(groupKey, item);
      } catch (e: any) {
        if (e?.code !== 'STALE_DATA') throw e;
        setMasterData(await api('/master-data'));
        await saveMasterItem(groupKey, item);
      }
    },
    [groupKey],
  );

  async function reorder(from: string, to: string) {
    setDragValue(null);
    setOverValue(null);
    if (from === to || savingOrder.current) return;
    const order = [...allItems];
    const fromIndex = order.findIndex(x => x.value === from);
    const toIndex = order.findIndex(x => x.value === to);
    if (fromIndex < 0 || toIndex < 0) return;
    const [moved] = order.splice(fromIndex, 1);
    order.splice(toIndex, 0, moved);
    savingOrder.current = true;
    setError('');
    try {
      await saveGroupWithRetry(catalog => ({
        ...catalog,
        [groupKey]: order.map((x, n) => ({...x, sortOrder: n + 1})),
      }));
      notify('Order updated');
      void loadUsage();
    } catch (e: any) {
      setError('Failed to reorder: ' + (e?.message || 'Unknown error'));
    } finally {
      savingOrder.current = false;
    }
  }

  async function toggleActive(item: MasterItem): Promise<boolean> {
    if (!canManage || !hasActiveToggle || togglingValue) return false;
    const nextActive = !item.active;
    setTogglingValue(item.value);
    setError('');
    try {
      await saveItemWithRetry({...item, active: nextActive});
      notify(`"${item.name}" ${nextActive ? 'activated' : 'deactivated'}`);
      await loadUsage();
      return true;
    } catch (e: any) {
      setError('Failed to update status: ' + (e?.message || 'Unknown error'));
      return false;
    } finally {
      setTogglingValue(null);
    }
  }

  function exportCsvRows(targetRows: MasterItem[], filename: string) {
    if (!targetRows.length) return;
    const headers = ['Name'];
    if (!isLocation) headers.push('Code');
    if (parentGroup) headers.push(parentGroup.name);
    headers.push('Used In');
    if (hasActiveToggle) headers.push('Active');
    headers.push('Last Changed');

    const dataRows = targetRows.map(x => {
      const u = usage?.items?.[x.value];
      const cells: Array<string | number | boolean> = [x.name];
      if (!isLocation) cells.push(x.value);
      if (parentGroup) {
        cells.push(data[parentGroup.key]?.find(p => p.value === x.parentValue)?.name || '');
      }
      cells.push(u ? formatUsedInCount(u.usedIn) : '');
      if (hasActiveToggle) cells.push(x.active ? 'Active' : 'Inactive');
      cells.push(u ? formatMasterDate(u.updatedAt || u.createdAt) : '');
      return cells;
    });

    downloadCsv(filename, headers, dataRows);
  }

  const colCount =
    1 + // CHECKBOX
    1 + // NAME
    (canDrag ? 1 : 0) +
    (!isLocation ? 1 : 0) +
    (parentGroup ? 1 : 0) +
    (isDocuments ? 1 : 0) +
    1 + // USED IN
    (hasActiveToggle ? 1 : 0) +
    1 + // LAST CHANGED
    (canManage ? 1 : 0);

  return (
    <div className="master-detail-content">
      {!hideHeader && (
        <div className="section-title">
          <div>
            <h2>{group.name}</h2>
            <p>
              {canManage ? 'Manage dropdown choices for' : 'Dropdown choices for'} {group.section}.
            </p>
          </div>
          {canManage && (
            <button type="button" className="master-add-primary-btn" onClick={() => setEditing(null)}>
              Add {singular}
            </button>
          )}
        </div>
      )}

      {error && (
        <div className="error" role="alert" style={{marginBottom: 12}}>
          {error}
        </div>
      )}

      <div className="master-table-toolbar">
        <div className="master-table-filters">
          <div className="master-search-box master-table-search">
            <Search size={15} />
            <input name="searchCatalog"
              type="search"
              value={search}
              onChange={e => setSearch(e.target.value)}
              placeholder={isLocation ? 'Search name' : 'Search name or code'}
              aria-label={`Search ${group.name}`}
            />
          </div>

          {hasActiveToggle && (
            <div className="master-status-segmented" role="tablist" aria-label="Filter by active status">
              <button
                type="button"
                role="tab"
                aria-selected={statusFilter === 'all'}
                className={`master-status-pill ${statusFilter === 'all' ? 'active' : ''}`}
                onClick={() => setStatusFilter('all')}
              >
                All <span className="master-status-count">{allItems.length}</span>
              </button>
              <button
                type="button"
                role="tab"
                aria-selected={statusFilter === 'active'}
                className={`master-status-pill ${statusFilter === 'active' ? 'active' : ''}`}
                onClick={() => setStatusFilter('active')}
              >
                Active <span className="master-status-count">{activeCount}</span>
              </button>
              <button
                type="button"
                role="tab"
                aria-selected={statusFilter === 'inactive'}
                className={`master-status-pill ${statusFilter === 'inactive' ? 'active' : ''}`}
                onClick={() => setStatusFilter('inactive')}
              >
                Inactive <span className="master-status-count">{inactiveCount}</span>
              </button>
            </div>
          )}
        </div>

        <MasterExportActions
          selectedCount={selectedCount}
          totalVisibleCount={rows.length}
          onClearSelection={clearSelection}
          onExportSelected={() => exportCsvRows(selectedRows, `${groupKey}-selected-master-data.csv`)}
          onExportAll={() => exportCsvRows(rows, `${groupKey}-master-data.csv`)}
        />
      </div>

      <div className="master-table-card">
        <div className="master-table-scroll">
          <table className="master-modern-table">
            <thead>
              <tr>
                <th className="master-col-check">
                  <input name="selectAllVisible"
                    type="checkbox"
                    className="master-table-checkbox"
                    checked={allVisibleSelected}
                    ref={el => {
                      if (el) el.indeterminate = someVisibleSelected;
                    }}
                    disabled={rows.length === 0}
                    onChange={toggleAllVisible}
                    aria-label={`Select all visible ${group.name}`}
                  />
                </th>
                {canDrag && <th className="master-col-drag" aria-label="Reorder" />}
                <th>NAME</th>
                {!isLocation && <th>CODE</th>}
                {parentGroup && <th>{parentGroup.name.toUpperCase()}</th>}
                {isDocuments && <th>BUSINESS RULES (FILE TYPES)</th>}
                <th>USED IN</th>
                {hasActiveToggle && <th>ACTIVE</th>}
                <th>LAST CHANGED</th>
                {canManage && <th className="master-col-menu">ACTION</th>}
              </tr>
            </thead>
            <tbody>
              {rows.map(x => {
                const u = usage?.items?.[x.value];
                const lastChanged = u ? u.updatedAt || u.createdAt : null;
                const parentLabel = parentGroup
                  ? data[parentGroup.key]?.find(p => p.value === x.parentValue)?.name || '—'
                  : '';
                const inactiveRow = hasActiveToggle && !x.active;
                const isSelected = selectedKeys.has(x.value);
                const rowClass = [inactiveRow ? 'is-inactive' : '', isSelected ? 'is-selected' : '']
                  .filter(Boolean)
                  .join(' ');

                return (
                  <tr
                    key={x.value}
                    className={rowClass || undefined}
                    draggable={canDrag}
                    onDragStart={e => {
                      if (!canDrag) return;
                      setDragValue(x.value);
                      e.dataTransfer.effectAllowed = 'move';
                      e.dataTransfer.setData('text/plain', x.value);
                    }}
                    onDragOver={e => {
                      if (!canDrag || !dragValue) return;
                      e.preventDefault();
                      setOverValue(x.value);
                    }}
                    onDrop={e => {
                      if (!canDrag) return;
                      e.preventDefault();
                      if (dragValue) void reorder(dragValue, x.value);
                    }}
                    onDragEnd={() => {
                      setDragValue(null);
                      setOverValue(null);
                    }}
                    style={{
                      opacity: dragValue === x.value ? 0.45 : 1,
                      boxShadow:
                        dragValue && overValue === x.value && dragValue !== x.value
                          ? 'inset 0 2px 0 #2563eb'
                          : undefined,
                    }}
                  >
                    <td
                      className="master-col-check"
                      onClick={e => e.stopPropagation()}
                      onMouseDown={e => e.stopPropagation()}
                    >
                      <input name={`select-${x.value}`}
                        type="checkbox"
                        className="master-table-checkbox"
                        checked={isSelected}
                        onChange={() => toggleRow(x.value)}
                        aria-label={`Select ${x.name}`}
                      />
                    </td>
                    {canDrag && (
                      <td className="master-col-drag">
                        <GripVertical
                          size={15}
                          aria-label={`Drag to reorder ${x.name}`}
                          className="master-drag-grip"
                        />
                      </td>
                    )}
                    <td className="master-cell-name">
                      <span>{x.name}</span>
                      {groupKey === 'currency' && x.symbol && (
                        <span className="master-inline-meta">{x.symbol}</span>
                      )}
                      {isDocuments && x.value === 'OTHER' && (
                        <span className="master-inline-meta" title="Applies to any custom document added by typing a new name on an application checklist">
                          All custom typed documents
                        </span>
                      )}
                    </td>
                    {!isLocation && (
                      <td>
                        <code className="master-code-pill">{x.value}</code>
                      </td>
                    )}
                    {parentGroup && <td className="master-cell-muted">{parentLabel}</td>}
                    {isDocuments && (
                      <td>
                        {(() => {
                          const attached = (x.ruleCodes || [])
                            .map(c => fileRulesByCode.get(c))
                            .filter((r): r is BusinessRule => !!r);
                          return attached.length ? (
                            <div className="master-rules-chips">
                              {attached.map(r => (
                                <span
                                  key={r.code}
                                  className={`master-rule-chip${r.isActive ? '' : ' is-off'}`}
                                  title={r.name ? `${r.name} (${r.code})` : r.code}
                                >
                                  {describeRule(r)}
                                  {!r.isActive && <em>off</em>}
                                </span>
                              ))}
                            </div>
                          ) : (
                            <span className="master-cell-muted">No rules</span>
                          );
                        })()}
                      </td>
                    )}
                    <td className={u && u.usedIn > 0 ? 'master-cell-used' : 'master-cell-muted'}>
                      {u ? formatUsedInCount(u.usedIn) : '—'}
                    </td>
                    {hasActiveToggle && (
                      <td>
                        <button
                          type="button"
                          role="switch"
                          aria-checked={x.active}
                          aria-label={`${x.name} active`}
                          disabled={!canManage || togglingValue === x.value}
                          className={`master-toggle-switch ${x.active ? 'on' : 'off'}`}
                          onClick={() => void toggleActive(x)}
                        >
                          <span className="master-toggle-thumb" />
                        </button>
                      </td>
                    )}
                    <td
                      className="master-cell-muted"
                      title={
                        u?.updatedAt
                          ? `Updated at ${new Date(u.updatedAt).toLocaleString()}`
                          : u?.createdAt
                            ? `Created at ${new Date(u.createdAt).toLocaleString()}`
                            : undefined
                      }
                    >
                      {u ? formatMasterDate(lastChanged) : '—'}
                    </td>
                    {canManage && (
                      <td className="master-col-menu">
                        <div className="master-row-actions">
                          <button
                            type="button"
                            className="master-row-action-btn"
                            aria-label={`Edit ${x.name}`}
                            onClick={() => setEditing(x)}
                          >
                            <Pencil size={13} />
                            <span>Edit</span>
                          </button>
                        </div>
                      </td>
                    )}
                  </tr>
                );
              })}

              {!rows.length && (
                <tr>
                  <td colSpan={colCount} className="master-table-empty">
                    {search || statusFilter !== 'all' ? 'No matching items found.' : 'No items yet.'}
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </div>

      {editing !== undefined && (
        <MasterItemDialog
          key={`${groupKey}-${editing?.value || 'new'}`}
          groupKey={groupKey}
          item={editing || undefined}
          onClose={() => setEditing(undefined)}
          onSaved={() => {
            void loadUsage();
            if (isDocuments) {
              void loadFileRules();
              void refreshAttachedDocumentRules();
            }
          }}
        />
      )}
    </div>
  );
}
