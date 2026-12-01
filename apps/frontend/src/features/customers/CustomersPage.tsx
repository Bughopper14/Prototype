import {AccessGate} from '@/features/crm/components/AccessGate';
import {useCrm} from '@/features/crm/components/CrmProvider';
import {hasAuthority} from '@/shared/lib/auth';
import {CustomerDirectory} from './components/CustomerDirectory';

export default function CustomersPage() {
  const {customers, rows, user, activities, openApplication, startNewApplication, notify} = useCrm();
  return (
    <AccessGate authority="CRM_CUSTOMER_VIEW" page="Customers">
      <CustomerDirectory
        customers={customers}
        rows={rows}
        user={user}
        activities={activities}
        open={openApplication}
        startNewApplication={hasAuthority(user, 'CRM_APPLICATION_CREATE') ? startNewApplication : undefined}
        notify={notify}
      />
    </AccessGate>
  );
}
