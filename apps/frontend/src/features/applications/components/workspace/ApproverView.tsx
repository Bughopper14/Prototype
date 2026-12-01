/**
 * The APPROVER's view (tab "Approvals" — Redesign 1):
 * Stage sub-tabs + Level-by-level vertical & parallel approver cards + "Before you decide" summary box +
 * "Document & deed approvals" filtered list with step-dots chain & slide-over drawer + collapsible Approval history.
 */
import {ApprovalItemDrawer} from '@/features/applications/components/workspace/ApprovalItemDrawer';
import {buildInspectRow, useOpenView} from '@/features/applications/components/workspace/ApprovalSummary';
import {useWorkspace} from '@/features/applications/components/workspace/WorkspaceContext';
import {ReopenedNotice} from '@/features/applications/components/workspace/ReopenedNotice';
import {asShown, documentOfScope, isDocumentScope, layersOf, rejectedPart, reopenCauses, shownStatus, stageTitle, whoOf, type Approval, type Scope, type Shown, type Step, filesOfDeed} from '@/features/applications/components/workspace/approval-shared';
import {screenOf} from '@/features/applications/lib/workspace/stage';
import {SCREEN} from '@/shared/master-data';
import {DocumentInspectModal} from '@/features/documents/components/checklist/DocumentInspectModal';
import type {ChecklistRow} from '@/features/documents/lib/checklist/types';
import {AlertCircle, Check, ChevronRight, Clock, Lock, Paperclip, X} from 'lucide-react';
import {useMemo, useRef, useState} from 'react';

function fmtShortDate(v?: string | null): string {
  if (!v) return '';
  return new Date(v).toLocaleString('en-GB', {day: '2-digit', month: 'short', hour: '2-digit', minute: '2-digit'});
}

function fmtSize(bytes?: number | null): string {
  if (!bytes || bytes <= 0) return '';
  if (bytes >= 1024 * 1024) return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
  return `${Math.max(1, Math.round(bytes / 1024))} KB`;
}

function stripHtml(html?: string | null): string {
  if (!html) return '';
  return html.replace(/<[^>]*>/g, '').replace(/&nbsp;/gi, ' ').trim();
}

function shortRole(name: string): string {
  const n = name.trim();
  if (/business\s*support/i.test(n) || /\bBS\b/.test(n)) return 'BS';
  if (/credit\s*analyst/i.test(n) || /\bCA\b/.test(n)) return 'CA';
  if (/management/i.test(n) || /\bMGMT\b/i.test(n)) return 'Mgmt';
  if (/legal/i.test(n)) return 'Legal';
  if (/pic\s*marketing/i.test(n)) return 'PIC MKT';
  if (/branch\s*manager/i.test(n)) return 'BM';
  if (/director/i.test(n)) return 'Dir';
  return n.length > 10 ? n.slice(0, 9) + '…' : n;
}

type HistoryEvent = {
  id: string;
  tone: 'blue' | 'green' | 'amber' | 'red';
  title: string;
  note?: string;
  timeText: string;
  sortTime: number;
};

type HistoryRoundGroup = {
  roundNo: number;
  statusTone: 'green' | 'amber' | 'blue';
  statusLabel: string;
  events: HistoryEvent[];
  latestTime: number;
  latestTimeText: string;
};

type HistorySubjectGroup = {
  key: string;
  kind: 'Group' | 'Stage' | 'Document' | 'Legal deed';
  title: string;
  scope: Scope;
  overallTone: 'green' | 'amber' | 'blue';
  overallLabel: string;
  rounds: HistoryRoundGroup[];
  latestTime: number;
};

