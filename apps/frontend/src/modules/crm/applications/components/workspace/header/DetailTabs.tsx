/** Tab bar for the current stage. */
import {useWorkspace} from '@/modules/crm/applications/components/workspace/WorkspaceContext';
import {screenOf} from '@/modules/crm/applications/lib/workspace/stage';
import {countDeedsNeedingAttention} from '@/modules/crm/fap/legal/lib/deed-approver-labels';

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
  const selectedStageCode = resolveSelectedStageCode(a, activeStage, activeStageCode);

  // Badge counts follow the currently selected workflow stage in the top chevron stepper.
  const selectedSp = stageProgress.find((s: any) => s.stage === selectedStageCode);
  const selectedOpen = Boolean(selectedSp?.canSubmit && !selectedSp?.submitted && !selectedSp?.completed);
  const readyToSubmit = selectedOpen ? (missingByStage[selectedStageCode] || []).length : 0;
  const legalAttention = countDeedsNeedingAttention(a);
  const waitingForMe = ((a?.approval?.current || []) as any[])
    .filter((c: any) => {
      if (!selectedStageCode) return true;
      // a waiting group has its card on every stage
      if (c.scope === 'GROUP') return true;
      return !c.stageCode || c.stageCode === selectedStageCode;
    })
    .flatMap((c: any) => c.steps || [])
    .filter((s: any) => s.canAct && !s.asAdmin).length;
  return (
    <div className="detail-tabs">
      {tabOrder.map(id => (
        <button type="button"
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
          {id === 5 && legalAttention > 0 && <span className="tab-count ready">{legalAttention}</span>}
          {id === 10 && waitingForMe > 0 && <span className="tab-count">{waitingForMe}</span>}
          {id === 11 && readyToSubmit > 0 && <span className="tab-count ready">{readyToSubmit}</span>}
        </button>
      ))}
    </div>
  );
}
