import {AccessGate} from '@/modules/crm/shell/components/AccessGate';
import {useCrm} from '@/modules/crm/shell/components/CrmProvider';
import {ActivityPage} from '@/modules/crm/shell/components/lazy';
import {PageHeading} from '@/modules/crm/shell/components/PageHeading';

export default function ActivityRoute() {
  const {activities, openApplication} = useCrm();
  return (
    <>
      <PageHeading page="Activity" />
      <AccessGate authority="CRM_ACTIVITY_VIEW">
        <ActivityPage activities={activities} onOpen={openApplication} showApplication />
      </AccessGate>
    </>
  );
}
