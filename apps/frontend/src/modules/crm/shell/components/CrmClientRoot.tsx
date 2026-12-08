import type {ReactNode} from 'react';
import {hasAuthority} from '@/shared/lib/auth';
import {AccessGate} from './AccessGate';
import {CrmProvider} from './CrmProvider';
import {CrmShell} from './CrmShell';
import {CrmStyles} from './CrmStyles';

/** Styles, shared data (CrmProvider) and the navigation shell around every /crm-dashboard page. */
export function CrmClientRoot({user, children}: {user: any; children: ReactNode}) {
  // No CRM role or no dashboard permission: show only the notice, so no CRM data is requested.
  if (!hasAuthority(user, 'CRM_DASHBOARD_ACCESS')) {
    return (
      <>
        <CrmStyles />
        <AccessGate authority="CRM_DASHBOARD_ACCESS" standalone>
          {null}
        </AccessGate>
      </>
    );
  }
  return (
    <>
      <CrmStyles />
      <CrmProvider user={user}>
        <CrmShell>
          <AccessGate authority="CRM_DASHBOARD_ACCESS">
            {children}
          </AccessGate>
        </CrmShell>
      </CrmProvider>
    </>
  );
}
