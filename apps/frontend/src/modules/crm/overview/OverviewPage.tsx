import {AccessGate} from '@/modules/crm/shell/components/AccessGate';
import {useCrm} from '@/modules/crm/shell/components/CrmProvider';
import {PageHeading} from '@/modules/crm/shell/components/PageHeading';
import {OverviewScreen} from './components/OverviewScreen';

export default function OverviewPage() {
  const {rows, user, openApplication, goTo} = useCrm();
  return (
    <>
      <PageHeading page="Overview" newApplicationButton />
      <AccessGate authority="CRM_OVERVIEW_VIEW">
        <OverviewScreen rows={rows} user={user} open={openApplication} navigate={goTo} />
      </AccessGate>
    </>
  );
}
