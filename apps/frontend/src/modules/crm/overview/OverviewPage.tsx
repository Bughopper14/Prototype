import {AccessGate} from '@/modules/crm/shell/components/AccessGate';
import {CrmDataGate} from '@/modules/crm/shell/components/CrmDataGate';
import {useCrm} from '@/modules/crm/shell/components/CrmProvider';
import {PageHeading} from '@/modules/crm/shell/components/PageHeading';
import {OverviewScreen} from './components/OverviewScreen';

export default function OverviewPage() {
  const {rows, user, openApplication, goTo} = useCrm();
  return (
    <AccessGate authority="CRM_OVERVIEW_VIEW">
      <CrmDataGate>
        <PageHeading page="Overview" newApplicationButton />
        <OverviewScreen rows={rows} user={user} open={openApplication} navigate={goTo} />
      </CrmDataGate>
    </AccessGate>
  );
}
