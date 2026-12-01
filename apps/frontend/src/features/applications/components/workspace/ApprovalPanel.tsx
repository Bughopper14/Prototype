/**
 * Submit tab: shows what is still missing for the active stage before it can be submitted for approval (with why it came back, when it was
 * rejected), the approval levels that run after submission below it, and beside it what happens to the group of the stage: its stages, the
 * group approval when the workflow has one, and what opens next.
 */
import {useMemo, useState} from 'react';
import {AlertTriangle, ArrowRight, Check, CheckCircle2, Circle, Clock, UserRound} from 'lucide-react';
import {hasAuthority} from '@/shared/lib/auth';
import {date} from '@/shared/lib/format';
import {SCREEN} from '@/shared/master-data';
import {screenOf} from '@/features/applications/lib/workspace/stage';
import {GAP_PLACE, type Gap} from './dialogs/ApprovalDialogs';
import {useWorkspace} from './WorkspaceContext';
import {rejectedPart, whoOf, type Scope, type Step} from '@/features/applications/components/workspace/approval-shared';
import './ApprovalPanel.css';

type StageProgressItem = {
  stage: string;
  name: string;
  group: string;
  groupCode?: string;
  submitted: boolean;
  completed: boolean;
  canSubmit: boolean;
  blockedReason: string | null;
};

type ApprovalPlace = {
  scope: string;
  stageCode?: string | null;
  groupCode?: string | null;
  levels?: {levelNo: number; authorityName: string; isPicMarketing?: boolean}[];
};

const TARGET_LABEL: Record<string, string> = {
  FAP_FORM: 'FAP FORM',
  PRE_ANALYSIS: 'PRE ANALYSIS FORM',
  FINANCIAL_STATEMENTS: 'FINANCIAL STATEMENTS',
  LEGAL: 'LEGAL DEEDS',
  DOCUMENTS: 'DOCUMENTS',
};

const FIELD_LIMIT = 8;

/** Targets hidden from the pre-submit checklist; the backend still enforces them and returns an error on Submit. */
const HIDDEN_PRE_SUBMIT_TARGETS = new Set(['FAP_FORM', 'LEGAL', 'PRE_ANALYSIS']);

/** "A", "A and B", "A, B and C". */
const joinNames = (names: string[]) => (names.length > 1 ? `${names.slice(0, -1).join(', ')} and ${names[names.length - 1]}` : names[0] || '');

/** The approval levels of a place, each with who is asked on it. */
function levelsOf(place?: ApprovalPlace): [number, string[]][] {
  const map = new Map<number, string[]>();
  for (const lv of place?.levels || []) {
    const list = map.get(lv.levelNo) || [];
    const who = whoOf({authorityName: lv.authorityName || ''} as Step);
    if (!list.includes(who)) list.push(who);
    map.set(lv.levelNo, list);
  }
  return [...map.entries()].sort((x, y) => x[0] - y[0]);
}

/** Who is asked on one level: one tag each, they are asked at the same time. */
function Approvers({names}: {names: string[]}) {
  return (
    <ul className="sub-approvers">
      {names.map(name => (
        <li key={name} className="sub-approver">
          <UserRound size={12} />
          {name}
        </li>
      ))}
    </ul>
  );
}

const plainText = (html?: string | null) =>
  String(html || '')
    .replace(/<[^>]*>/g, '')
    .replace(/&nbsp;/gi, ' ')
    .trim();

