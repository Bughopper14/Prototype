/** System Administration: users, apps, roles, authorities, audit log and sessions (LiugongApps admin console look). */
import {SessionsTab} from '@/modules/users/user-management/components/tabs/SessionsTab';
import {AuditTab} from '@/modules/users/user-management/components/tabs/AuditTab';
import {AuthoritiesTab} from '@/modules/users/user-management/components/tabs/AuthoritiesTab';
import {RolesTab} from '@/modules/users/user-management/components/tabs/RolesTab';
import {ApplicationsTab} from '@/modules/users/user-management/components/tabs/ApplicationsTab';
import {DepartmentsTab} from '@/modules/users/user-management/components/tabs/DepartmentsTab';
import {UsersTab} from '@/modules/users/user-management/components/tabs/UsersTab';
import {Overview, TABS, Tab} from '@/modules/users/user-management/lib/types';
import {call} from '@/modules/users/user-management/lib/um-api';
import {useCallback, useEffect, useRef, useState, type ReactNode} from 'react';
import '../user-management.css';

export function UserManagement({
  currentUserId,
  fullName,
  onLoadError,
}: {
  currentUserId: number;
  fullName?: string;
  /** The first load failed, so there is nothing to show. */
  onLoadError: (error: unknown) => void;
}) {
  const [data, setData] = useState<Overview | null>(null);
  const [tab, setTab] = useState<Tab>('users');
  const [error, setError] = useState<string | null>(null);
  const [info, setInfo] = useState<{text: string; id: number} | null>(null);
  const [dialog, setDialog] = useState<ReactNode>(null);

  useEffect(() => {
    if (!info) return;
    const timer = window.setTimeout(() => setInfo(null), 10_000);
    return () => window.clearTimeout(timer);
  }, [info]);

  const loadedRef = useRef(false);
  const load = useCallback(async () => {
    try {
      setData(await call('/overview'));
      loadedRef.current = true;
      setError(null);
    } catch (e) {
      if (loadedRef.current) setError(e instanceof Error ? e.message : 'Failed to load');
      else onLoadError(e);
    }
  }, [onLoadError]);
  useEffect(() => {
    load();
  }, [load]);

  /** Runs a mutation, then refreshes the overview and reports the outcome. */
  async function act(work: () => Promise<{message?: string} | void>) {
    try {
      const result = await work();
      setInfo({text: (result && result.message) || 'Saved successfully.', id: Date.now()});
      setError(null);
      setDialog(null);
      await load();
    } catch (e) {
      setInfo(null);
      setError(e instanceof Error ? e.message : 'Failed');
    }
  }

  if (!data) return <div className="um-empty">Loading data…</div>;
  const authoritiesByRole = new Map<number, number[]>();
  data.roleAuthorities.forEach(ra =>
    authoritiesByRole.set(ra.role_id, [...(authoritiesByRole.get(ra.role_id) || []), ra.authority_id]),
  );
  const counts: Partial<Record<Tab, number>> = {
    users: data.users.length,
    departments: data.departments?.length || 0,
    applications: data.applications.length,
    roles: data.roles.length,
    authorities: data.authorities.length,
  };
  const empty = (cols: number, message = 'No data available.') => (
    <tr>
      <td colSpan={cols} className="um-empty">
        {message}
      </td>
    </tr>
  );

  return (
    <>
      <div className="um-head">
        <div>
          <h4>
            <i className="fas fa-shield-alt" />
            System Administration
          </h4>
          <small>Manage users, roles, authorities, and access control</small>
        </div>
        {fullName && (
          <div className="um-logged">
            Logged in as: <strong>{fullName}</strong>
          </div>
        )}
      </div>

      {error && (
        <div
          className="um-notice error"
          role="alert"
          style={
            dialog
              ? {
                  position: 'fixed',
                  top: 16,
                  left: '50%',
                  transform: 'translateX(-50%)',
                  zIndex: 2000,
                  maxWidth: 'min(560px, calc(100vw - 32px))',
                  width: 'max-content',
                  boxShadow: '0 10px 30px rgba(15, 23, 42, 0.25)',
                }
              : undefined
          }
          onClick={() => setError(null)}
        >
          {error}
        </div>
      )}
      {info && (
        <div className="um-notice ok" onClick={() => setInfo(null)}>
          {info.text}
        </div>
      )}

      <div className="um-card">
        <nav className="um-tabs" role="tablist">
          {TABS.map(t => (
            <button
              key={t.key}
              type="button"
              role="tab"
              aria-selected={tab === t.key}
              className={tab === t.key ? 'active' : ''}
              onClick={() => setTab(t.key)}
            >
              <i className={`fas ${t.icon}`} /> {t.label}
              {counts[t.key] !== undefined && (
                <span className={`um-count ${t.key === 'authorities' ? 'primary' : ''}`}>
                  {counts[t.key]}
                </span>
              )}
            </button>
          ))}
        </nav>

        {tab === 'users' && (
          <UsersTab data={data} act={act} setDialog={setDialog} currentUserId={currentUserId} empty={empty} />
        )}

        {tab === 'departments' && (
          <DepartmentsTab data={data} act={act} setDialog={setDialog} empty={empty} />
        )}

        {tab === 'applications' && (
          <ApplicationsTab data={data} act={act} setDialog={setDialog} empty={empty} />
        )}

        {tab === 'roles' && (
          <RolesTab
            data={data}
            act={act}
            setDialog={setDialog}
            authoritiesByRole={authoritiesByRole}
            empty={empty}
          />
        )}

        {tab === 'authorities' && (
          <AuthoritiesTab data={data} act={act} setDialog={setDialog} empty={empty} />
        )}

        {tab === 'audit' && <AuditTab data={data} empty={empty} />}

        {tab === 'sessions' && <SessionsTab data={data} act={act} empty={empty} />}
      </div>

      {dialog}
    </>
  );
}
