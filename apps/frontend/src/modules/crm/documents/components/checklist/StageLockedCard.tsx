/** Shared locked-stage blocker card and helpers, reused across Document Checklist and every other workspace tab. */
import {screenOf} from '@/modules/crm/applications/lib/workspace/stage';
import {buildChecklistRows} from '@/modules/crm/documents/lib/checklist/build-rows';
import {collectStakeholders} from '@/modules/crm/documents/lib/checklist/collect-stakeholders';
import {documentDefinitions} from '@/modules/crm/documents/lib/checklist/definitions';
import type {ChecklistRow} from '@/modules/crm/documents/lib/checklist/types';
import {useMasterData} from '@/shared/master-data';
import {ChevronRight, Clock, Lock} from 'lucide-react';
import {useMemo} from 'react';

export interface StageTabSummary {
  code: string;
  name: string;
  groupCode: string;
  groupName: string;
  total: number;
  uploaded: number;
  status: string;
  isLocked: boolean;
  blockedReason: string | null;
  prereqCodes: string[];
}

export function resolveActiveWorkflowStageCode({
  appStages,
  activeScreen,
  propStageCode,
  fallbackStages = [],
}: {
  appStages: any[];
  activeScreen?: string;
  propStageCode?: string;
  fallbackStages?: {code: string; name: string}[];
}): string {
  if (propStageCode) {
    const picked = appStages.find((s: any) => s.code === propStageCode);
    if (picked && (!activeScreen || screenOf(picked) === activeScreen)) return picked.code;
  }
  if (activeScreen) {
    const byScreen = appStages.find((s: any) => screenOf(s) === activeScreen);
    if (byScreen) return byScreen.code;
  }
  const stageSource = appStages.length > 0 ? appStages : fallbackStages;
  if (propStageCode && stageSource.some((s: any) => s.code === propStageCode)) return propStageCode;
  const inProg = appStages.find((s: any) => s.status === 'IN_PROGRESS' || s.status === 'NEEDS_CHANGES');
  if (inProg) return inProg.code;
  return stageSource[0]?.code || '';
}

export function buildStageTabSummaries({
  application,
  checklistRows,
  fallbackStages = [],
}: {
  application: any;
  checklistRows: ChecklistRow[];
  fallbackStages?: {code: string; name: string}[];
}): StageTabSummary[] {
  const appStages: any[] = application?.workflow?.stages || application?.stages || [];
  const stageProgressList: any[] = application?.stageProgress || [];
  const workflowGroups: any[] = application?.workflow?.groups || [];

  const groupMap = new Map<string, {name: string; order: number}>();
  workflowGroups.forEach((g: any, idx: number) => {
    groupMap.set(g.code, {name: g.name || g.code, order: g.order ?? idx + 1});
  });

  const baseStages =
    appStages.length > 0
      ? appStages.map((s: any, idx: number) => {
          const sp = stageProgressList.find((p: any) => p.stage === s.code);
          const gInfo = s.groupCode ? groupMap.get(s.groupCode) : undefined;
          return {
            code: s.code,
            name: s.name || s.code,
            status: s.status || 'NOT_STARTED',
            groupCode: s.groupCode || '',
            groupName: gInfo?.name || sp?.group || '',
            groupOrder: gInfo?.order ?? idx + 1,
            order: s.order ?? idx + 1,
          };
        })
      : fallbackStages.map((s, idx) => ({
          code: s.code,
          name: s.name,
          status: 'NOT_STARTED',
          groupCode: '',
          groupName: '',
          groupOrder: idx + 1,
          order: idx + 1,
        }));

  return baseStages.map(st => {
    const rows = checklistRows.filter(r => r.stage === st.code);
    const uploadedCount = rows.filter(r => r.isAvailable && r.files.length > 0).length;
    const sp = stageProgressList.find((p: any) => p.stage === st.code);
    const isLocked = !!sp && !sp.completed && !sp.submitted && !sp.canSubmit;
    const prereqs = isLocked
      ? baseStages.filter(other => {
          if (other.code === st.code) return false;
          const otherSp = stageProgressList.find((p: any) => p.stage === other.code);
          if (otherSp?.completed) return false;
          if (other.groupCode && st.groupCode && other.groupCode === st.groupCode) {
            return other.order < st.order;
          }
          return other.groupOrder < st.groupOrder;
        })
      : [];
    return {
      code: st.code,
      name: st.name,
      groupCode: st.groupCode,
      groupName: st.groupName,
      total: rows.length,
      uploaded: uploadedCount,
      status: st.status,
      isLocked,
      blockedReason: sp?.blockedReason || null,
      prereqCodes: prereqs.map(p => p.code),
    };
  });
}

