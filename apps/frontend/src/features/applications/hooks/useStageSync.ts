/** Keeps the active stage and tab in step with the application (and with the tab asked for by the parent). */
import {useEffect} from 'react';
import {stageForTab} from '@/features/applications/lib/workspace/stage';

export function useStageSync({
  a,
  setTab,
  setActiveStage,
  setActiveStageCode,
  initialTab,
}: {
  a: any;
  setTab: (v: number) => void;
  setActiveStage: (v: string) => void;
  setActiveStageCode?: (v: string) => void;
  initialTab?: number;
}) {
  useEffect(() => {
    if (initialTab !== undefined) {
      const target = stageForTab(a, initialTab);
      setTab(initialTab);
      setActiveStage(target.screen);
      setActiveStageCode?.(target.code);
    }
  }, [initialTab, a.id]);
}
