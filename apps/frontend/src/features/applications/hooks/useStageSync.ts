/** Keeps the active stage and tab in step with the application (and with the tab asked for by the parent). */
import {useEffect} from 'react';
import {
  initialScreen,
  isPreAnalysisApplication,
  stageForTab,
} from '@/features/applications/lib/workspace/stage';
import {firstStageCode} from '@/shared/master-data';

export function useStageSync({
  a,
  tab,
  setTab,
  setActiveStage,
  setActiveStageCode,
  initialTab,
}: {
  a: any;
  draft: any;
  tab: number;
  setTab: (v: number) => void;
  setActiveStage: (v: string) => void;
  setActiveStageCode?: (v: string) => void;
  initialTab?: number;
}) {
  useEffect(() => {
    if (initialTab !== undefined) return;
    setActiveStage(initialScreen(a));
    setActiveStageCode?.(a?.stage || firstStageCode() || '');
    if (isPreAnalysisApplication(a) && tab === 0) setTab(8);
  }, [a.id, a.stage, initialTab]);

  useEffect(() => {
    if (initialTab !== undefined) {
      const target = stageForTab(a, initialTab);
      setTab(initialTab);
      setActiveStage(target.screen);
      setActiveStageCode?.(target.code);
    }
  }, [initialTab, a.id]);
}