export function ApproverView() {
  const {a, draft, activeStage, activeStageCode, setDecision, setComments, setError} = useWorkspace();
  const openView = useOpenView();
  const [inspectModal, setInspectModal] = useState<{row: ChecklistRow; fileId?: string | null} | null>(null);
  const [drawerScope, setDrawerScope] = useState<Shown | null>(null);
  const [filterMode, setFilterMode] = useState<'all' | 'waiting' | 'approved'>('all');
  const [historyOpen, setHistoryOpen] = useState(false);
  const historyRef = useRef<HTMLDivElement | null>(null);

  const stages: any[] = useMemo(() => a.stageProgress || [], [a.stageProgress]);
  const wfStages: any[] = useMemo(() => a.workflow?.stages || [], [a.workflow?.stages]);

  const selectedStageCode = useMemo(() => {
    if (activeStageCode) {
      const pickedWf = wfStages.find(w => w.code === activeStageCode);
      if (pickedWf && screenOf(pickedWf) === activeStage && stages.some(st => st.stage === activeStageCode)) {
        return activeStageCode;
      }
    }
    const byScreen = stages.find(st => {
      const wf = wfStages.find(w => w.code === st.stage);
      return wf && screenOf(wf) === activeStage;
    });
    return byScreen?.stage || stages[0]?.stage || '';
  }, [stages, wfStages, activeStage, activeStageCode]);

  if (draft.isNew || !a.approval) {
    return (
      <section className="r1-wrap">
        <div className="r1-card r1-card-pad" style={{color: '#64748b', fontSize: 13.5}}>
          Nothing to approve yet.
        </div>
      </section>
    );
  }

  const ap = a.approval as Approval;
  const docs: any[] = a.documentChecks || [];
  const deeds: any[] = a.legal?.deeds || [];

  const decide = (step: Step, kind: 'APPROVED' | 'REJECTED') => {
    setComments('');
    setError('');
    setDecision({stepId: step.id, step: step.name, kind});
  };

  const activeSt = stages.find(st => st.stage === selectedStageCode) || stages[0];
  const stageRound = activeSt
    ? ap.current.find(c => c.scope === 'STAGE' && c.stageCode === activeSt.stage) || null
    : null;

  // Group approvals relevant to the selected stage's group (in case user needs to act on group approval)
  const groupRound = ap.current.find(
    c =>
      c.scope === 'GROUP' &&
      (c.groupCode === activeSt?.groupCode ||
        (a.workflow?.groups || []).some((g: any) => g.code === c.groupCode && (g.stageCodes || []).includes(activeSt?.stage))),
  );

  // Use stageRound as hero; if stageRound is done and groupRound has pending action for this user, surface groupRound below
  const heroRound = stageRound;
  const heroLayers = heroRound ? layersOf(heroRound.steps) : [];
  const myHeroStep = heroRound?.steps.find(s => s.canAct) || null;
  const myGroupStep = groupRound?.steps.find(s => s.canAct) || null;

  const heroAllApproved = Boolean(heroRound && heroRound.steps.length > 0 && heroRound.steps.every(s => s.status === 'APPROVED'));
  const heroHasRejected = Boolean(heroRound && heroRound.steps.some(s => shownStatus(s) === 'REJECTED'));
  const heroReopened = !heroHasRejected && Boolean(heroRound?.steps.some(s => s.reopened));
  const heroEnded = heroHasRejected || heroReopened;
  const heroPendingSteps = heroRound ? heroRound.steps.filter(s => s.status === 'PENDING') : [];
  const heroPendingWho = [...new Set(heroPendingSteps.map(whoOf))];

  // Latest approval timestamp for subtitle
  const allHeroDecisions = heroRound ? heroRound.steps.flatMap(s => s.decisions) : [];
  const lastApprovedDec = [...allHeroDecisions].filter(d => d.decision === 'APPROVED').pop();
  const stageName = activeSt?.name || 'FAP';
  const roundNo = heroRound?.roundNo || 1;

  const stageLabelUp = /\bstage\b/i.test(stageName) ? stageName.toUpperCase() : `${stageName.toUpperCase()} STAGE`;
  const stageLabelTitle = stageTitle(stageName);
  const isLastStage = stages.length > 0 && stages[stages.length - 1]?.stage === activeSt?.stage;
  const activeWfStage = wfStages.find(w => w.code === activeSt?.stage);
  const activeScreenOfTab = activeWfStage ? screenOf(activeWfStage) : activeStage;

  const heroEyebrow = !heroRound
    ? `${stageLabelUp} APPROVAL`
    : heroEnded
      ? `${stageLabelUp} APPROVAL (NEXT: ROUND ${roundNo + 1})`
      : `${stageLabelUp} APPROVAL (ROUND ${roundNo})`;

  const heroTitle = !heroRound
    ? `${stageLabelTitle}: Not submitted yet`
    : myHeroStep
      ? `Waiting on you (${whoOf(myHeroStep)})`
      : heroAllApproved
        ? isLastStage
          ? `${stageLabelTitle} approved (Application approved)`
          : `${stageLabelTitle} approved`
        : heroEnded
          ? `${stageLabelTitle} needs changes`
          : heroPendingWho.length > 0
            ? `In approval, waiting on ${heroPendingWho.join(' & ')}`
            : `${stageLabelTitle} in approval`;

  const submittedBy = heroRound?.startedBy ? `Submitted by ${heroRound.startedBy}` : 'Submitted for approval';
  const itemsToApprove = ap.current.some(
    c => (c.scope === 'DOCUMENT' || c.scope === 'SECTION') && c.stageCode === activeSt?.stage && !c.steps.every(s => s.status === 'APPROVED'),
  );

  const heroSubtitle = !heroRound
    ? activeSt?.blockedReason || 'Approval starts automatically once this stage is submitted.'
    : heroAllApproved
      ? isLastStage
        ? `Approved${lastApprovedDec?.decidedAt ? ` on ${fmtShortDate(lastApprovedDec.decidedAt)}` : ''}, ready for contract & disbursement`
        : `All approvals complete${lastApprovedDec?.decidedAt ? ` on ${fmtShortDate(lastApprovedDec.decidedAt)}` : ''}, nothing is waiting on you`
      : heroEnded
        ? `Submit the stage again to start Round ${roundNo + 1}.${itemsToApprove ? ' Approve the items below that still need changes first.' : ''}`
        : `${submittedBy}${lastApprovedDec ? `, ${lastApprovedDec.by} approved ${fmtShortDate(lastApprovedDec.decidedAt)}` : ''}`;

  // "Before you decide" summary metrics
  const stageItemScopes = ap.current
    .filter(c => (c.scope === 'DOCUMENT' || c.scope === 'SECTION') && (!activeSt?.stage || !c.stageCode || c.stageCode === activeSt.stage))
    .map(c => asShown(c, docs));
  const docScopes = stageItemScopes.filter(c => isDocumentScope(c));
  const deedScopes = stageItemScopes.filter(c => !isDocumentScope(c));
  const approvedDocsCount = docScopes.filter(c => c.steps.length > 0 && c.steps.every(s => s.status === 'APPROVED')).length;
  const pendingDeeds = deedScopes.filter(c => !c.steps.every(s => s.status === 'APPROVED'));
  const ocrDiffCount = Number(a.fapComparison?.diffCount ?? a.ocrDiffCount ?? 0);

  // Filter for Document & Deed approvals list
  const waitingItems = stageItemScopes.filter(c => !(c.steps.length > 0 && c.steps.every(s => s.status === 'APPROVED')));
  const approvedItems = stageItemScopes.filter(c => c.steps.length > 0 && c.steps.every(s => s.status === 'APPROVED'));
  const displayedItems =
    filterMode === 'waiting' ? waitingItems : filterMode === 'approved' ? approvedItems : stageItemScopes;

  // Build grouped Approval History per approved subject + Round numbers
  const scopeSubjectKey = (sc: Scope) =>
    [
      sc.scope,
      sc.groupCode || '',
      sc.stageCode || '',
      sc.checklistId || '',
      sc.sectionCode || '',
      sc.subjectId || sc.scopeName,
    ].join('|');

  const scopeSubjectKind = (sc: Scope): HistorySubjectGroup['kind'] =>
    sc.scope === 'GROUP' ? 'Group' : sc.scope === 'STAGE' ? 'Stage' : isDocumentScope(sc) ? 'Document' : 'Legal deed';

  const scopeSubjectTitle = (sc: Scope): string => {
    const raw = sc.scopeName.replace(/^(Stage|Group|Document|Section)\s+/i, '').trim();
    if (sc.scope === 'SECTION' && sc.subjectId) {
      const deed = deeds.find(d => d.id === sc.subjectId);
      if (deed?.deedNumber && !raw.includes(deed.deedNumber)) {
        return `Deed ${deed.deedNumber} - ${raw}`;
      }
    }
    return raw;
  };

  const allScopesForHistory = [...ap.history, ...ap.current];
  const bySubject = new Map<
    string,
    {kind: HistorySubjectGroup['kind']; title: string; latestScope: Scope; byRound: Map<number, Scope[]>}
  >();

  for (const sc of allScopesForHistory) {
    const sKey = scopeSubjectKey(sc);
    const rNo = sc.roundNo || 1;
    let entry = bySubject.get(sKey);
    if (!entry) {
      entry = {
        kind: scopeSubjectKind(sc),
        title: scopeSubjectTitle(sc),
        latestScope: sc,
        byRound: new Map<number, Scope[]>(),
      };
      bySubject.set(sKey, entry);
    }
    if ((sc.roundNo || 1) >= (entry.latestScope.roundNo || 1)) {
      entry.latestScope = sc;
    }
    entry.byRound.set(rNo, [...(entry.byRound.get(rNo) || []), sc]);
  }

  const historyGroups: HistorySubjectGroup[] = [];
  for (const [sKey, entry] of bySubject.entries()) {
    const rounds: HistoryRoundGroup[] = [];
    for (const [rNo, roundScopes] of entry.byRound.entries()) {
      const steps = roundScopes.flatMap(sc => sc.steps);
      const isHeroOrGroupActive = roundScopes.some(sc => sc === heroRound || sc === groupRound);
      const events: HistoryEvent[] = [];

      for (const sc of roundScopes) {
        for (const st of sc.steps) {
          for (const dec of st.decisions) {
            const isApp = dec.decision === 'APPROVED';
            const parsed = dec.decidedAt ? new Date(dec.decidedAt).getTime() : 0;
            const sortTime = Number.isNaN(parsed) ? 0 : parsed;
            const actorLabel = dec.by ? `${whoOf(st)} (${dec.by})` : whoOf(st);
            events.push({
              id: `${sKey}-${rNo}-${st.id}-${dec.decidedAt}`,
              tone: isApp ? 'green' : 'amber',
              title: isApp ? `${actorLabel} approved` : `Returned by ${actorLabel}`,
              note: stripHtml(dec.remarks) || undefined,
              timeText: fmtShortDate(dec.decidedAt),
              sortTime,
            });
          }
        }
      }
      for (const c of reopenCauses(steps)) {
        events.push({
          id: `${sKey}-${rNo}-reopened-${c.decidedAt}`,
          tone: 'amber',
          title: `Needs changes: ${rejectedPart(c)} was rejected by ${c.by}`,
          note: stripHtml(c.remarks) || undefined,
          timeText: fmtShortDate(c.decidedAt),
          sortTime: new Date(c.decidedAt).getTime() || 0,
        });
      }

      const roundAllApproved = steps.length > 0 && steps.every(s => s.status === 'APPROVED');
      const roundHasRejected = steps.some(s => shownStatus(s) === 'REJECTED');
      const roundReopened = steps.some(s => s.reopened);
      const roundPendingSteps = steps.filter(s => s.status === 'PENDING');
      if (isHeroOrGroupActive && roundPendingSteps.length > 0 && !roundHasRejected && !roundAllApproved) {
        const layers = layersOf(steps);
        const activeLvlIdx = layers.findIndex(l => l.some(s => s.status === 'PENDING'));
        const pendingWho = [...new Set(roundPendingSteps.map(whoOf))];
        events.push({
          id: `${sKey}-${rNo}-now-waiting`,
          tone: 'blue',
          title: `Waiting on ${pendingWho.join(' & ')}${activeLvlIdx >= 0 ? ` (level ${activeLvlIdx + 1})` : ''}`,
          timeText: 'Now',
          sortTime: Number.MAX_SAFE_INTEGER,
        });
      }

      if (events.length === 0) continue;
      events.sort((x, y) => y.sortTime - x.sortTime);

      const maxRealTime = events
        .map(ev => (ev.sortTime === Number.MAX_SAFE_INTEGER ? 0 : ev.sortTime))
        .reduce((mx, cur) => Math.max(mx, cur), 0);
      const latestTime = events[0]?.sortTime ?? 0;

      rounds.push({
        roundNo: rNo,
        statusTone: roundAllApproved ? 'green' : roundHasRejected || roundReopened ? 'amber' : 'blue',
        statusLabel: roundAllApproved ? 'Approved' : roundHasRejected || roundReopened ? 'Needs changes' : steps.some(s => s.status === 'PENDING' || s.status === 'WAITING') ? 'In approval' : 'Started again',
        events,
        latestTime,
        latestTimeText:
          events[0]?.sortTime === Number.MAX_SAFE_INTEGER
            ? 'Now'
            : maxRealTime > 0
              ? fmtShortDate(new Date(maxRealTime).toISOString())
              : events[0]?.timeText || '',
      });
    }

    if (rounds.length === 0) continue;
    rounds.sort((x, y) => y.roundNo - x.roundNo);
    const latestRound = rounds[0];
    historyGroups.push({
      key: sKey,
      kind: entry.kind,
      title: entry.title,
      scope: entry.latestScope,
      overallTone: latestRound.statusTone,
      overallLabel: latestRound.statusLabel,
      rounds,
      latestTime: Math.max(...rounds.map(r => r.latestTime)),
    });
  }
  historyGroups.sort((x, y) => y.latestTime - x.latestTime);

  const stageHistory = ap.history.filter(
    h => !activeSt?.stage || !h.stageCode || h.stageCode === activeSt.stage,
  );
  const hasEarlierRounds = stageHistory.some(h => h.scope === 'STAGE') || roundNo > 1;
  const hasDeedsInStage = deedScopes.length > 0 || activeScreenOfTab === SCREEN.FAP;
  const jumpToHistory = () => {
    setHistoryOpen(true);
    setTimeout(() => historyRef.current?.scrollIntoView({behavior: 'smooth', block: 'start'}), 40);
  };

  return (
    <section className="r1-wrap" aria-label="Approvals">
      {/* HERO CARD: Level chain + Before you decide (stage controlled by top chevron stepper) */}
      <div className="r1-card">
        <div className="r1-card-pad">
          <div className="r1-appr-hero-top">
            <div>
              <div className={`r1-eyebrow${heroAllApproved ? ' green' : heroEnded ? ' amber' : heroRound ? ' blue' : ''}`}>{heroEyebrow}</div>
              <h2>{heroTitle}</h2>
              <p>{heroSubtitle}</p>
              {heroRound && heroReopened && (
                <ReopenedNotice
                  steps={heroRound.steps}
                  actionLabel={`the ${stageLabelTitle}`}
                  nextRound={roundNo + 1}
                />
              )}
              {heroRound?.locked && !myHeroStep && !heroAllApproved && (
                <div
                  style={{
                    display: 'inline-flex',
                    alignItems: 'center',
                    gap: 6,
                    marginTop: 8,
                    padding: '6px 10px',
                    borderRadius: 8,
                    background: '#fffbeb',
                    border: '1px solid #fde68a',
                    fontSize: 12,
                    color: '#92400e',
                    fontWeight: 600,
                  }}
                >
                  <Lock size={13} />
                  <span>{heroRound.lockedBy || 1} item(s) below must be approved first before this stage can be decided.</span>
                </div>
              )}
            </div>
            {hasEarlierRounds && (
              <button type="button" className="r1-link-btn" onClick={jumpToHistory}>
                Round {Math.max(1, roundNo - 1)} {stageHistory.some(h => h.scope === 'STAGE' && h.roundNo === roundNo - 1 && h.steps.some(s => shownStatus(s) === 'REJECTED')) ? 'was returned' : 'was replaced'} (see history)
              </button>
            )}
          </div>

          {heroRound && (
            <div className={`r1-appr-hero-body${myHeroStep ? '' : ' full'}`}>
              {/* Left: Vertical Level Spine + Horizontal Parallel Cards */}
              <div className="r1-levels">
                {heroEnded && (
                  <div className="r1-eyebrow" style={{marginBottom: 8, color: '#64748b'}}>
                    ROUND {roundNo} HISTORY{heroRound.startedBy ? ` (SUBMITTED BY ${heroRound.startedBy.toUpperCase()})` : ''}
                  </div>
                )}
                {heroLayers.map((layer, li) => {
                  // Steps that were approved in Round N (`s.reopened` or `s.status === 'APPROVED'`) show their historical Approved decision.
                  const stepState = (s: Step) => (s.reopened ? 'APPROVED' : shownStatus(s));
                  const allDone = layer.every(s => stepState(s) === 'APPROVED');
                  const hasRej = layer.some(s => stepState(s) === 'REJECTED');
                  const isNow = !allDone && !hasRej && layer.some(s => stepState(s) === 'PENDING');
                  const isClosed = heroEnded || layer.some(s => s.status === 'CANCELLED');
                  const lvlState = allDone ? 'done' : hasRej ? 'rejected' : isNow ? 'now' : 'next';
                  const lvlLabel = allDone ? 'Complete' : hasRej ? 'Returned' : isNow ? 'In progress' : isClosed ? 'Not decided' : 'Not started';

                  return (
                    <div key={li} className={`r1-level-row${allDone ? ' done' : ''}`}>
                      <div className="r1-level-spine">
                        <span className={`r1-v-num${allDone ? ' done' : hasRej ? ' rejected' : isNow ? ' active-blue' : ''}`}>
                          {allDone ? (
                            <Check size={13} strokeWidth={3} />
                          ) : hasRej ? (
                            <X size={13} strokeWidth={3} />
                          ) : isNow ? (
                            <span style={{width: 8, height: 8, borderRadius: '50%', background: '#2563eb'}} />
                          ) : null}
                        </span>
                        <div className="r1-level-meta">
                          <span>LEVEL {li + 1}</span>
                          <strong className={lvlState}>{lvlLabel}</strong>
                        </div>
                      </div>

                      <div className="r1-level-cards">
                        {layer.map(step => {
                          const st = stepState(step);
                          const sDone = st === 'APPROVED';
                          const sRej = st === 'REJECTED';
                          const sNow = st === 'PENDING';
                          const sYours = sNow && step.canAct;
                          const sPeer = sNow && !step.canAct;
                          const lastDec = step.decisions[step.decisions.length - 1];
                          const cardClass = sDone ? 'done' : sRej ? 'rejected' : sYours ? 'yours' : sPeer ? 'peer' : '';
                          const subClass = cardClass;

                          const subText = sDone
                            ? lastDec
                              ? `Approved by ${lastDec.by}${lastDec.decidedAt ? ` on ${fmtShortDate(lastDec.decidedAt)}` : ''}`
                              : 'Approved'
                            : sRej && lastDec
                              ? `Returned by ${lastDec.by}${lastDec.decidedAt ? ` on ${fmtShortDate(lastDec.decidedAt)}` : ''}`
                              : sYours
                                ? 'Waiting for your decision'
                                : sPeer
                                  ? myHeroStep && layer.some(x => x.canAct)
                                    ? 'Waiting (parallel with you)'
                                    : step.startedAt
                                      ? `Waiting since ${fmtShortDate(step.startedAt)}`
                                      : 'Waiting for decision'
                                  : isClosed || li === 0
                                    ? 'Not decided'
                                    : `Starts after level ${li}`;

                          return (
                            <div key={step.id} className={`r1-appr-card ${cardClass}`}>
                              <span
                                className={`r1-v-num${sDone ? ' done' : sRej ? ' rejected' : sNow ? ' active-blue' : ''}`}
                                style={{width: 20, height: 20, marginTop: 1}}
                              >
                                {sDone ? (
                                  <Check size={11} strokeWidth={3} />
                                ) : sRej ? (
                                  <X size={11} strokeWidth={3} />
                                ) : sNow ? (
                                  <span style={{width: 6, height: 6, borderRadius: '50%', background: '#2563eb'}} />
                                ) : null}
                              </span>
                              <div style={{minWidth: 0}}>
                                <div className="r1-appr-card-title">
                                  {whoOf(step)}
                                  {sYours ? ' (you)' : ''}
                                </div>
                                <div className={`r1-appr-card-sub ${subClass}`}>{subText}</div>
                              </div>
                            </div>
                          );
                        })}
                      </div>
                    </div>
                  );
                })}
              </div>

              {/* Right: BEFORE YOU DECIDE box (dynamically tailored per stage formCode/screen) */}
              {myHeroStep && (
                <div className="r1-before-box">
                  <div className="r1-eyebrow">BEFORE YOU DECIDE</div>
                  {activeScreenOfTab === SCREEN.FAP ? (
                    <>
                      <div className="r1-before-row">
                        <span className="r1-before-left">
                          <span className="r1-status-icon approved" style={{width: 18, height: 18, marginTop: 0}}>
                            <Check size={11} strokeWidth={3} />
                          </span>
                          <span>{stageName} Form</span>
                        </span>
                        <span className="r1-before-right">All sections complete</span>
                      </div>

                      <div className="r1-before-row">
                        <span className="r1-before-left">
                          {docScopes.length > 0 && approvedDocsCount === docScopes.length ? (
                            <span className="r1-status-icon approved" style={{width: 18, height: 18, marginTop: 0}}>
                              <Check size={11} strokeWidth={3} />
                            </span>
                          ) : (
                            <span className="r1-status-icon in-review" style={{width: 18, height: 18, marginTop: 0}}>
                              <AlertCircle size={12} />
                            </span>
                          )}
                          <span>Documents</span>
                        </span>
                        <span className="r1-before-right">
                          {docScopes.length > 0 ? `${approvedDocsCount} of ${docScopes.length} approved` : 'No document approvals'}
                        </span>
                      </div>

                      <div className="r1-before-row">
                        <span className="r1-before-left">
                          {ocrDiffCount === 0 ? (
                            <span className="r1-status-icon approved" style={{width: 18, height: 18, marginTop: 0}}>
                              <Check size={11} strokeWidth={3} />
                            </span>
                          ) : (
                            <span className="r1-status-icon in-review" style={{width: 18, height: 18, marginTop: 0}}>
                              <AlertCircle size={12} />
                            </span>
                          )}
                          <span>OCR comparison</span>
                        </span>
                        <span className="r1-before-right">
                          {ocrDiffCount} {ocrDiffCount === 1 ? 'difference' : 'differences'}
                        </span>
                      </div>

                      <div className="r1-before-row">
                        <span className="r1-before-left">
                          {pendingDeeds.length === 0 && (deedScopes.length > 0 || deeds.length === 0 || deeds.some(d => d.approvalStatus === 'APPROVED')) ? (
                            <span className="r1-status-icon approved" style={{width: 18, height: 18, marginTop: 0}}>
                              <Check size={11} strokeWidth={3} />
                            </span>
                          ) : (
                            <span className="r1-status-icon in-review" style={{width: 18, height: 18, marginTop: 0}}>
                              <AlertCircle size={12} />
                            </span>
                          )}
                          <span>Legal deeds</span>
                        </span>
                        <span className="r1-before-right">
                          {pendingDeeds.length > 0
                            ? `${pendingDeeds.length} still in approval`
                            : deedScopes.length > 0
                              ? 'All approved'
                              : deeds.length > 0 && !deeds.some(d => d.approvalStatus === 'APPROVED')
                                ? 'Not submitted yet'
                                : 'None required'}
                        </span>
                      </div>
                    </>
                  ) : activeScreenOfTab === SCREEN.PRE_ANALYSIS ? (
                    <>
                      <div className="r1-before-row">
                        <span className="r1-before-left">
                          <span className="r1-status-icon approved" style={{width: 18, height: 18, marginTop: 0}}>
                            <Check size={11} strokeWidth={3} />
                          </span>
                          <span>Pre-analysis Form</span>
                        </span>
                        <span className="r1-before-right">All sections complete</span>
                      </div>
                      <div className="r1-before-row">
                        <span className="r1-before-left">
                          {docScopes.length === 0 || approvedDocsCount === docScopes.length ? (
                            <span className="r1-status-icon approved" style={{width: 18, height: 18, marginTop: 0}}>
                              <Check size={11} strokeWidth={3} />
                            </span>
                          ) : (
                            <span className="r1-status-icon in-review" style={{width: 18, height: 18, marginTop: 0}}>
                              <AlertCircle size={12} />
                            </span>
                          )}
                          <span>Documents</span>
                        </span>
                        <span className="r1-before-right">
                          {docScopes.length > 0 ? `${approvedDocsCount} of ${docScopes.length} approved` : 'Uploaded'}
                        </span>
                      </div>
                    </>
                  ) : (
                    <>
                      {stages
                        .filter(st => st.stage !== activeSt?.stage)
                        .map(st => (
                          <div key={st.stage} className="r1-before-row">
                            <span className="r1-before-left">
                              {st.completed ? (
                                <span className="r1-status-icon approved" style={{width: 18, height: 18, marginTop: 0}}>
                                  <Check size={11} strokeWidth={3} />
                                </span>
                              ) : (
                                <span className="r1-status-icon in-review" style={{width: 18, height: 18, marginTop: 0}}>
                                  <AlertCircle size={12} />
                                </span>
                              )}
                              <span>{st.name}</span>
                            </span>
                            <span className="r1-before-right">{st.completed ? 'Approved' : st.submitted ? 'In approval' : 'Pending'}</span>
                          </div>
                        ))}
                      <div className="r1-before-row">
                        <span className="r1-before-left">
                          <span className="r1-status-icon approved" style={{width: 18, height: 18, marginTop: 0}}>
                            <Check size={11} strokeWidth={3} />
                          </span>
                          <span>{stageName} documents</span>
                        </span>
                        <span className="r1-before-right">
                          {docs.filter(d => d.stageCode === activeSt?.stage).reduce((acc, d) => acc + (d.files?.length || 0), 0)} file(s)
                        </span>
                      </div>
                    </>
                  )}

                  {heroRound.locked && (
                    <div
                      style={{
                        display: 'flex',
                        alignItems: 'center',
                        gap: 6,
                        padding: '8px 10px',
                        borderRadius: 8,
                        background: '#fffbeb',
                        border: '1px solid #fde68a',
                        fontSize: 11.5,
                        color: '#92400e',
                        fontWeight: 600,
                      }}
                    >
                      <Lock size={13} style={{flexShrink: 0}} />
                      <span>{heroRound.lockedBy || 1} item(s) below must be approved first.</span>
                    </div>
                  )}

                  <div className="r1-before-actions">
                    <button type="button" className="r1-btn-reject" onClick={() => decide(myHeroStep, 'REJECTED')}>
                      <X size={14} strokeWidth={2.5} /> Reject
                    </button>
                    <button type="button" className="r1-btn-approve" onClick={() => decide(myHeroStep, 'APPROVED')}>
                      <Check size={14} strokeWidth={2.5} /> Approve
                    </button>
                  </div>
                </div>
              )}
            </div>
          )}

          {/* Group Approval action strip when current user can act on the Group */}
          {groupRound && myGroupStep && (
            <div
              style={{
                marginTop: 20,
                padding: '14px 18px',
                borderRadius: 10,
                background: '#eff6ff',
                border: '1px solid #bfdbfe',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'space-between',
                gap: 16,
                flexWrap: 'wrap',
              }}
            >
              <div>
                <div className="r1-eyebrow blue">GROUP APPROVAL (ROUND {groupRound.roundNo})</div>
                <div style={{fontSize: 15, fontWeight: 700, color: '#0f172a', marginTop: 2}}>
                  {groupRound.scopeName}: Waiting on you ({whoOf(myGroupStep)})
                </div>
              </div>
              <div style={{display: 'flex', alignItems: 'center', gap: 8}}>
                <button type="button" className="r1-btn-reject" onClick={() => decide(myGroupStep, 'REJECTED')}>
                  <X size={14} strokeWidth={2.5} /> Reject
                </button>
                <button type="button" className="r1-btn-approve" onClick={() => decide(myGroupStep, 'APPROVED')}>
                  <Check size={14} strokeWidth={2.5} /> Approve
                </button>
              </div>
            </div>
          )}
        </div>
      </div>

      {/* MIDDLE CARD: Document (& deed) approvals */}
      <div className="r1-card">
        <div className="r1-list-head">
          <h3>
            {hasDeedsInStage ? 'Document & deed approvals' : 'Document approvals'}{' '}
            <span style={{color: '#64748b', fontWeight: 500}}>({stageItemScopes.length})</span>
          </h3>
          <div className="r1-seg-filter" role="tablist" aria-label="Filter items">
            <button type="button" className={filterMode === 'all' ? 'active' : ''} onClick={() => setFilterMode('all')}>
              All {stageItemScopes.length}
            </button>
            <button type="button" className={filterMode === 'waiting' ? 'active' : ''} onClick={() => setFilterMode('waiting')}>
              Waiting {waitingItems.length}
            </button>
            <button type="button" className={filterMode === 'approved' ? 'active' : ''} onClick={() => setFilterMode('approved')}>
              Approved {approvedItems.length}
            </button>
          </div>
        </div>

        {displayedItems.length === 0 ? (
          <div style={{padding: '24px', textAlign: 'center', color: '#64748b', fontSize: 13}}>
            {hasDeedsInStage ? 'No document or deed approvals in this view.' : 'No document approvals in this view.'}
          </div>
        ) : (
          <div>
            {displayedItems.map(sc => {
              const isDoc = isDocumentScope(sc);
              const isDeed = !isDoc;
              const doc = isDoc ? documentOfScope(docs, sc) : null;
              const deed = isDeed && sc.subjectId ? deeds.find(d => d.id === sc.subjectId) : null;
              const files: any[] = doc?.files || (deed ? filesOfDeed(sc, docs, deed) : []);
              const firstFile = files[0];
              const isPdf = (firstFile?.mimeType || '').includes('pdf') || String(firstFile?.fileName || '').toLowerCase().endsWith('.pdf');

              const rawTitle = sc.scopeName.replace(/^(Document|Section)\s+/i, '').trim();
              const title = isDeed && deed?.deedNumber && !rawTitle.includes(deed.deedNumber)
                ? `Deed ${deed.deedNumber} - ${rawTitle}`
                : rawTitle;

              const layers = layersOf(sc.steps);
              const allApproved = sc.steps.length > 0 && sc.steps.every(s => s.status === 'APPROVED');
              const hasReopened = sc.steps.some(s => s.reopened);
              const hasRejected = sc.steps.some(s => shownStatus(s) === 'REJECTED');
              const pendingWho = [...new Set(sc.steps.filter(s => s.status === 'PENDING').map(whoOf))];
              const myItemStep = sc.steps.find(s => s.canAct);

              const needsChanges = !sc.earlier && !allApproved && (hasRejected || hasReopened);
              const nextItemRound = (sc.roundNo || 1) + 1;
              const statusTone = sc.earlier ? 'blue' : allApproved ? 'green' : needsChanges ? 'red' : pendingWho.length > 0 ? 'amber' : 'gray';
              const statusTitle = sc.earlier ? 'Ready to submit' : allApproved ? 'Approved' : needsChanges ? 'Needs changes' : myItemStep ? 'Waiting on you' : 'In approval';
              const statusSub = sc.earlier
                ? `New file after round ${sc.earlier.roundNo}`
                : allApproved
                  ? 'All approvals complete'
                  : needsChanges
                    ? `Submit again for Round ${nextItemRound}`
                    : pendingWho.length > 0
                      ? `Waiting on ${pendingWho.join(' & ')}`
                      : 'Pending previous step';

              return (
                <div
                  key={`${sc.scope}-${sc.checklistId || sc.subjectId || sc.scopeName}`}
                  className="r1-doc-deed-row"
                  onClick={() => setDrawerScope(sc)}
                >
                  {/* Col 1: Icon + Title + File chip */}
                  <div className="r1-chk-doc-cell">
                    <span className={`r1-status-icon ${sc.earlier ? 'ready' : allApproved ? 'approved' : needsChanges ? 'rejected' : 'in-review'}`}>
                      {sc.earlier ? null : allApproved ? <Check size={12} strokeWidth={3} /> : needsChanges ? <X size={12} strokeWidth={3} /> : <Clock size={12} />}
                    </span>
                    <div style={{minWidth: 0}}>
                      <div style={{fontSize: 13.5, fontWeight: 700, color: '#0f172a'}}>{title}</div>
                      <div style={{display: 'flex', alignItems: 'center', gap: 8, marginTop: 4, flexWrap: 'wrap'}}>
                        {files.length > 0 ? (
                          <>
                            <button
                              type="button"
                              className="r1-file-chip"
                              onClick={e => {
                                e.stopPropagation();
                                const row = firstFile?.document ? buildInspectRow(firstFile.document) : buildInspectRow(doc || {documentName: title, files}, sc, title);
                                if (row) setInspectModal({row, fileId: firstFile?.id || null});
                              }}
                            >
                              <Paperclip size={11} /> {files.length} {files.length === 1 ? 'file' : 'files'} ›
                            </button>
                            <span style={{fontSize: 11.5, color: '#64748b'}}>
                              {isPdf ? 'PDF' : 'FILE'}
                              {firstFile?.fileSize ? `, ${fmtSize(firstFile.fileSize)}` : ''}
                            </span>
                          </>
                        ) : (
                          <span style={{fontSize: 11.5, color: '#94a3b8'}}>No file attached</span>
                        )}
                      </div>
                    </div>
                  </div>

                  {/* Col 2: Horizontal step-dots chain */}
                  <div style={{display: 'flex', justifyContent: 'flex-start'}}>
                    <div className="r1-chain">
                      {layers.map((layer, li) => {
                        const lDone = layer.every(s => s.status === 'APPROVED');
                        const lRej = layer.some(s => shownStatus(s) === 'REJECTED');
                        const lNow = !lDone && !lRej && layer.some(s => s.status === 'PENDING');
                        const dotCls = lDone ? 'done' : lRej ? 'rejected' : lNow ? 'now' : '';
                        const lineCls = lDone ? ' line-done' : lRej ? ' line-rejected' : '';
                        const roleLbl = layer.map(s => shortRole(whoOf(s))).join(' + ');
                        return (
                          <span key={li} className={`r1-chain-node${lineCls}`}>
                            <span className="r1-chain-top">
                              <span className={`r1-chain-dot ${dotCls}`}>
                                {lDone ? <Check size={11} strokeWidth={3} /> : lRej ? <X size={11} strokeWidth={3} /> : null}
                              </span>
                            </span>
                            <span className={`r1-chain-lbl ${dotCls}`}>{roleLbl}</span>
                          </span>
                        );
                      })}
                    </div>
                  </div>

                  {/* Col 3: Status text */}
                  <div>
                    <div className={`r1-chk-status-title ${statusTone}`}>{statusTitle}</div>
                    <div className="r1-chk-status-sub">{statusSub}</div>
                  </div>

                  {/* Col 4: Chevron */}
                  <div style={{display: 'flex', justifyContent: 'flex-end', color: '#94a3b8'}}>
                    <ChevronRight size={16} />
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>

      {/* BOTTOM CARD: Collapsible Approval history grouped by subject & round */}
      <div className="r1-card" ref={historyRef}>
        <div
          className="r1-list-head"
          style={{borderBottom: historyOpen ? '1px solid #f1f5f9' : 'none', cursor: 'pointer'}}
          onClick={() => setHistoryOpen(o => !o)}
        >
          <h3>
            Approval history
            {historyGroups.length > 0 && (
              <span style={{color: '#64748b', fontWeight: 500}}> ({historyGroups.length})</span>
            )}
          </h3>
          <button
            type="button"
            className="r1-link-btn"
            onClick={e => {
              e.stopPropagation();
              setHistoryOpen(o => !o);
            }}
          >
            {historyOpen ? 'Hide' : 'Show all'}
          </button>
        </div>

        {historyOpen && (
          <div style={{padding: '16px 24px', display: 'flex', flexDirection: 'column', gap: 14}}>
            {historyGroups.length === 0 ? (
              <div style={{fontSize: 13, color: '#64748b'}}>No approval events recorded yet.</div>
            ) : (
              historyGroups.map(grp => {
                const viewTarget = openView(grp.scope);
                return (
                  <div key={grp.key} className="r1-hist-group">
                    <div className="r1-hist-group-head">
                      <div className="r1-hist-group-title">
                        <span className="r1-hist-kind">{grp.kind}</span>
                        <span style={{fontSize: 13.5, fontWeight: 700, color: '#0f172a'}}>{grp.title}</span>
                      </div>
                      <div className="r1-hist-group-meta">
                        <span className={`r1-pill ${grp.overallTone}`}>
                          {grp.rounds.length > 1
                            ? `${grp.rounds.length} rounds, ${grp.overallLabel}`
                            : `Round ${grp.rounds[0].roundNo}, ${grp.overallLabel}`}
                        </span>
                        {viewTarget && (
                          <button
                            type="button"
                            className="r1-link-btn"
                            onClick={e => {
                              e.stopPropagation();
                              viewTarget.go();
                            }}
                          >
                            {viewTarget.label}
                          </button>
                        )}
                      </div>
                    </div>

                    <div className="r1-hist-rounds">
                      {grp.rounds.map(rnd => (
                        <div key={rnd.roundNo} className="r1-hist-round">
                          <div className="r1-hist-round-head">
                            <span className="r1-hist-round-badge">
                              Round {rnd.roundNo}
                              <span className={`r1-pill ${rnd.statusTone}`}>{rnd.statusLabel}</span>
                            </span>
                            {rnd.latestTimeText && (
                              <span style={{fontSize: 12, color: '#64748b'}}>{rnd.latestTimeText}</span>
                            )}
                          </div>
                          <div className="r1-hist-events">
                            {rnd.events.map(ev => (
                              <div
                                key={ev.id}
                                style={{
                                  display: 'flex',
                                  alignItems: 'flex-start',
                                  justifyContent: 'space-between',
                                  gap: 16,
                                }}
                              >
                                <div style={{display: 'flex', alignItems: 'flex-start', gap: 10, minWidth: 0}}>
                                  <span
                                    className={`r1-status-icon ${ev.tone === 'green' ? 'approved' : ev.tone === 'amber' ? 'in-review' : ev.tone === 'red' ? 'rejected' : 'ready'}`}
                                    style={{width: 20, height: 20, marginTop: 1}}
                                  >
                                    {ev.tone === 'green' ? (
                                      <Check size={11} strokeWidth={3} />
                                    ) : ev.tone === 'amber' ? (
                                      <AlertCircle size={12} />
                                    ) : ev.tone === 'red' ? (
                                      <X size={11} strokeWidth={3} />
                                    ) : null}
                                  </span>
                                  <div style={{minWidth: 0}}>
                                    <div style={{fontSize: 13, fontWeight: 600, color: '#0f172a'}}>{ev.title}</div>
                                    {ev.note && (
                                      <div style={{fontSize: 12, color: '#64748b', marginTop: 2}}>
                                        “{ev.note}”
                                      </div>
                                    )}
                                  </div>
                                </div>
                                <span style={{fontSize: 12, color: '#64748b', whiteSpace: 'nowrap', flexShrink: 0}}>
                                  {ev.timeText}
                                </span>
                              </div>
                            ))}
                          </div>
                        </div>
                      ))}
                    </div>
                  </div>
                );
              })
            )}
          </div>
        )}
      </div>

      {/* Slide-over Right Drawer for Document / Deed Approval */}
      {drawerScope && (
        <ApprovalItemDrawer
          scope={drawerScope}
          onClose={() => setDrawerScope(null)}
          onDecide={decide}
          onInspect={(row, fileId) => setInspectModal({row, fileId})}
        />
      )}

      {/* Unified Document Inspect Modal (shared with Document Checklist) */}
      {inspectModal && (
        <DocumentInspectModal
          row={inspectModal.row}
          application={a}
          initialFileId={inspectModal.fileId}
          onClose={() => setInspectModal(null)}
        />
      )}
    </section>
  );
}
