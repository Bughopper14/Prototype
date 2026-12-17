import {AccessGate} from '@/modules/crm/shell/components/AccessGate';
import {CrmDataGate} from '@/modules/crm/shell/components/CrmDataGate';
import {useCrm} from '@/modules/crm/shell/components/CrmProvider';
import {hasAuthority} from '@/shared/lib/auth';
import {useParams} from 'react-router';
import {CustomerDirectory} from './components/CustomerDirectory';

export default function CustomersPage() {
  const {customerKey} = useParams<{customerKey?: string}>();
  const {customers, rows, user, activities, openApplication, startNewApplication, notify, dataLoaded, loading, loadError, reload} = useCrm();
  return (
    <AccessGate authority={['CRM_CUSTOMER_VIEW', 'CRM_CUSTOMER_VIEW_ALL']}>
      {/* an opened customer shows its own answer, with the way back to the list */}
      <CrmDataGate ready={!!customerKey}>
        <CustomerDirectory
          customers={customers}
          rows={rows}
          user={user}
          activities={activities}
          open={openApplication}
          startNewApplication={hasAuthority(user, 'CRM_APPLICATION_CREATE') ? startNewApplication : undefined}
          notify={notify}
          dataLoaded={dataLoaded}
          loading={loading}
          loadError={loadError}
          onRetry={reload}
        />
      </CrmDataGate>
    </AccessGate>
  );
}
