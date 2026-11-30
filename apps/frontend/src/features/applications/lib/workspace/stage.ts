/** Which stage and screen an application is in, worked out from its stage field and the form of each stage of its workflow. */
import {firstStageCode, SCREEN, screenOfStage, screenOfStageCode} from '@/shared/master-data';

/** The application has been submitted past the FAP stage: the stage it is in opens the Pre-analysis screen. */
export const isPreAnalysisApplication = (a: any) => screenOfStageCode(a, a.stage) === SCREEN.PRE_ANALYSIS;

/** Same, but the unsaved draft counts too. */
export const isPreAnalysisReached = (a: any, draft: any) => isPreAnalysisApplication(a) || screenOfStageCode(a, draft.stage) === SCREEN.PRE_ANALYSIS;

/** The screen to show when the application is opened: the screen of its stage (the FAP screen for an application that has none yet). */
export const initialScreen = (a: any) => screenOfStageCode(a, a.stage || firstStageCode()) ?? SCREEN.FAP;

/** A stage of the workflow an application runs in (from the backend). */
export type WorkflowStage = {code: string; name: string; groupCode: string; formCode: string | null; order: number};

/** The screen a workflow stage opens, decided by the form of the stage (see screenOfStage). The code or name of the stage never decides it. */
export const screenOf = (stage: {code: string; formCode?: string | null}): string => screenOfStage(stage);

/** Resolves the initial workspace screen and stage code when opening with an explicit tab (e.g. FAP tab 0 vs Pre-analysis tab 8). */
export const stageForTab = (a: any, tab?: number): {screen: string; code: string} => {
  const wfStages: WorkflowStage[] = a?.workflow?.stages || [];
  const findCode = (scr: string) => wfStages.find(s => screenOf(s) === scr)?.code;
  if (tab === 8) {
    return {
      screen: SCREEN.PRE_ANALYSIS,
      code: findCode(SCREEN.PRE_ANALYSIS) || a?.stage || firstStageCode() || '',
    };
  }
  if (tab !== undefined && [0, 1, 5].includes(tab)) {
    return {
      screen: SCREEN.FAP,
      code: findCode(SCREEN.FAP) || a?.stage || firstStageCode() || '',
    };
  }
  const screen = initialScreen(a);
  return {
    screen,
    code: a?.stage || findCode(screen) || firstStageCode() || '',
  };
};
