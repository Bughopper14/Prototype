import {AccessGate} from '@/modules/crm/shell/components/AccessGate';
import {CrmDataGate} from '@/modules/crm/shell/components/CrmDataGate';
import {CrmPageLoading} from '@/modules/crm/shell/components/CrmPageLoading';
import {useCrm} from '@/modules/crm/shell/components/CrmProvider';
import {ActivityPage} from '@/modules/crm/shell/components/lazy';
import {PageHeading} from '@/modules/crm/shell/components/PageHeading';
import {ErrorPage} from '@/shared/ui/ErrorPage';

export default function ActivityRoute() {
  const {activities, openApplication, activitiesLoaded, activitiesError} = useCrm();
  return (
    <AccessGate authority="CRM_ACTIVITY_VIEW">
      <CrmDataGate>
        {activitiesError && !activities.length ? (
          <ErrorPage error={activitiesError} />
        ) : (
          <>
            <PageHeading page="Activity" />
            {!activitiesLoaded ? (
              <CrmPageLoading label="Loading activity..." />
            ) : (
              <ActivityPage activities={activities} onOpen={openApplication} showApplication />
            )}
          </>
        )}
      </CrmDataGate>
    </AccessGate>
  );
}
