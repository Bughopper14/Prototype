/** Roles and the authorities each one grants. */
import {RoleForm} from '@/modules/users/user-management/components/forms/RoleForm';
import {call} from '@/modules/users/user-management/lib/um-api';
import {SectionHead} from '@/modules/users/user-management/components/ui/SectionHead';
import {AddButton} from '@/modules/users/user-management/components/ui/AddButton';
import {usePortalConfirm} from '@/modules/users/user-management/components/ui/ConfirmDialog';
import {filterRows} from '@/modules/users/user-management/lib/search';
import {useMemo, useState, type ReactNode} from 'react';
import type {Overview, Row} from '@/modules/users/user-management/lib/types';

export function RolesTab({
  data,
  act,
  setDialog,
  authoritiesByRole,
  empty,
}: {
  data: Overview;
  act: (work: () => Promise<{message?: string} | void>) => Promise<void>;
  setDialog: (dialog: ReactNode) => void;
  authoritiesByRole: Map<number, number[]>;
  empty: (cols: number, message?: string) => ReactNode;
}) {
  const [askConfirm, confirmModal] = usePortalConfirm();
  const [search, setSearch] = useState('');

  const authorityById = useMemo(() => {
    const map = new Map<number, Row>();
    data.authorities.forEach(a => map.set(a.id, a));
    return map;
  }, [data.authorities]);

  const filteredRoles = useMemo(
    () =>
      filterRows(data.roles, search, r => {
        const ids = authoritiesByRole.get(r.id) || [];
        return [
          r.role_name,
          r.description,
          r.app_name,
          ...ids.map(id => authorityById.get(id)?.authority_name),
        ];
      }),
    [data.roles, search, authoritiesByRole, authorityById],
  );

  return (
    <>
      <SectionHead
        icon="fa-user-tag"
        color="#198754"
        title="Manage Roles"
        extra={
          <span className="um-pill success">
            {search.trim() ? `${filteredRoles.length} / ${data.roles.length} Roles` : `${data.roles.length} Roles`}
          </span>
        }
        search={{
          value: search,
          onChange: setSearch,
          placeholder: 'Search role, app, or authority...',
        }}
        action={
          <AddButton
            label="Add Role"
            onClick={() =>
              setDialog(
                <RoleForm
                  data={data}
                  onSave={v => act(() => call('/roles', 'POST', v))}
                  onClose={() => setDialog(null)}
                />,
              )
            }
          />
        }
      />
      <div className="um-table-wrap">
        <table className="um-table">
          <thead>
            <tr>
              <th>Role Name</th>
              <th>App</th>
              <th>Authorities</th>
              <th style={{width: 100}}>Actions</th>
            </tr>
          </thead>
          <tbody>
            {filteredRoles.length === 0 &&
              empty(4, search.trim() ? `No roles matching "${search.trim()}".` : undefined)}
            {filteredRoles.map(r => {
              const ids = authoritiesByRole.get(r.id) || [];
              return (
                <tr key={r.id}>
                  <td>
                    <div style={{display: 'flex', alignItems: 'center', gap: 4}}>
                      <strong>{r.role_name}</strong>
                      <span className="um-pill primary" title="Number of authorities granted to this role">
                        {ids.length} authorities
                      </span>
                    </div>
                    {r.description && <div className="um-muted">{r.description}</div>}
                  </td>
                  <td>
                    <span className="badge-app">{r.app_name}</span>
                  </td>
                  <td>
                    <div className="um-muted" style={{fontWeight: 700, marginBottom: 4}}>
                      <i className="fas fa-check-circle" style={{color: '#198754', marginRight: 4}} />
                      {ids.length} active authorities:
                    </div>
                    {ids.map(id => {
                      const auth = authorityById.get(id);
                      return auth ? (
                        <span key={id} className="badge-auth">
                          {auth.authority_name}
                        </span>
                      ) : null;
                    })}
                  </td>
                  <td>
                    <div className="um-actions">
                      <button
                        type="button"
                        className="um-btn warning"
                        aria-label={`Edit ${r.role_name}`}
                        onClick={() =>
                          setDialog(
                            <RoleForm
                              data={data}
                              role={r}
                              selected={ids}
                              onSave={v => act(() => call(`/roles/${r.id}`, 'PUT', v))}
                              onClose={() => setDialog(null)}
                            />,
                          )
                        }
                      >
                        <i className="fas fa-edit" />
                      </button>
                      <button
                        type="button"
                        className="um-btn danger"
                        aria-label={`Delete ${r.role_name}`}
                        onClick={async () => {
                          if (
                            await askConfirm({
                              title: 'Delete role?',
                              message: `Delete role "${r.role_name}"?`,
                              confirmLabel: 'Delete',
                              danger: true,
                            })
                          ) {
                            await act(() => call(`/roles/${r.id}`, 'DELETE'));
                          }
                        }}
                      >
                        <i className="fas fa-trash" />
                      </button>
                    </div>
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
      {confirmModal}
    </>
  );
}
