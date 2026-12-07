/** Keeps the active stage and tab in step with the application (and with the tab asked for by the parent). */
import {useEffect} from 'react';
import {screenOf, stageForTab} from '@/modules/crm/applications/lib/workspace/stage';

export function useStageSync({
  a,
  setTab,
  setActiveStage,
  setActiveStageCode,
  initialTab,
  initialStageCode,
}: {
  a: any;
  setTab: (v: number) => void;
  setActiveStage: (v: string) => void;
  setActiveStageCode?: (v: string) => void;
  initialTab?: number;
  initialStageCode?: string;
}) {
  useEffect(() => {
    if (initialTab !== undefined) {
      // opened on Approvals without an explicit stage: show the stage that waits for this person (the card of a waiting group shows on every stage)
      const waiting = !initialStageCode && initialTab === 10 ? (a.approval?.current || []).find((c: any) => c.stageCode && c.steps.some((s: any) => s.canAct && !s.asAdmin)) : null;
      const stage = waiting && (a.workflow?.stages || []).find((s: any) => s.code === waiting.stageCode);
      const target = stage ? {screen: screenOf(stage), code: stage.code as string} : stageForTab(a, initialTab, initialStageCode);
      setTab(initialTab);
      setActiveStage(target.screen);
      setActiveStageCode?.(target.code);
    }
  }, [initialTab, initialStageCode, a.id]);
}
