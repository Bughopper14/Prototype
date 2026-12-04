/** The audit trail of this application: kept up to date, with the jump to where an entry happened. */
import {ACTIVITY_EVENT, fetchApplicationActivities} from '@/modules/crm/activity/lib/activity-store';
import {SCREEN} from '@/shared/master-data';
import {useEffect, useMemo} from 'react';

export function useApplicationActivity({
  activeStage,
  setActiveStage,
  setTab,
  setError,
  isPreAnalysisReached,
  localActivities,
  setLocalActivities,
  a,
}: {
  activeStage: string;
  setActiveStage: React.Dispatch<React.SetStateAction<string>>;
  setTab: React.Dispatch<React.SetStateAction<number>>;
  setError: React.Dispatch<React.SetStateAction<string>>;
  isPreAnalysisReached: boolean;
  localActivities: import('@/modules/crm/activity/lib/types').SystemActivity[];
  setLocalActivities: React.Dispatch<
    React.SetStateAction<import('@/modules/crm/activity/lib/types').SystemActivity[]>
  >;
  a: any;
}) {
  // The application's feed comes from the server (crm_application_activity_logs), refreshed after each recorded change.
  useEffect(() => {
    // A new application has no activity until it is saved
    if (!a.id || a.isNew) return;
    let live = true;
    const load = () =>
      fetchApplicationActivities(String(a.id))
        .then(list => live && setLocalActivities(list))
        .catch(() => {});
    load();
    window.addEventListener(ACTIVITY_EVENT, load);
    return () => {
      live = false;
      window.removeEventListener(ACTIVITY_EVENT, load);
    };
  }, [a.id]);

  // Workflow moves are logged by the server too, so the feed already holds them (no merge with approvalLogs).
  const applicationActivities = useMemo(
    () => [...localActivities].sort((x, y) => new Date(y.timestamp).getTime() - new Date(x.timestamp).getTime()),
    [localActivities],
  );

  const handleOpenSectionFromActivity = (_appId: string, targetTabIndex?: number) => {
    if (targetTabIndex !== undefined) {
      if (targetTabIndex === 8) {
        setActiveStage(SCREEN.PRE_ANALYSIS);
      } else if ([0, 5, 1].includes(targetTabIndex)) {
        if (activeStage !== SCREEN.FAP && !isPreAnalysisReached) {
          setActiveStage(SCREEN.FAP);
        }
      } else if ([2, 4].includes(targetTabIndex)) {
        setActiveStage(SCREEN.PRE_ANALYSIS);
      }
      setTab(targetTabIndex);
      setError('');
    }
  };

  return {
    applicationActivities,
    handleOpenSectionFromActivity,
  };
}
