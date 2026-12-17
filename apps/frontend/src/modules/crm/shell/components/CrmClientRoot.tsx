import type {ReactNode} from 'react';
import {ErrorPage} from '@/shared/ui/ErrorPage';
import {CrmProvider} from './CrmProvider';
import {CrmShell} from './CrmShell';
import {CrmStyles} from './CrmStyles';

/** Styles, shared data (CrmProvider) and the navigation shell around every /crm-dashboard page. */
export function CrmClientRoot({user, children}: {user: any; children: ReactNode}) {
  // No CRM role (`crmAccess: false`): show only the notice, so no CRM data is requested.
  if (!user?.crmAccess) {
    return (
      <>
        <CrmStyles />
        <ErrorPage kind="no-crm-role" />
      </>
    );
  }
  return (
    <>
      <CrmStyles />
      <CrmProvider user={user}>
        <CrmShell>{children}</CrmShell>
      </CrmProvider>
    </>
  );
}