export function useLockedStageState({
  application,
  draft,
  activeScreen,
  activeStageCode,
}: {
  application: any;
  draft: any;
  activeScreen?: string;
  activeStageCode?: string;
}) {
  const master = useMasterData();
  const appStages: any[] = application?.workflow?.stages || application?.stages || [];
  const stageProgressList: any[] = application?.stageProgress || [];

  const resolvedStageCode = useMemo(
    () => resolveActiveWorkflowStageCode({appStages, activeScreen, propStageCode: activeStageCode}),
    [appStages, activeScreen, activeStageCode],
  );

  const isLocked = useMemo(() => {
    if (draft?.isNew || !application?.id || !resolvedStageCode) return false;
    const sp = stageProgressList.find((p: any) => p.stage === resolvedStageCode);
    return !!sp && !sp.completed && !sp.submitted && !sp.canSubmit;
  }, [draft?.isNew, application?.id, resolvedStageCode, stageProgressList]);

  // Only compute checklist row counts and prerequisite document details when a locked stage actually renders.
  return useMemo(() => {
    if (!isLocked) {
      return {isLocked: false as const};
    }
    const definitions = documentDefinitions(master);
    const stakeholders = collectStakeholders(application, draft);
    const checklistRows = buildChecklistRows(definitions, application, draft, stakeholders);
    const stageTabs = buildStageTabSummaries({application, checklistRows});
    const activeStageTab = stageTabs.find(t => t.code === resolvedStageCode) || stageTabs[0] || null;
    const stageRows = checklistRows.filter(r => !resolvedStageCode || r.stage === resolvedStageCode);
    return {
      isLocked: Boolean(activeStageTab?.isLocked),
      activeStageTab,
      stageTabs,
      stageProgressList,
      stageRows,
    };
  }, [isLocked, master, application, draft, resolvedStageCode, stageProgressList]);
}

export function StageLockedState({
  activeStageTab,
  stageTabs,
  stageProgressList,
  stageRows,
  onOpenStage,
}: {
  activeStageTab: StageTabSummary;
  stageTabs: StageTabSummary[];
  stageProgressList: any[];
  stageRows: ChecklistRow[];
  onOpenStage?: (stageCode: string) => void;
}) {
  const prereqTabs = stageTabs.filter(t => activeStageTab.prereqCodes.includes(t.code));
  const prereqByGroup = new Map<string, {groupName: string; stageNames: string[]}>();
  for (const pr of prereqTabs) {
    const key = String(pr.groupCode || '__ungrouped__');
    const entry: {groupName: string; stageNames: string[]} = prereqByGroup.get(key) ?? {
      groupName: String(pr.groupName || ''),
      stageNames: [],
    };
    entry.stageNames.push(String(pr.name || pr.code));
    prereqByGroup.set(key, entry);
  }
  const groupEntries = Array.from(prereqByGroup.values());
  const prereqNames =
    groupEntries.length > 0
      ? groupEntries
          .map(g => (g.groupName ? `${g.groupName} (${g.stageNames.join(' & ')})` : g.stageNames.join(' & ')))
          .join(' & ')
      : 'previous stage';
  const docNames = stageRows.map(r => r.name).join(', ');

  return (
    <div className="doc-locked-state">
      <div className="doc-locked-icon">
        <Lock size={20} />
      </div>
      <h3 className="doc-locked-title">
        {activeStageTab.name} opens after {prereqNames} {groupEntries.length > 1 ? 'are' : 'is'} approved
      </h3>
      <p className="doc-locked-subtitle">
        {activeStageTab.blockedReason
          ? `${activeStageTab.blockedReason} Documents for this stage can be uploaded as soon as the prerequisite stage${prereqTabs.length > 1 ? 's are' : ' is'} approved.`
          : `Documents for this stage can be uploaded as soon as the prerequisite stage${prereqTabs.length > 1 ? 's are' : ' is'} approved.`}
      </p>

      {prereqTabs.length > 0 && (
        <div className="doc-locked-prereqs">
          {prereqTabs.map(pr => {
            const prSp = stageProgressList.find((p: any) => p.stage === pr.code);
            const prState = prSp?.submitted ? 'In approval' : pr.uploaded > 0 ? 'In progress' : 'Not submitted';
            const prTone = prSp?.submitted ? 'review' : pr.uploaded > 0 ? 'progress' : 'pending';
            return (
              <div key={pr.code} className="doc-locked-prereq-card">
                <div className="doc-locked-prereq-left">
                  <Clock size={16} className={`doc-locked-prereq-icon ${prTone}`} />
                  <div>
                    <div className="doc-locked-prereq-title">
                      <span>{pr.name}</span>
                      <span className={`doc-locked-prereq-badge ${prTone}`}>{prState}</span>
                    </div>
                    <div className="doc-locked-prereq-sub">
                      {pr.uploaded} of {pr.total} document{pr.total !== 1 ? 's' : ''} uploaded
                    </div>
                  </div>
                </div>
                <button
                  type="button"
                  className="doc-locked-open-btn"
                  onClick={() => onOpenStage?.(pr.code)}
                >
                  Open {pr.name} <ChevronRight size={14} />
                </button>
              </div>
            );
          })}
        </div>
      )}

      {stageRows.length > 0 && (
        <p className="doc-locked-footnote">
          {activeStageTab.name} needs {stageRows.length} document{stageRows.length !== 1 ? 's' : ''}: {docNames}
        </p>
      )}
    </div>
  );
}

export function StageLockedPanel({
  activeStageTab,
  stageTabs,
  stageProgressList,
  stageRows,
  onOpenStage,
}: {
  activeStageTab: StageTabSummary;
  stageTabs: StageTabSummary[];
  stageProgressList: any[];
  stageRows: ChecklistRow[];
  onOpenStage?: (stageCode: string) => void;
}) {
  return (
    <div className="doc-checklist-container">
      <section className="panel doc-checklist-panel doc-stage-panel">
        <StageLockedState
          activeStageTab={activeStageTab}
          stageTabs={stageTabs}
          stageProgressList={stageProgressList}
          stageRows={stageRows}
          onOpenStage={onOpenStage}
        />
      </section>
    </div>
  );
}
