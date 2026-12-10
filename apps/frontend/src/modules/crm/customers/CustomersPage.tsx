import {AccessGate} from '@/modules/crm/shell/components/AccessGate';
import {useCrm} from '@/modules/crm/shell/components/CrmProvider';
import {hasAuthority} from '@/shared/lib/auth';
import {CustomerDirectory} from './components/CustomerDirectory';

export default function CustomersPage() {
  const {customers, rows, user, activities, openApplication, startNewApplication, notify, dataLoaded} = useCrm();
  return (
    <AccessGate authority={['CRM_CUSTOMER_VIEW', 'CRM_CUSTOMER_VIEW_ALL']}>
      <CustomerDirectory
        customers={customers}
        rows={rows}
        user={user}
        activities={activities}
        open={openApplication}
        startNewApplication={hasAuthority(user, 'CRM_APPLICATION_CREATE') ? startNewApplication : undefined}
        notify={notify}
        dataLoaded={dataLoaded}
      />
    </AccessGate>
  );
}
