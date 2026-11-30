/** Tab bar for the current stage. */
import {HIDDEN_PRE_SUBMIT_TARGETS} from '@/features/applications/components/workspace/dialogs/ApprovalDialogs';
import {useWorkspace} from '@/features/applications/components/workspace/WorkspaceContext';
import {screenOf} from '@/features/applications/lib/workspace/stage';

/** Tabs a new application can use before its first save: FAP form, financial statements, Pre-Analysis. */
const OPEN_BEFORE_SAVE = [0, 4, 8];

function resolveSelectedStageCode(a: any, activeStage: string, activeStageCode: string): string {
  const stageProgress = (a?.stageProgress || []) as any[];
  const wfStages = (a?.workflow?.stages || []) as any[];
  if (activeStageCode) {
    const wf = wfStages.find((w: any) => w.code === activeStageCode);
    if (wf && screenOf(wf) === activeStage && (!stageProgress.length || stageProgress.some((s: any) => s.stage === activeStageCode))) {
      return activeStageCode;
    }
  }
  const matchingSp = stageProgress.find((s: any) => {
    const wf = wfStages.find((w: any) => w.code === s.stage);
    return wf ? screenOf(wf) === activeStage : false;
  });
  if (matchingSp) return matchingSp.stage;
  const matchingWf = wfStages.find((w: any) => screenOf(w) === activeStage);
  return matchingWf?.code || activeStageCode || stageProgress[0]?.stage || '';
}

export function DetailTabs() {
  const {a, notify, tab, setTab, draft, setError, tabs, tabOrder, activeStage, activeStageCode, missingByStage} = useWorkspace();
  const stageProgress = (a?.stageProgress || []) as any[];
  const wfStages = (a?.workflow?.stages || []) as any[];
  const wfGroups = (a?.workflow?.groups || []) as any[];
  const selectedStageCode = resolveSelectedStageCode(a, activeStage, activeStageCode);
  const activeWfStage = wfStages.find((w: any) => w.code === selectedStageCode);
  const stageGroupCodes = new Set(
    [
      activeWfStage?.groupCode,
      ...wfGroups.filter((g: any) => (g.stageCodes || []).includes(selectedStageCode)).map((g: any) => g.code),
    ].filter(Boolean)
  );

  // Badge counts follow the currently selected workflow stage in the top chevron stepper.
  const selectedSp = stageProgress.find((s: any) => s.stage === selectedStageCode);
  const selectedOpen = Boolean(selectedSp?.canSubmit && !selectedSp?.submitted && !selectedSp?.completed);
  const readyToSubmit = selectedOpen
    ? (missingByStage[selectedStageCode] || []).filter(g => !HIDDEN_PRE_SUBMIT_TARGETS.has(g.target)).length
    : 0;
  const waitingForMe = ((a?.approval?.current || []) as any[])
    .filter((c: any) => {
      if (!selectedStageCode) return true;
      if (c.scope === 'GROUP') return stageGroupCodes.has(c.groupCode);
      return !c.stageCode || c.stageCode === selectedStageCode;
    })
    .flatMap((c: any) => c.steps || [])
    .filter((s: any) => s.canAct).length;
  return (
    <div className="detail-tabs">
      {tabOrder.map(id => (
        <button
          key={tabs[id]}
          className={tab === id ? 'active' : ''}
          onClick={() => {
            if (draft.isNew && !OPEN_BEFORE_SAVE.includes(id)) {
              notify('Please save the application (FAP Stage) before opening other tabs.');
              return;
            }
            setTab(id);
            setError('');
          }}
          title={draft.isNew && !OPEN_BEFORE_SAVE.includes(id) ? 'Save application first' : undefined}
          style={
            draft.isNew && !OPEN_BEFORE_SAVE.includes(id) ? {opacity: 0.6, cursor: 'not-allowed'} : undefined
          }
        >
          {tabs[id]}
          {id === 10 && waitingForMe > 0 && <span className="tab-count">{waitingForMe}</span>}
          {id === 11 && readyToSubmit > 0 && <span className="tab-count ready">{readyToSubmit}</span>}
        </button>
      ))}
    </div>
  );
}
