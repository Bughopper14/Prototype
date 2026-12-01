import {useCrm} from '@/features/crm/components/CrmProvider';
import {useCanManageMasterData} from '@/features/master-data/hooks/useCanManageMasterData';
import {api} from '@/shared/lib/api';
import {MasterItemDialog, currentMasterData, locationGroups, saveCatalog, setMasterData} from '@/shared/master-data';
import {masterGroups, sortableMasterGroups, type MasterCatalog, type MasterItem} from '@liugong/shared';
import {Download, GripVertical, Pencil, Search} from 'lucide-react';
import {useCallback, useEffect, useMemo, useRef, useState} from 'react';
import {singularLabelForGroup} from '../../catalogConfig';
import {
  escapeCsvCell,
  formatMasterDate,
  formatUsedInCount,
  type MasterGroupUsagePayload,
} from '../../masterFormat';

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

  const loadUsage = useCallback(async () => {
    try {
      const res: MasterGroupUsagePayload = await api(`/master-data/groups/${encodeURIComponent(groupKey)}/usage`);
      setUsage(res);
    } catch {
      setUsage(null);
    }
  }, [groupKey]);

  useEffect(() => {
    setSearch('');
    setStatusFilter('all');
    void loadUsage();
  }, [loadUsage]);

  useEffect(() => {
    if (externalAddTrigger !== prevTriggerRef.current) {
      prevTriggerRef.current = externalAddTrigger;
      setEditing(null);
    }
  }, [externalAddTrigger]);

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

  const saveGroupWithRetry = useCallback(
    async (buildNext: (catalog: MasterCatalog) => MasterCatalog) => {
      const attempt = async (catalog: MasterCatalog) => {
        await saveCatalog(buildNext(catalog), groupKey);
      };
      try {
        await attempt(currentMasterData());
      } catch (e: any) {
        if (e?.status !== 409) throw e;
        setMasterData(await api('/master-data'));
        await attempt(currentMasterData());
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
    try {
      await saveGroupWithRetry(catalog => ({
        ...catalog,
        [groupKey]: order.map((x, n) => ({...x, sortOrder: n + 1})),
      }));
      notify('Order updated');
      void loadUsage();
    } catch (e: any) {
      notify('Failed to reorder: ' + (e?.message || 'Unknown error'), 'error');
    } finally {
      savingOrder.current = false;
    }
  }

  async function toggleActive(item: MasterItem): Promise<boolean> {
    if (!canManage || !hasActiveToggle || togglingValue) return false;
    const nextActive = !item.active;
    setTogglingValue(item.value);
    try {
      await saveGroupWithRetry(catalog => ({
        ...catalog,
        [groupKey]: (catalog[groupKey as keyof MasterCatalog] || []).map(x =>
          x.value === item.value ? {...x, active: nextActive} : x,
        ),
      }));
      notify(`"${item.name}" ${nextActive ? 'activated' : 'deactivated'}`);
      await loadUsage();
      return true;
    } catch (e: any) {
      notify('Failed to update status: ' + (e?.message || 'Unknown error'), 'error');
      return false;
    } finally {
      setTogglingValue(null);
    }
  }

  function exportCsv() {
    const headers = ['Name'];
    if (!isLocation) headers.push('Code');
    if (parentGroup) headers.push(parentGroup.name);
    headers.push('Used In');
    if (hasActiveToggle) headers.push('Active');
    headers.push('Last Changed');

    const lines = [headers.map(escapeCsvCell).join(',')];
    for (const x of rows) {
      const u = usage?.items?.[x.value];
      const cells: Array<string | number | boolean> = [x.name];
      if (!isLocation) cells.push(x.value);
      if (parentGroup) {
        cells.push(data[parentGroup.key]?.find(p => p.value === x.parentValue)?.name || '');
      }
      cells.push(u ? formatUsedInCount(u.usedIn) : '');
      if (hasActiveToggle) cells.push(x.active ? 'Active' : 'Inactive');
      cells.push(u ? formatMasterDate(u.updatedAt || u.createdAt) : '');
      lines.push(cells.map(escapeCsvCell).join(','));
    }

    const blob = new Blob([`\uFEFF${lines.join('\r\n')}`], {type: 'text/csv;charset=utf-8;'});
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `${groupKey}-master-data.csv`;
    document.body.appendChild(link);
    link.click();
    link.remove();
    URL.revokeObjectURL(url);
  }

  const colCount =
    1 + // NAME
    (canDrag ? 1 : 0) +
    (!isLocation ? 1 : 0) +
    (parentGroup ? 1 : 0) +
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

      <div className="master-table-toolbar">
        <div className="master-table-filters">
          <div className="master-search-box master-table-search">
            <Search size={15} />
            <input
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

        <button type="button" className="master-export-btn" onClick={exportCsv} disabled={rows.length === 0}>
          <Download size={14} />
          <span>Export</span>
        </button>
      </div>

      <div className="master-table-card">
        <div className="master-table-scroll">
          <table className="master-modern-table">
            <thead>
              <tr>
                {canDrag && <th className="master-col-drag" aria-label="Reorder" />}
                <th>NAME</th>
                {!isLocation && <th>CODE</th>}
                {parentGroup && <th>{parentGroup.name.toUpperCase()}</th>}
                <th>USED IN</th>
                {hasActiveToggle && <th>ACTIVE</th>}
                <th>LAST CHANGED</th>
                {canManage && <th className="master-col-menu" aria-label="Actions" />}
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

                return (
                  <tr
                    key={x.value}
                    className={inactiveRow ? 'is-inactive' : undefined}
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
                    </td>
                    {!isLocation && (
                      <td>
                        <code className="master-code-pill">{x.value}</code>
                      </td>
                    )}
                    {parentGroup && <td className="master-cell-muted">{parentLabel}</td>}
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
          onSaved={() => void loadUsage()}
        />
      )}
    </div>
  );
}