export function ApprovalPanel() {
  const {
    a,
    user,
    isAdminUser,
    setSubmitStageCode,
    activeStage,
    activeStageCode,
    selectWorkflowStage,
    setActiveStage,
    setTab,
    missingByStage,
    progressByStage,
    checkingMissing: checking,
  } = useWorkspace();
  const canSubmitRole = isAdminUser || hasAuthority(user, 'CRM_WORKFLOW_SUBMIT');
  const stages: StageProgressItem[] = a.stageProgress || [];
  const workflowStages: any[] = a.workflow?.stages || [];

  const selectedStageCode = useMemo(() => {
    if (activeStageCode) {
      const pickedWf = workflowStages.find(w => w.code === activeStageCode);
      if (pickedWf && screenOf(pickedWf) === activeStage && stages.some(st => st.stage === activeStageCode)) {
        return activeStageCode;
      }
    }
    const matching = stages.filter(st => {
      const wf = workflowStages.find(w => w.code === st.stage);
      return wf && screenOf(wf) === activeStage;
    });
    const pick =
      matching.find(st => st.canSubmit && !st.submitted) ||
      matching[0] ||
      stages.find(st => st.canSubmit && !st.submitted) ||
      stages[0];
    return pick?.stage || '';
  }, [stages, workflowStages, activeStage, activeStageCode]);

  const [expandedTargets, setExpandedTargets] = useState<Record<string, boolean>>({});

  const selectedStage = stages.find(st => st.stage === selectedStageCode) || stages[0];
  const selectedWfStage = workflowStages.find(w => w.code === selectedStage?.stage);
  const selectedScreen = selectedWfStage ? screenOf(selectedWfStage) : activeStage;

  const allGaps = selectedStage ? missingByStage[selectedStage.stage] || [] : [];
  // Mandatory FAP Form and Legal Deeds rules stay enforced on Submit by backend, but are hidden from the pre-submit checklist card.
  const gaps = useMemo(() => allGaps.filter(g => !HIDDEN_PRE_SUBMIT_TARGETS.has(g.target)), [allGaps]);
  const missingCount = gaps.length;

  const groupedGaps = useMemo(() => {
    const groups = new Map<string, Gap[]>();
    for (const g of gaps) {
      const key = g.target || 'OTHER';
      const arr = groups.get(key) || [];
      arr.push(g);
      groups.set(key, arr);
    }
    return [...groups.entries()];
  }, [gaps]);

  const approvalPlaces: ApprovalPlace[] = a.approvalPlaces || [];
  const stagePlace = approvalPlaces.find(p => p.scope === 'STAGE' && p.stageCode === selectedStage?.stage);
  const groupPlace = approvalPlaces.find(p => p.scope === 'GROUP' && p.groupCode && p.groupCode === selectedStage?.groupCode);

  const groupedLevels = useMemo(() => levelsOf(stagePlace), [stagePlace]);
  const workflowGroups: {code: string; name: string; order: number}[] = a.workflow?.groups || [];
  const group = workflowGroups.find(g => g.code === selectedStage?.groupCode);
  const groupStages = stages.filter(st => st.groupCode === selectedStage?.groupCode);
  const groupRound = ((a.approval?.current || []) as Scope[]).find(c => c.scope === 'GROUP' && c.groupCode === selectedStage?.groupCode);

  // A stage or group is shown as rejected while somebody rejected a step of its newest round and a stage under it still waits to be
  // submitted again. A step opened again by the rejection of its group was not rejected by anybody (`reopened`).
  const rejected = ((a.approval?.current || []) as Scope[]).flatMap(scope => {
    if (scope.scope !== 'STAGE' && scope.scope !== 'GROUP') return [];
    const step = scope.steps.find(s => s.status === 'REJECTED' && !s.reopened);
    if (!step) return [];
    const open = stages.filter(
      st => !st.submitted && !st.completed && (scope.scope === 'STAGE' ? st.stage === scope.stageCode : st.groupCode === scope.groupCode),
    );
    return open.length ? [{scope, step, decision: step.decisions.find(d => d.decision === 'REJECTED'), open}] : [];
  });

  /** What needs changes under the rejected stages: the documents and deeds that are open again. */
  const needsChanges = (openStages: StageProgressItem[]) => {
    const codes = new Set(openStages.map(st => st.stage));
    const documents: string[] = ((a.documentChecks || []) as any[])
      .filter(d => codes.has(d.stageCode) && (d.approvalStatus === 'REJECTED' || d.approval?.reopened))
      .map(d => d.documentName);
    const holdsDeeds = workflowStages.some(w => codes.has(w.code) && screenOf(w) === SCREEN.FAP);
    const deeds: string[] = holdsDeeds
      ? ((a.legal?.deeds || []) as any[]).filter(d => d.approval?.status === 'REJECTED').map(d => d.deedNumber || 'Number not filled')
      : [];
    return {documents, deeds};
  };

  const openPlace = (target: string) => {
    const place = GAP_PLACE[target];
    if (!place) return;
    if (place.stage) setActiveStage(place.stage);
    setTab(place.tab);
    window.scrollTo({top: 0, behavior: 'smooth'});
  };

  const switchToStage = (st: StageProgressItem) => {
    selectWorkflowStage(st.stage);
  };

  const stageLabel = selectedStage?.name || 'Stage';
  const isDone = !!selectedStage?.completed;
  const isSubmitted = !!selectedStage?.submitted && !isDone;
  const isBlocked = !!selectedStage && !selectedStage.canSubmit && !isSubmitted && !isDone;
  const isReady = !!selectedStage && selectedStage.canSubmit && !isSubmitted && !isDone && missingCount === 0 && !checking;

  // The percentage comes from the server (weighted over fields, deeds and documents); without it, it follows the number of items left.
  const stagePct = selectedStage ? progressByStage?.[selectedStage.stage] : undefined;
  const progressPct = isDone || isSubmitted || isReady ? 100 : (stagePct ?? Math.max(12, Math.min(88, 100 - missingCount * 5)));
  const progressTone = isDone || isReady ? 'green' : isSubmitted ? 'blue' : 'amber';

  const formSummaryLabel =
    selectedScreen === SCREEN.PRE_ANALYSIS
      ? 'Pre Analysis form'
      : selectedScreen === SCREEN.FAP
        ? 'FAP form'
        : `${stageLabel} form`;

  // the stages of the other groups; those of this group are listed in its card
  const otherStages = stages.filter(st => st.groupCode !== selectedStage?.groupCode);

  const rejectionText = (r: (typeof rejected)[number]) => {
    const reason = plainText(r.decision?.remarks);
    return `Rejected by ${r.decision?.by || 'an approver'}${reason ? `: ${reason}` : ''}`;
  };

  const stageMissing = (st: StageProgressItem) => (missingByStage[st.stage] || []).filter(g => !HIDDEN_PRE_SUBMIT_TARGETS.has(g.target)).length;
  /** The rejections that left this stage to be submitted again. */
  const rejectionsOf = (st?: StageProgressItem) => rejected.filter(r => r.open.some(o => o.stage === st?.stage));

  /** A rejected group is told once, above the stages it opened again: never under one stage, as if only that stage was rejected. */
  const groupRejections = (own: boolean) =>
    rejected
      .filter(r => r.scope.scope === 'GROUP' && (r.scope.groupCode === selectedStage?.groupCode) === own)
      .map(r => {
        const names = joinNames(r.open.map(st => st.name));
        // the full reason is in the submit card when the stage on screen is one of them
        const inSubmitCard = r.open.some(st => st.stage === selectedStage?.stage);
        const reason = plainText(r.decision?.remarks);
        return (
          <div key={r.step.id} className="ap-rejected sub-group-rejected">
            <AlertTriangle size={14} />
            <div>
              <b>
                {r.scope.scopeName} was rejected by {r.decision?.by || 'an approver'}
              </b>
              {!inSubmitCard && reason && <p>{reason}</p>}
              <small>
                {names} {r.open.length > 1 ? 'are' : 'is'} rejected.
              </small>
            </div>
          </div>
        );
      });

  const stageRow = (st: StageProgressItem) => {
    const missing = stageMissing(st);
    const rejection = rejectionsOf(st)[0];
    // only a rejection of this stage itself has its reason under the row
    const ownRejection = rejectionsOf(st).find(r => r.scope.scope === 'STAGE');
    const current = st.stage === selectedStage?.stage;
    const status = st.completed
      ? 'Approved'
      : st.submitted
        ? 'In approval'
        : rejection
          ? 'Rejected'
          : st.canSubmit
            ? missing > 0
              ? `${missing} items left`
              : 'Ready to submit'
            : st.blockedReason || 'Waiting for previous stage';
    return (
      <div key={st.stage} className="sub-other-row">
        <div className="sub-other-left">
          {st.completed ? (
            <CheckCircle2 size={15} color="#16a34a" style={{marginTop: 2, flexShrink: 0}} />
          ) : st.submitted ? (
            <Clock size={15} color="#2563eb" style={{marginTop: 2, flexShrink: 0}} />
          ) : (
            <Circle size={15} color={rejection ? '#dc2626' : st.canSubmit ? '#0f2942' : '#cbd5e1'} style={{marginTop: 2, flexShrink: 0}} />
          )}
          <div>
            <div className="sub-other-name">{st.name}</div>
            <div className={`sub-other-sub${rejection && !st.submitted && !st.completed ? ' bad' : st.canSubmit && !st.submitted && !st.completed && missing > 0 ? ' warn' : ''}`}>
              {status}
            </div>
            {/* why another stage came back; the reason of the stage on screen is in its submit card */}
            {!current && ownRejection && <div className="sub-other-reason">{rejectionText(ownRejection)}</div>}
          </div>
        </div>
        {current ? (
          <span className="sub-here">This stage</span>
        ) : (
          <button type="button" className="sub-link-btn" onClick={() => switchToStage(st)}>
            Open <ArrowRight size={12} />
          </button>
        )}
      </div>
    );
  };

  const groupCard = () => {
    if (!group || !groupStages.length) return null;
    const names = joinNames(groupStages.map(st => st.name));
    const many = groupStages.length > 1;
    const sideBySide = new Set(workflowStages.filter(w => w.groupCode === group.code).map(w => w.order)).size === 1;
    const stagesDone = groupStages.every(st => st.completed);
    const approved = !!groupRound?.steps.length && groupRound.steps.every(s => s.status === 'APPROVED');
    const laterOrder = Math.min(...workflowGroups.filter(g => g.order > group.order).map(g => g.order));
    const next = joinNames(stages.filter(st => workflowGroups.some(g => g.order === laterOrder && g.code === st.groupCode)).map(st => st.name));
    // what happens to the group; who approves it is on the Approvals tab
    const nextText = (after: string) => (next ? ` ${next} can be submitted after ${after}.` : ' This is the last group.');
    const note = !stagesDone
      ? `Once ${names} ${many ? 'are' : 'is'} approved, ` +
        (groupPlace
          ? `Group ${group.name} goes to approval by itself. There is no group submit button.${nextText('the group is approved')}`
          : `Group ${group.name} is complete without another approval.${nextText('that')}`)
      : !groupPlace || approved
        ? `Group ${group.name} is ${approved ? 'approved' : 'complete, it needs no approval of its own'}.${next ? ` ${next} can be submitted.` : ' This is the last group.'}`
        : `Group ${group.name} is in approval.${nextText('the group is approved')}`;
    return (
      <div className="sub-side-card">
        <h3 className="sub-side-title">Group {group.name}</h3>
        {many && <p className="sub-group-hint">{sideBySide ? 'These stages run side by side, in any order.' : 'These stages run one after another.'}</p>}
        {groupRejections(true)}
        <div className="sub-other-list">{groupStages.map(stageRow)}</div>
        <p className="sub-side-note">{note}</p>
      </div>
    );
  };

  return (
    <section className="panel" style={{background: 'transparent', border: 'none', padding: 0, boxShadow: 'none'}}>
      <div className="sub-layout">
        <div className="sub-main">
        {/* Main card: what is left, and why the stage came back */}
        <div className="sub-card">
          <div className="sub-card-head">
            <div className="sub-card-title-row">
              <div>
                <h2 className="sub-card-title">Submit {stageLabel}</h2>
                <p className="sub-card-subtitle">
                  {isDone
                    ? `${stageLabel} has been approved.`
                    : isSubmitted
                      ? `${stageLabel} is in approval and locked.`
                      : isBlocked
                        ? selectedStage?.blockedReason || `Complete the prerequisite stage before submitting ${stageLabel}.`
                        : missingCount > 0
                          ? `Finish these items, then send ${stageLabel} for approval. The stage is locked while it is in approval.`
                          : `Everything needed is complete. Send ${stageLabel} for approval.`}
                </p>
              </div>
              {isDone ? (
                <span className="sub-pill green">Approved</span>
              ) : isSubmitted ? (
                <span className="sub-pill blue">In approval</span>
              ) : isBlocked ? (
                <span className="sub-pill muted">Locked</span>
              ) : missingCount > 0 ? (
                <span className="sub-pill amber">
                  {progressPct}%, {missingCount} {missingCount === 1 ? 'item' : 'items'} left
                </span>
              ) : (
                <span className="sub-pill green">Ready</span>
              )}
            </div>
            <div className="sub-progress-track">
              <div className={`sub-progress-fill ${progressTone}`} style={{width: `${progressPct}%`}} />
            </div>
            {rejectionsOf(selectedStage).map(r => {
              const items = needsChanges(selectedStage ? [selectedStage] : []);
              const changes = [...items.documents.map(name => `Document ${name}`), ...items.deeds.map(name => `Legal deed ${name}`)];
              const reason = plainText(r.decision?.remarks);
              return (
                <div key={r.step.id} className="ap-rejected">
                  <AlertTriangle size={14} />
                  <div>
                    <b>
                      {rejectedPart({scope: r.scope.scope, name: r.scope.scopeName || r.step.name})} rejected by {r.decision?.by || 'an approver'}
                      {r.decision?.decidedAt ? ` on ${date(r.decision.decidedAt)}` : ''}
                      {r.decision?.via === 'LARK' ? ' (from Lark)' : ''}
                    </b>
                    {reason && <p>{reason}</p>}
                    {changes.length > 0 && <small>Rejected: {changes.join(', ')}</small>}
                  </div>
                </div>
              );
            })}
          </div>

          <div className="sub-card-body">
            {isBlocked ? (
              <div className="sub-item-row">
                <span className="sub-item-left">
                  <Clock size={16} color="#64748b" />
                  <span className="sub-item-title">{selectedStage?.blockedReason || 'Waiting for prerequisite stage'}</span>
                </span>
              </div>
            ) : missingCount > 0 ? (
              groupedGaps.map(([target, items]) => {
                const place = GAP_PLACE[target];
                const isDoc = target === 'DOCUMENTS';
                const expanded = !!expandedTargets[target];
                const visibleItems = isDoc || expanded ? items : items.slice(0, FIELD_LIMIT);
                const hiddenCount = items.length - visibleItems.length;

                return (
                  <div key={target} className="sub-group">
                    <div className="sub-group-head">
                      <span className="sub-group-label">
                        {TARGET_LABEL[target] || target.replace(/_/g, ' ')} ({items.length})
                      </span>
                      {place && (
                        <button type="button" className="sub-link-btn" onClick={() => openPlace(target)}>
                          Open {place.name} <ArrowRight size={13} />
                        </button>
                      )}
                    </div>

                    {isDoc ? (
                      <div className="sub-ready-list">
                        {items.map((g, idx) => (
                          <div key={`${target}-${idx}`} className="sub-item-row">
                            <span className="sub-item-left">
                              <Circle size={15} color="#cbd5e1" />
                              <span className="sub-item-title">{g.label}</span>
                            </span>
                            <span className="sub-item-detail">{g.detail || 'Not uploaded'}</span>
                          </div>
                        ))}
                      </div>
                    ) : (
                      <div className="sub-fields-box">
                        <div className="sub-fields-grid">
                          {visibleItems.map((g, idx) => (
                            <div key={`${target}-${idx}`} className="sub-item-row">
                              <span className="sub-item-left">
                                <Circle size={15} color="#cbd5e1" />
                                <span className="sub-item-title" title={g.detail || g.label}>
                                  {g.label}
                                </span>
                              </span>
                            </div>
                          ))}
                        </div>
                        {items.length > FIELD_LIMIT && (
                          <div className="sub-fields-more">
                            <span>
                              {expanded ? `Showing all ${items.length} fields` : `+ ${hiddenCount} more fields`}
                            </span>
                            <button
                              type="button"
                              className="sub-link-btn"
                              onClick={() => setExpandedTargets(prev => ({...prev, [target]: !expanded}))}
                            >
                              {expanded ? 'Show less' : 'Show all'}
                            </button>
                          </div>
                        )}
                      </div>
                    )}
                  </div>
                );
              })
            ) : (
              <div className="sub-ready-list">
                <div className="sub-ready-row">
                  <span className="sub-check-circle">
                    <Check size={12} strokeWidth={3} />
                  </span>
                  <span>{formSummaryLabel}</span>
                </div>
                {(selectedScreen === SCREEN.PRE_ANALYSIS || selectedScreen === SCREEN.FAP) && (
                  <div className="sub-ready-row">
                    <span className="sub-check-circle">
                      <Check size={12} strokeWidth={3} />
                    </span>
                    <span>Financial statements</span>
                  </div>
                )}
                <div className="sub-ready-row">
                  <span className="sub-check-circle">
                    <Check size={12} strokeWidth={3} />
                  </span>
                  <span>Documents</span>
                </div>
              </div>
            )}
          </div>

          <div className="sub-card-footer">
            {isDone ? (
              <span className="sub-footer-hint">Stage approved</span>
            ) : isSubmitted ? (
              <span className="sub-footer-hint">In approval</span>
            ) : isBlocked ? (
              <span className="sub-footer-hint">{selectedStage?.blockedReason || 'Not ready to submit yet'}</span>
            ) : (
              <>
                {missingCount > 0 && (
                  <span className="sub-footer-hint">Complete {missingCount} items to submit</span>
                )}
                <button
                  type="button"
                  className="sub-submit-btn"
                  disabled={!canSubmitRole || checking || missingCount > 0 || !selectedStage}
                  onClick={() => selectedStage && setSubmitStageCode(selectedStage.stage)}
                >
                  Submit {stageLabel}
                </button>
              </>
            )}
          </div>
        </div>

        {/* The approval of this stage, after its submit */}
        <div className="sub-side-card">
          <h3 className="sub-side-title">{isSubmitted || isDone ? `Approval of ${stageLabel}` : `Approval after you submit ${stageLabel}`}</h3>
          {groupedLevels.length > 0 ? (
            <ol className="sub-levels">
              {groupedLevels.map(([levelNo, roles]) => (
                <li key={levelNo} className="sub-level">
                  <span className="sub-step-badge">{levelNo}</span>
                  <div className="sub-step-body">
                    <span className="sub-level-name">Level {levelNo}</span>
                    {roles.length > 1 && <span className="sub-step-meta">All {roles.length} must approve</span>}
                  </div>
                  <Approvers names={roles.length ? roles : ['Approver']} />
                </li>
              ))}
            </ol>
          ) : (
            <p className="sub-card-subtitle" style={{margin: 0}}>
              This stage has no approval of its own: it counts as approved as soon as it is submitted.
            </p>
          )}
          {groupedLevels.length > 0 && <p className="sub-side-note">If something is rejected, the stage opens again for revision.</p>}
        </div>
        </div>

        <aside className="sub-sidebar">
          {groupCard()}

          {otherStages.length > 0 && (
            <div className="sub-side-card">
              <h3 className="sub-side-title">Other stages</h3>
              {groupRejections(false)}
              <div className="sub-other-list">{otherStages.map(stageRow)}</div>
            </div>
          )}
        </aside>
      </div>
    </section>
  );
}
