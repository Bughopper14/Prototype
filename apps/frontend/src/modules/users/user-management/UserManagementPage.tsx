import {PortalShell} from '@/modules/users/portal/components/PortalShell';
import {UserManagement} from '@/modules/users/user-management/components/UserManagement';
import {api} from '@/shared/lib/api';
import {usePageTitle, useSession} from '@/shared/lib/session';
import {useEffect, useState} from 'react';
import {ErrorPage} from '@/shared/ui/ErrorPage';

export default function UserManagementPage() {
  usePageTitle('User Management - LiuGong Apps Portal');
  const user = useSession();
  const [allowed, setAllowed] = useState<boolean | null>(null);
  const [error, setError] = useState<unknown>(null);

  useEffect(() => {
    api('/portal/access')
      .then(access => setAllowed(Boolean(access?.manageSystem)))
      .catch(setError);
  }, []);

  if (error) return <ErrorPage error={error} />;
  if (allowed === null) return <div className="loading-strip" />;
  if (!allowed) return <ErrorPage kind="access-restricted" />;

  return (
    <PortalShell name={user.name} wide>
      <UserManagement currentUserId={user.portalUserId} fullName={user.name} onLoadError={setError} />
    </PortalShell>
  );
}
