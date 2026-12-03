import {usePageTitle, useSession} from '@/shared/lib/session';
import {Suspense} from 'react';
import {Outlet} from 'react-router';
import {CrmClientRoot} from './components/CrmClientRoot';
import {CrmPageLoading} from './components/CrmPageLoading';

export default function CrmLayout() {
  usePageTitle('LiuGong Finance - Origination Workspace');
  const user = useSession();
  return (
    <CrmClientRoot user={user}>
      <Suspense fallback={<CrmPageLoading label="Loading page..." />}>
        <Outlet />
      </Suspense>
    </CrmClientRoot>
  );
}
