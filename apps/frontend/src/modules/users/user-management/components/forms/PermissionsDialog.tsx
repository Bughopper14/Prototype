/** Per-user application access dialog. */
import {Dialog} from '@/modules/users/user-management/components/ui/Dialog';
import {SearchableRoleSelect} from '@/modules/users/user-management/components/ui/SearchableRoleSelect';
import {Row} from '@/modules/users/user-management/lib/types';
import {call} from '@/modules/users/user-management/lib/um-api';
import {useEffect, useState} from 'react';

export function PermissionsDialog({
  userId,
  name,
  onSave,
  onClose,
}: {
  userId: number;
  name: string;
  onSave: (v: Row) => void;
  onClose: () => void;
}) {
  const [state, setState] = useState<{
    applications: Row[];
    currentPermissions: Record<string, number>;
    roles: Row[];
  } | null>(null);
  useEffect(() => {
    call(`/users/${userId}/permissions`).then(setState);
  }, [userId]);
  return (
    <Dialog
      title={`Access Permissions - ${name}`}
      onClose={onClose}
      onSubmit={f => onSave(Object.fromEntries([...f.entries()].map(([k, v]) => [k, v || null])))}
    >
      {!state ? (
        <p>Loading…</p>
      ) : (
        state.applications.map(a => (
          <div key={a.id} className="pt-field">
            <span className="pt-form-label">{a.app_name}</span>
            <SearchableRoleSelect
              name={String(a.id)}
              roles={state.roles.filter(r => r.app_id === a.id)}
              value={state.currentPermissions[a.id] ?? ''}
            />
          </div>
        ))
      )}
    </Dialog>
  );
}
