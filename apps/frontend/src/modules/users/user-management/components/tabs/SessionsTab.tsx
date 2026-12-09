/** Active and past sessions, with terminate. */
import {call} from '@/modules/users/user-management/lib/um-api';
import {fmt} from '@/modules/users/user-management/lib/um-api';
import {SectionHead} from '@/modules/users/user-management/components/ui/SectionHead';
import {filterRows} from '@/modules/users/user-management/lib/search';
import {useMemo, useState, type ReactNode} from 'react';
import type {Overview} from '@/modules/users/user-management/lib/types';

export function SessionsTab({
  data,
  act,
  empty,
}: {
  data: Overview;
  act: (work: () => Promise<{message?: string} | void>) => Promise<void>;
  empty: (cols: number, message?: string) => ReactNode;
}) {
  const [search, setSearch] = useState('');

  const filteredSessions = useMemo(
    () =>
      filterRows(data.sessions, search, s => [
        s.session_id,
        s.username,
        s.app_name || 'Portal Apps',
        s.is_invalidated
          ? 'Force Logged Out'
          : s.logout_time
            ? `User Logout (${fmt(s.logout_time)})`
            : s.is_expired
              ? 'Expired'
              : 'Active',
        fmt(s.login_time),
      ]),
    [data.sessions, search],
  );

  return (
    <>
      <SectionHead
        icon="fa-sign-in-alt"
        color="#002c5f"
        title="Session Logs"
        extra={
          search.trim() ? (
            <span className="um-pill primary">
              {filteredSessions.length} / {data.sessions.length} Sessions
            </span>
          ) : undefined
        }
        search={{
          value: search,
          onChange: setSearch,
          placeholder: 'Search session ID, user, app, status...',
        }}
      />
      <div className="um-table-wrap">
        <table className="um-table">
          <thead>
            <tr>
              <th>Session ID</th>
              <th>User</th>
              <th>Application</th>
              <th>Login Time</th>
              <th>Last Activity</th>
              <th>Status / Logout Time</th>
              <th style={{width: 110}}>Actions</th>
            </tr>
          </thead>
          <tbody>
            {filteredSessions.length === 0 &&
              empty(7, search.trim() ? `No sessions matching "${search.trim()}".` : undefined)}
            {filteredSessions.map(s => {
              const active = !s.logout_time && !s.is_invalidated && !s.is_expired;
              return (
                <tr key={s.id}>
                  <td>
                    <code className="um-muted">{String(s.session_id || '').slice(0, 8)}...</code>
                  </td>
                  <td>
                    <strong>{s.username || '-'}</strong>
                  </td>
                  <td>
                    <span className="badge-app">{s.app_name || 'Portal Apps'}</span>
                  </td>
                  <td>
                    <small>{fmt(s.login_time)}</small>
                  </td>
                  <td>
                    <small>{fmt(s.last_activity)}</small>
                  </td>
                  <td>
                    {s.is_invalidated ? (
                      <span className="um-pill solid-danger">Force Logged Out</span>
                    ) : s.logout_time ? (
                      <span style={{display: 'inline-flex', alignItems: 'center', gap: 6}}>
                        <span className="um-pill secondary">User Logout</span>
                        <small>{fmt(s.logout_time)}</small>
                      </span>
                    ) : s.is_expired ? (
                      <span className="um-pill secondary">Expired</span>
                    ) : (
                      <span className="um-pill solid-success">Active</span>
                    )}
                  </td>
                  <td>
                    {active ? (
                      <div className="um-actions">
                        <button
                          type="button"
                          className="um-btn danger-outline"
                          title="Terminate this session"
                          onClick={() => act(() => call(`/sessions/${s.session_id}/terminate`, 'POST', {}))}
                        >
                          <i className="fas fa-power-off" />
                          Terminate
                        </button>
                      </div>
                    ) : (
                      <span className="um-muted">—</span>
                    )}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </>
  );
}
