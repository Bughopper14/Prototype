/** Applications registered in the portal. */
import {ApplicationForm} from '@/modules/users/user-management/components/forms/ApplicationForm';
import {call} from '@/modules/users/user-management/lib/um-api';
import {SectionHead} from '@/modules/users/user-management/components/ui/SectionHead';
import {AddButton} from '@/modules/users/user-management/components/ui/AddButton';
import {usePortalConfirm} from '@/modules/users/user-management/components/ui/ConfirmDialog';
import {filterRows} from '@/modules/users/user-management/lib/search';
import {useMemo, useState, type ReactNode} from 'react';
import type {Overview} from '@/modules/users/user-management/lib/types';

export function ApplicationsTab({
  data,
  act,
  setDialog,
  empty,
}: {
  data: Overview;
  act: (work: () => Promise<{message?: string} | void>) => Promise<void>;
  setDialog: (dialog: ReactNode) => void;
  empty: (cols: number, message?: string) => ReactNode;
}) {
  const [askConfirm, confirmModal] = usePortalConfirm();
  const [search, setSearch] = useState('');

  const filteredApps = useMemo(
    () => filterRows(data.applications, search, a => [a.app_name, a.url_path, a.description]),
    [data.applications, search],
  );

  return (
    <>
      <SectionHead
        icon="fa-layer-group"
        color="#0dcaf0"
        title="Manage Applications"
        extra={
          search.trim() ? (
            <span className="um-pill primary">
              {filteredApps.length} / {data.applications.length} Apps
            </span>
          ) : undefined
        }
        search={{
          value: search,
          onChange: setSearch,
          placeholder: 'Search app name, URL path, description...',
        }}
        action={
          <AddButton
            label="Add Application"
            onClick={() =>
              setDialog(
                <ApplicationForm
                  onSave={v => act(() => call('/applications', 'POST', v))}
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
              <th>App Name</th>
              <th>URL Path</th>
              <th>Description</th>
              <th style={{width: 80}}>Actions</th>
            </tr>
          </thead>
          <tbody>
            {filteredApps.length === 0 &&
              empty(4, search.trim() ? `No applications matching "${search.trim()}".` : undefined)}
            {filteredApps.map(a => (
              <tr key={a.id}>
                <td>
                  <i
                    className={a.icon_class || 'fas fa-layer-group'}
                    style={{color: '#002c5f', marginRight: 8}}
                  />
                  <strong>{a.app_name}</strong>
                </td>
                <td>
                  <code>{a.url_path}</code>
                </td>
                <td>
                  <span className="um-muted">{a.description}</span>
                </td>
                <td>
                  <div className="um-actions">
                    <button
                      type="button"
                      className="um-btn danger"
                      aria-label={`Delete ${a.app_name}`}
                      onClick={async () => {
                        if (
                          await askConfirm({
                            title: 'Delete application?',
                            message: `Delete application "${a.app_name}"?`,
                            confirmLabel: 'Delete',
                            danger: true,
                          })
                        ) {
                          await act(() => call(`/applications/${a.id}`, 'DELETE'));
                        }
                      }}
                    >
                      <i className="fas fa-trash" />
                    </button>
                  </div>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {confirmModal}
    </>
  );
}
