/** Create / edit role dialog with its authorities, search filter, and regex action grouping. */
import {Dialog} from '@/modules/users/user-management/components/ui/Dialog';
import {Field} from '@/modules/users/user-management/components/ui/Field';
import {
  extractAuthorityAction,
  groupAuthoritiesByAction,
  isCrmDashboardRole,
} from '@/modules/users/user-management/lib/authority-groups';
import {Overview, Row} from '@/modules/users/user-management/lib/types';
import {useMemo, useState} from 'react';

export function RoleForm({
  data,
  role,
  selected = [],
  onSave,
  onClose,
}: {
  data: Overview;
  role?: Row;
  selected?: number[];
  onSave: (v: Row) => void;
  onClose: () => void;
}) {
  const [appId, setAppId] = useState<number>(role?.app_id ?? data.applications[0]?.id);
  const [selectedAuthIds, setSelectedAuthIds] = useState<number[]>(() => selected.map(Number));
  const [search, setSearch] = useState('');
  const [actionFilter, setActionFilter] = useState<string>('ALL');

  const selectedIdSet = useMemo(() => new Set(selectedAuthIds), [selectedAuthIds]);

  const appAuthorities = useMemo(() => {
    return data.authorities.filter(a => Number(a.app_id) === Number(appId));
  }, [data.authorities, appId]);

  const selectedApp = useMemo(
    () => data.applications.find(a => Number(a.id) === Number(appId)),
    [data.applications, appId],
  );

  const groupByAction = useMemo(
    () => isCrmDashboardRole(selectedApp?.app_name, role?.app_name, appAuthorities),
    [selectedApp?.app_name, role?.app_name, appAuthorities],
  );

  const searchFilteredAuthorities = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return appAuthorities;
    return appAuthorities.filter(
      a =>
        (a.authority_name && String(a.authority_name).toLowerCase().includes(q)) ||
        (a.description && String(a.description).toLowerCase().includes(q)),
    );
  }, [appAuthorities, search]);

  const allActionGroups = useMemo(
    () => (groupByAction ? groupAuthoritiesByAction(appAuthorities) : []),
    [groupByAction, appAuthorities],
  );

  const searchCountsByAction = useMemo(() => {
    const counts = new Map<string, number>();
    for (const auth of searchFilteredAuthorities) {
      const action = extractAuthorityAction(auth.authority_name);
      counts.set(action, (counts.get(action) ?? 0) + 1);
    }
    return counts;
  }, [searchFilteredAuthorities]);

  const filteredAuthorities = useMemo(() => {
    if (!groupByAction || actionFilter === 'ALL') return searchFilteredAuthorities;
    return searchFilteredAuthorities.filter(
      a => extractAuthorityAction(a.authority_name) === actionFilter,
    );
  }, [groupByAction, actionFilter, searchFilteredAuthorities]);

  const toggleAuth = (id: number) => {
    setSelectedAuthIds(prev =>
      prev.includes(id) ? prev.filter(x => x !== id) : [...prev, id],
    );
  };

  const selectAllVisible = () => {
    const visibleIds = filteredAuthorities.map(a => Number(a.id));
    setSelectedAuthIds(prev => Array.from(new Set([...prev, ...visibleIds])));
  };

  const deselectAllVisible = () => {
    const visibleIds = new Set(filteredAuthorities.map(a => Number(a.id)));
    setSelectedAuthIds(prev => prev.filter(id => !visibleIds.has(id)));
  };

  const renderAuthorityItem = (a: Row) => {
    const isChecked = selectedIdSet.has(Number(a.id));
    return (
      <label
        key={a.id}
        className={`pt-auth-item ${isChecked ? 'is-checked' : ''}`}
      >
        <input
          name={`authority-${a.id}`}
          type="checkbox"
          checked={isChecked}
          onChange={() => toggleAuth(Number(a.id))}
        />
        <div className="pt-auth-item-body">
          <span className="pt-auth-item-title">{a.authority_name}</span>
          {a.description && (
            <span className="pt-auth-item-desc">{a.description}</span>
          )}
        </div>
      </label>
    );
  };

  return (
    <Dialog
      title={role ? 'Edit Role' : 'Add Role'}
      onClose={onClose}
      onSubmit={f =>
        onSave({
          app_id: appId,
          role_name: f.get('role_name'),
          description: f.get('description'),
          authorities: selectedAuthIds,
        })
      }
    >
      {/* Hidden inputs ensure form data has all selected IDs regardless of DOM filtering */}
      {selectedAuthIds.map(id => (
        <input key={id} type="hidden" name="authorities" value={id} />
      ))}

      {!role && (
        <label className="pt-field">
          <span className="pt-form-label">Application</span>
          <select
            name="appId"
            className="pt-select"
            value={appId}
            onChange={e => {
              setAppId(Number(e.target.value));
              setSearch('');
              setActionFilter('ALL');
            }}
          >
            {data.applications.map(a => (
              <option key={a.id} value={a.id}>
                {a.app_name}
              </option>
            ))}
          </select>
        </label>
      )}
      <Field label="Role Name" name="role_name" defaultValue={role?.role_name} required fullWidth={Boolean(role)} />
      <Field label="Description" name="description" defaultValue={role?.description || ''} fullWidth />

      <div className="pt-field" style={{marginTop: 6}}>
        <div style={{display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 6}}>
          <span className="pt-form-label" style={{margin: 0}}>Authorities</span>
          <span style={{fontSize: '0.78rem', color: '#64748b'}}>
            <strong style={{color: '#002c5f'}}>{selectedAuthIds.length}</strong> selected
          </span>
        </div>

        {/* Search input & Action filter dropdown */}
        <div className="pt-auth-toolbar">
          <div className="pt-auth-search-box">
            <i className="fas fa-search pt-auth-search-icon" />
            <input
              name="authoritySearch"
              aria-label="Search authorities"
              type="text"
              className="pt-auth-search-input"
              placeholder="Search authority code or description..."
              value={search}
              onChange={e => setSearch(e.target.value)}
            />
            {search && (
              <button
                type="button"
                className="pt-auth-search-clear"
                title="Clear search"
                onClick={() => setSearch('')}
              >
                <i className="fas fa-times" />
              </button>
            )}
          </div>
          {groupByAction && allActionGroups.length > 1 && (
            <select
              name="actionFilter"
              aria-label="Filter authorities by action"
              className="pt-auth-action-select"
              value={actionFilter}
              onChange={e => setActionFilter(e.target.value)}
            >
              <option value="ALL">All actions ({searchFilteredAuthorities.length})</option>
              {allActionGroups.map(g => {
                const matchCount = searchCountsByAction.get(g.action) ?? 0;
                return (
                  <option
                    key={g.action}
                    value={g.action}
                    disabled={matchCount === 0 && actionFilter !== g.action}
                  >
                    {g.action} ({matchCount})
                  </option>
                );
              })}
            </select>
          )}
        </div>

        {/* Quick action buttons & count */}
        <div className="pt-auth-meta">
          <span>
            Showing <strong>{filteredAuthorities.length}</strong> of {appAuthorities.length}
            {groupByAction && actionFilter !== 'ALL' ? ` • ${actionFilter}` : ''}
          </span>
          {filteredAuthorities.length > 0 && (
            <div className="pt-auth-quick-actions">
              <button type="button" className="pt-auth-action-btn" onClick={selectAllVisible}>
                Select visible
              </button>
              <span style={{color: '#cbd5e1'}}>•</span>
              <button type="button" className="pt-auth-action-btn" onClick={deselectAllVisible}>
                Deselect visible
              </button>
            </div>
          )}
        </div>

        {/* Authorities Checklist */}
        <div className="pt-checks">
          {filteredAuthorities.length === 0 ? (
            <div className="pt-auth-empty">
              <i className="fas fa-search" style={{marginRight: 6, opacity: 0.6}} />
              No authorities match
              {search.trim() ? ` "${search.trim()}"` : ''}
              {groupByAction && actionFilter !== 'ALL' ? ` in ${actionFilter}` : ''}
            </div>
          ) : (
            filteredAuthorities.map(renderAuthorityItem)
          )}
        </div>
      </div>
    </Dialog>
  );
}
