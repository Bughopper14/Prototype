/** Audit log. */
import {fmt} from '@/modules/users/user-management/lib/um-api';
import {SectionHead} from '@/modules/users/user-management/components/ui/SectionHead';
import {filterRows} from '@/modules/users/user-management/lib/search';
import {useMemo, useState, type ReactNode} from 'react';
import type {Overview} from '@/modules/users/user-management/lib/types';

export function AuditTab({data, empty}: {data: Overview; empty: (cols: number, message?: string) => ReactNode}) {
  const [search, setSearch] = useState('');

  const filteredAudits = useMemo(
    () =>
      filterRows(data.audits, search, a => [
        a.username || 'System',
        a.app_name,
        a.action,
        a.ip_address,
        fmt(a.timestamp),
      ]),
    [data.audits, search],
  );

  return (
    <>
      <SectionHead
        icon="fa-history"
        color="#64748b"
        title="Audit Logs"
        extra={
          search.trim() ? (
            <span className="um-pill secondary">
              {filteredAudits.length} / {data.audits.length} Logs
            </span>
          ) : undefined
        }
        search={{
          value: search,
          onChange: setSearch,
          placeholder: 'Search user, app, action, or IP...',
        }}
      />
      <div className="um-table-wrap">
        <table className="um-table">
          <thead>
            <tr>
              <th>Timestamp</th>
              <th>User</th>
              <th>Application</th>
              <th>Action</th>
              <th>IP Address</th>
            </tr>
          </thead>
          <tbody>
            {filteredAudits.length === 0 &&
              empty(5, search.trim() ? `No audit logs matching "${search.trim()}".` : undefined)}
            {filteredAudits.map(a => (
              <tr key={a.id}>
                <td>
                  <span className="um-muted">{fmt(a.timestamp)}</span>
                </td>
                <td>
                  <strong>{a.username || 'System'}</strong>
                </td>
                <td>
                  <span className="badge-app">{a.app_name}</span>
                </td>
                <td>
                  <small>{a.action}</small>
                </td>
                <td>
                  <span className="um-muted">{a.ip_address || '—'}</span>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </>
  );
}
