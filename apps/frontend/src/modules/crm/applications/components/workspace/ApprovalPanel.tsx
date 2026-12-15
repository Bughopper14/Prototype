/**
 * Submit tab: shows what is still missing for the active stage before it can be submitted for approval (with why it came back, when it was
 * rejected), the approval levels that run after submission below it, and beside it what happens to the group of the stage: its stages, the
 * group approval when the workflow has one, and what opens next.
 */
import {FORM_SECTION, SHARE_FIELD, comparisonProfileOfDocument, comparisonProfileOfSection} from '@liugong/shared';
import {useMemo} from 'react';
import {AlertCircle, AlertTriangle, ArrowRight, Check, CheckCircle2, Circle, Clock, Lock, UserRound, X} from 'lucide-react';
import {hasAuthority} from '@/shared/lib/auth';
import {date, formatDateTime} from '@/shared/lib/format';
import {SCREEN, useMinRows, useTotalLimits} from '@/shared/master-data';
import {screenOf} from '@/modules/crm/applications/lib/workspace/stage';
import {GAP_PLACE, stripStageSuffix, type Gap} from './dialogs/ApprovalDialogs';
import {useWorkspace} from './WorkspaceContext';
import {
  isMyTurn,
  layersOf as stepLayersOf,
  openedAgain,
  rejectedPart,
  shownStatus,
  whoOf,
  type Scope,
  type Step,
} from '@/modules/crm/applications/components/workspace/approval-shared';
import './ApprovalPanel.css';
import {formatShortDateTime} from '@/shared/lib/format';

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
  sectionCode?: string | null;
  groupCode?: string | null;
  levels?: {levelNo: number; authorityName: string; isPicMarketing?: boolean}[];
};

type ChecklistRowItem = {
  id: string;
  name: string;
  subLabel?: string;
  isComplete: boolean;
  statusLabel: string;
};

function ChecklistItemRow({item}: {item: ChecklistRowItem}) {
  return (
    <div className="sub-ready-row">
      <span className="sub-ready-left">
        {item.isComplete ? (
          <span className="sub-check-circle">
            <Check size={12} strokeWidth={3} />
          </span>
        ) : (
          <span className="sub-pending-circle warn">
            <AlertCircle size={12} strokeWidth={2.5} />
          </span>
        )}
        <span style={{display: 'flex', flexDirection: 'column', gap: 2}}>
          <span>{item.name}</span>
          {item.subLabel && (
            <small style={{fontSize: '0.78rem', color: '#b45309', fontWeight: 500}}>{item.subLabel}</small>
          )}
        </span>
      </span>
      {!item.isComplete && item.statusLabel && <span className="sub-ready-status warn">{item.statusLabel}</span>}
    </div>
  );
}

/** The status word of a deed gap that is about its approval (the labels the server writes), else nothing. */
function approvalWord(gap: Gap): string {
  if (gap.label.endsWith(' was rejected')) return 'Rejected';
  if (gap.label.endsWith(' is still in approval')) return 'In approval';
  if (gap.label.endsWith(' has not been submitted for approval')) return 'Not submitted';
  return '';
}

function escapeRegex(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

function matchesDeedGap(gap: Gap, deed: any, deedTitle: string): boolean {
  const label = String(gap.label || '').toLowerCase();
  const text = `${label} ${String(gap.detail || '').toLowerCase()}`;
  const num = String(deed.deedNumber || '').trim().toLowerCase();
  if (num) {
    return new RegExp(`(?:^|\\b)${escapeRegex(deedTitle.toLowerCase())}(?:\\b|$)|\\bdeed\\s+${escapeRegex(num)}(?:\\b|$)`, 'i').test(
      text,
    );
  }
  const kind = deed.type === 'establishment' ? 'establishment deed' : 'amendment deed';
  return label.startsWith(`${kind} `);
}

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

const stageStepState = (s: Step) => (s.reopened ? 'APPROVED' : shownStatus(s));

function stepMetaText(step: Step, layer: Step[], layerIdx: number, roundLocked: boolean, isClosed: boolean): string {
  const st = stageStepState(step);
  const lastDec = step.decisions[step.decisions.length - 1];
  if (st === 'APPROVED') {
    return lastDec
      ? `Approved by ${lastDec.by}${lastDec.decidedAt ? ` on ${formatShortDateTime(lastDec.decidedAt)}` : ''}`
      : 'Approved';
  }
  if (st === 'REJECTED') {
    return lastDec
      ? `Rejected by ${lastDec.by}${lastDec.decidedAt ? ` on ${formatShortDateTime(lastDec.decidedAt)}` : ''}`
      : 'Rejected';
  }
  if (st === 'PENDING') {
    if (roundLocked) return 'Waiting for documents or deeds';
    if (isMyTurn(step)) return 'Waiting for your decision';
    if (layer.some(isMyTurn)) return 'Waiting (parallel with you)';
    return step.startedAt ? `Waiting since ${formatShortDateTime(step.startedAt)}` : 'Waiting for decision';
  }
  return isClosed || layerIdx === 0 ? 'Not decided' : `Starts after level ${layerIdx}`;
}

/** Live stage approval levels: synced with the Approval tab's active round indicators and approver decisions. */
function LiveStageLevels({layers, roundLocked, ended}: {layers: Step[][]; roundLocked: boolean; ended: boolean}) {
  return (
    <ol className="sub-levels">
      {layers.map((layer, li) => {
        const allDone = layer.every(s => stageStepState(s) === 'APPROVED');
        const hasRej = layer.some(s => stageStepState(s) === 'REJECTED');
        const isNow = !allDone && !hasRej && layer.some(s => stageStepState(s) === 'PENDING');
        const isClosed = ended || layer.some(s => s.status === 'CANCELLED');
        const lvlTone = allDone ? 'done' : hasRej ? 'rejected' : isNow ? (roundLocked ? 'locked' : 'now') : 'next';
        const lvlLabel = allDone
          ? 'Approved'
          : hasRej
            ? 'Rejected'
            : isNow
              ? roundLocked
                ? 'Locked'
                : 'In approval'
              : isClosed
                ? 'Not decided'
                : 'Not started';

        return (
          <li key={li} className={`sub-level${allDone ? ' is-done' : ''}`}>
            <span className={`sub-step-badge is-${lvlTone}`}>
              {allDone ? (
                <Check size={12} strokeWidth={3} />
              ) : hasRej ? (
                <X size={12} strokeWidth={3} />
              ) : isNow ? (
                roundLocked ? <Lock size={11} /> : <span className="sub-step-dot" />
              ) : (
                li + 1
              )}
            </span>
            <div className="sub-step-body">
              <span className="sub-level-name">Level {li + 1}</span>
              <span className={`sub-step-state is-${lvlTone}`}>{lvlLabel}</span>
            </div>
            <ul className="sub-approvers sub-approvers-live">
              {layer.map(step => {
                const st = stageStepState(step);
                const tone = st === 'APPROVED' ? 'done' : st === 'REJECTED' ? 'rejected' : st === 'PENDING' ? (roundLocked ? 'locked' : 'now') : 'next';
                const meta = stepMetaText(step, layer, li, roundLocked, isClosed);
                return (
                  <li key={step.id} className={`sub-approver-live is-${tone}`}>
                    <span className={`sub-approver-icon is-${tone}`}>
                      {tone === 'done' ? (
                        <Check size={10} strokeWidth={3} />
                      ) : tone === 'rejected' ? (
                        <X size={10} strokeWidth={3} />
                      ) : tone === 'now' ? (
                        <span className="sub-approver-dot" />
                      ) : tone === 'locked' ? (
                        <Lock size={10} />
                      ) : (
                        <UserRound size={11} />
                      )}
                    </span>
                    <div className="sub-approver-copy">
                      <span className="sub-approver-name">{whoOf(step)}</span>
                      <span className={`sub-approver-meta is-${tone}`}>{meta}</span>
                    </div>
                  </li>
                );
              })}
            </ul>
          </li>
        );
      })}
    </ol>
  );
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
  // what the shares of one deed must add up to: the rule on Share percentage
  const {exact: shareTotal} = useTotalLimits(SHARE_FIELD);
  const minStakeholders = useMinRows(FORM_SECTION.FAP_STAKEHOLDERS);
  const {
    a,
    user,
    setSubmitStageCode,
    activeStage,
    activeStageCode,
    selectWorkflowStage,
    setActiveStage,
    setTab,
    missingByStage,
    progressByStage,
    checkingMissing: checking,
    checkErrorByStage,
    retryStageChecks,
  } = useWorkspace();
  const canSubmitRole = hasAuthority(user, 'CRM_WORKFLOW_SUBMIT');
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

  const selectedStage = stages.find(st => st.stage === selectedStageCode) || stages[0];
  const hasCheckedStage = Boolean(selectedStage && Object.prototype.hasOwnProperty.call(missingByStage, selectedStage.stage));
  const stageCheckError = selectedStage ? checkErrorByStage?.[selectedStage.stage] : '';
  const gaps = selectedStage ? missingByStage[selectedStage.stage] || [] : [];
  const missingCount = gaps.length;
  const approvalPlaces: ApprovalPlace[] = a.approvalPlaces || [];
  const stagePlace = approvalPlaces.find(p => p.scope === 'STAGE' && p.stageCode === selectedStage?.stage);
  const groupPlace = approvalPlaces.find(p => p.scope === 'GROUP' && p.groupCode && p.groupCode === selectedStage?.groupCode);
  const deedSectionPlace = approvalPlaces.find(
    p => p.scope === 'SECTION' && p.sectionCode === FORM_SECTION.FAP_DEEDS,
  );
  const deedStageCode = deedSectionPlace?.stageCode || stages[0]?.stage;

  const stageLabel = selectedStage?.name || 'Stage';

  const stageDocRows = useMemo<ChecklistRowItem[]>(() => {
    const stageCode = selectedStage?.stage;
    if (!stageCode) return [];
    const docApprovalPlaces = new Set(
      approvalPlaces
        .filter(p => p.scope === 'DOCUMENT' && p.stageCode === stageCode)
        .map((p: any) => p.documentCode),
    );
    // the signed documents (FAP, Pre-analysis) whose Document Comparison section has an approval in this workflow
    const comparisonDocs = new Set(
      approvalPlaces.filter(p => p.scope === 'SECTION' && comparisonProfileOfSection(p.sectionCode)).map(p => comparisonProfileOfSection(p.sectionCode)!.document),
    );
    const matchedDocGaps = new Set<Gap>();
    const rows: ChecklistRowItem[] = ((a.documentChecks || []) as any[])
      .filter((d: any) => d.stageCode === stageCode && d.isMandatory)
      .map((d: any) => {
        const hasFile = Array.isArray(d.files) && d.files.length > 0;
        const approvalState = d.approval?.state || d.approvalStatus || 'NOT_STARTED';
        // a document approved together with the stage being submitted (Connected to <this stage>) has nothing to wait for before the submit
        const approvedWithThisStage = d.approval?.inheritedFrom?.type === 'FORM' && d.approval.inheritedFrom.label === stageLabel;
        const needsApproval =
          (Boolean(d.approval) && !approvedWithThisStage) ||
          docApprovalPlaces.has(d.documentCode) ||
          comparisonDocs.has(d.documentCode);
        const matchedGap = gaps.find(
          g =>
            g.target === 'DOCUMENTS' &&
            (g.label === d.documentName ||
              g.label === `Document ${d.documentName}` ||
              (d.documentCode === 'FAP' && (g.label === 'Document Comparison' || g.label === 'Signed FAP document')) ||
              (d.documentCode === 'PREANALYSIS' && g.label === comparisonProfileOfDocument('PREANALYSIS')?.label)),
        );
        if (matchedGap) matchedDocGaps.add(matchedGap);
        const isComplete = needsApproval
          ? approvalState === 'APPROVED' && hasFile && !matchedGap
          : hasFile && !matchedGap;

        let statusLabel = '';
        if (!isComplete) {
          if (matchedGap?.detail) {
            statusLabel = stripStageSuffix(matchedGap.detail, stageLabel);
          } else if (!hasFile) {
            statusLabel = 'Not uploaded';
          } else if (approvalState === 'REJECTED') {
            statusLabel = 'Rejected';
          } else if (approvalState === 'IN_APPROVAL') {
            statusLabel = 'In approval';
          } else if (needsApproval) {
            statusLabel = "Haven't approved yet";
          }
        }

        return {
          id: d.id,
          name: d.documentName || d.documentCode || 'Document',
          isComplete,
          statusLabel,
        };
      });

    gaps.forEach((g, idx) => {
      if (g.target !== 'DOCUMENTS' || matchedDocGaps.has(g)) return;
      rows.push({
        id: `doc-gap-${idx}`,
        name: g.label,
        isComplete: false,
        statusLabel: g.detail ? stripStageSuffix(g.detail, stageLabel) : 'In progress',
      });
    });

    return rows;
  }, [a.documentChecks, approvalPlaces, selectedStage?.stage, stageLabel, gaps]);

  const legalGaps = useMemo(() => gaps.filter(g => g.target === 'LEGAL'), [gaps]);
  const showLegalDeeds = Boolean(selectedStage && (selectedStage.stage === deedStageCode || legalGaps.length > 0));

  const stageLegalDeeds = useMemo<ChecklistRowItem[]>(() => {
    if (!showLegalDeeds) return [];
    const deeds: any[] = Array.isArray(a.legal?.deeds) ? a.legal.deeds : [];
    const hasDeedApproval = Boolean(deedSectionPlace);
    const rows: ChecklistRowItem[] = [];

    for (const d of deeds) {
      const deedKind = d.type === 'establishment' ? 'Establishment Deed' : 'Amendment Deed';
      const deedTitle = d.deedNumber ? `${deedKind} ${d.deedNumber}` : deedKind;
      // the list rules of this deed (stakeholders, shares) are said by the status below, not listed as missing fields
      const ruleGapsOfDeed = legalGaps.filter(g => g.group !== undefined && g.group === String(d.id ?? d.deedNumber ?? ''));
      const deedSpecificGaps = legalGaps.filter(g => !ruleGapsOfDeed.includes(g) && matchesDeedGap(g, d, deedTitle));

      const stakeholdersList = Array.isArray(d.stakeholders) ? d.stakeholders : [];
      const minPeople = minStakeholders(d.type);
      const missingEstStakeholder = stakeholdersList.length < minPeople;
      const totalShare = stakeholdersList.reduce((sum: number, s: any) => sum + Number(s.sharePercentage || 0), 0);
      const badShare = shareTotal !== null && stakeholdersList.length > 0 && Math.abs(totalShare - shareTotal) > 0.01;
      const approvalStatus = String(d.approval?.status || 'NOT_SUBMITTED').toUpperCase();

      const approvalGap = deedSpecificGaps.find(g => Boolean(approvalWord(g)));
      const fieldGaps = deedSpecificGaps.filter(g => !approvalWord(g));
      const missingSummary = fieldGaps.length
        ? `Missing: ${fieldGaps.map(g => g.label).join(', ')}`
        : '';
      // the list rules of the deed (Business Rules) are said under the deed too, so a status such as "Not submitted" does not hide them
      const ruleNotes = [
        missingEstStakeholder ? `Requires at least ${minPeople} ${minPeople === 1 ? 'stakeholder' : 'stakeholders'}` : '',
        badShare ? `Shareholding ${totalShare.toFixed(2)}% (must total ${shareTotal}%)` : '',
      ].filter(Boolean);
      const subLabel = [missingSummary, ...ruleNotes].filter(Boolean).join('. ');
      let isComplete = false;
      let statusLabel = '';

      if (approvalGap) {
        statusLabel = approvalWord(approvalGap);
      } else if (fieldGaps.length > 0) {
        statusLabel = 'Incomplete';
      } else if (missingEstStakeholder) {
        statusLabel = `Requires at least ${minPeople} ${minPeople === 1 ? 'stakeholder' : 'stakeholders'}`;
      } else if (badShare) {
        statusLabel = `Shareholding ${totalShare.toFixed(2)}% (must total ${shareTotal}%)`;
      } else if (hasDeedApproval && approvalStatus !== 'APPROVED') {
        statusLabel =
          approvalStatus === 'IN_APPROVAL'
            ? 'In approval'
            : approvalStatus === 'REJECTED'
              ? 'Rejected'
              : 'Not submitted';
      } else {
        isComplete = true;
      }

      rows.push({
        id: d.id || deedTitle,
        name: deedTitle,
        ...(subLabel ? {subLabel} : {}),
        isComplete,
        statusLabel,
      });
    }

    // Only entries that can be opened (the deeds) are listed here. What the Legal sections lack in general ("At least one entry in ...",
    // the "at least N rows" deed rule, no deed approved yet) is listed in the dialog of the Submit button (user decision 2026-12-11).
    if (!rows.length) {
      const deedDoc = ((a.documentChecks || []) as any[]).find(
        (d: any) => d.stageCode === selectedStage?.stage && d.documentCode === 'DEED' && Array.isArray(d.files) && d.files.length > 0,
      );
      if (deedDoc) {
        const docApprovalState = deedDoc.approval?.state || deedDoc.approvalStatus || 'NOT_STARTED';
        rows.push({
          id: deedDoc.id || 'uploaded-deed-doc',
          name: deedDoc.documentName || 'Legal Deed',
          isComplete: docApprovalState === 'APPROVED',
          statusLabel:
            docApprovalState === 'APPROVED'
              ? ''
              : docApprovalState === 'REJECTED'
                ? 'Rejected'
                : docApprovalState === 'IN_APPROVAL'
                  ? 'In approval'
                  : 'Not submitted',
        });
      }
    }

    return rows;
  }, [showLegalDeeds, a.legal?.deeds, a.documentChecks, selectedStage?.stage, deedSectionPlace, legalGaps, stageLabel, shareTotal]);


  const groupedLevels = useMemo(() => levelsOf(stagePlace), [stagePlace]);
  const workflowGroups: {code: string; name: string; order: number}[] = a.workflow?.groups || [];
  const group = workflowGroups.find(g => g.code === selectedStage?.groupCode);
  const groupStages = stages.filter(st => st.groupCode === selectedStage?.groupCode);
  const currentScopes = (a.approval?.current || []) as Scope[];
  const stageRound = selectedStage ? currentScopes.find(c => c.scope === 'STAGE' && c.stageCode === selectedStage.stage) : undefined;
  const groupRound = currentScopes.find(c => c.scope === 'GROUP' && c.groupCode === selectedStage?.groupCode);
  const stageLayers = useMemo(() => (stageRound?.steps?.length ? stepLayersOf(stageRound.steps) : []), [stageRound]);
  const stageEnded = useMemo(
    () => Boolean(stageRound?.steps?.some(s => stageStepState(s) === 'REJECTED' || s.status === 'CANCELLED')),
    [stageRound],
  );
  const stageFlowBadge = useMemo(() => {
    if (!stageRound?.steps?.length) return null;
    const roundPrefix = `Round ${stageRound.roundNo || 1}`;
    const hasRej = stageRound.steps.some(s => stageStepState(s) === 'REJECTED');
    if (hasRej) return {label: `${roundPrefix} - Rejected`, tone: 'red'};
    if (openedAgain(stageRound.steps)) return {label: `${roundPrefix} - Opened again`, tone: 'red'};
    if (stageRound.steps.every(s => stageStepState(s) === 'APPROVED')) return {label: `${roundPrefix} - Approved`, tone: 'green'};
    if (stageRound.locked) return {label: `${roundPrefix} - Locked`, tone: 'amber'};
    return {label: roundPrefix, tone: 'blue'};
  }, [stageRound]);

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

  const isDone = !!selectedStage?.completed;
  const isSubmitted = !!selectedStage?.submitted && !isDone;
  const isBlocked = !!selectedStage && !selectedStage.canSubmit && !isSubmitted && !isDone;
  const isLoadingFirst = checking && !hasCheckedStage && !isDone && !isSubmitted && !isBlocked;
  const isReady = !!selectedStage && selectedStage.canSubmit && !isSubmitted && !isDone && hasCheckedStage && missingCount === 0;

  // The percentage comes from the server (weighted over fields, deeds and documents); without it, it follows the number of items left.
  const stagePct = selectedStage ? progressByStage?.[selectedStage.stage] : undefined;
  const progressPct = isDone || isSubmitted || isReady ? 100 : stageCheckError ? 0 : (stagePct ?? Math.max(12, Math.min(88, 100 - missingCount * 5)));
  const progressTone = isDone || isReady ? 'green' : isSubmitted ? 'blue' : 'amber';

  // the stages of the other groups; those of this group are listed in its card
  const otherStages = stages.filter(st => st.groupCode !== selectedStage?.groupCode);

  const rejectionText = (r: (typeof rejected)[number]) => {
    const reason = plainText(r.decision?.remarks);
    return `Rejected by ${r.decision?.by || 'an approver'}${reason ? `: ${reason}` : ''}`;
  };

  const stageMissing = (st: StageProgressItem) => (missingByStage[st.stage] || []).length;
  /** The rejections that left this stage to be submitted again. */
  const rejectionsOf = (st?: StageProgressItem) => rejected.filter(r => r.open.some(o => o.stage === st?.stage));
  /** The newest of them: the one Marketing answers now (the older ones are in the approval history). */
  const latestRejectionOf = (st?: StageProgressItem) =>
    [...rejectionsOf(st)].sort((x, y) => new Date(y.decision?.decidedAt || 0).getTime() - new Date(x.decision?.decidedAt || 0).getTime()).slice(0, 1);

  /** A rejected group is told once, above the stages it opened again: never under one stage, as if only that stage was rejected. */
  const groupRejections = (own: boolean) =>
    rejected
      .filter(r => r.scope.scope === 'GROUP' && (r.scope.groupCode === selectedStage?.groupCode) === own)
      // only the stages where it is still the newest rejection: a stage submitted again and rejected once more answers to that newer one
      .map(r => ({r, still: r.open.filter(st => latestRejectionOf(st)[0]?.step.id === r.step.id)}))
      .filter(({still}) => still.length > 0)
      .map(({r, still}) => {
        const names = joinNames(still.map(st => st.name));
        // the full reason is in the submit card when the stage on screen is one of them
        const inSubmitCard = still.some(st => st.stage === selectedStage?.stage);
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
                {names} {still.length > 1 ? 'are' : 'is'} rejected.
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
                        : isLoadingFirst
                          ? `Checking requirements for ${stageLabel}…`
                          : stageCheckError
                            ? `Could not verify ${stageLabel} readiness.`
                            : missingCount > 0
                              ? `Complete all mandatory fields, legal deeds, and required documents/approvals before submitting ${stageLabel}.`
                              : `Everything needed is complete. Send ${stageLabel} for approval.`}
                </p>
              </div>
              {isDone ? (
                <span className="sub-pill green">Approved</span>
              ) : isSubmitted ? (
                <span className="sub-pill blue">In approval</span>
              ) : isBlocked ? (
                <span className="sub-pill muted">Locked</span>
              ) : isLoadingFirst ? (
                <span className="sub-pill muted">Checking…</span>
              ) : stageCheckError ? (
                <span className="sub-pill amber">Check failed</span>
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
            {stageCheckError && !isDone && !isSubmitted && !isBlocked && (
              <div className="ap-rejected" role="alert" style={{display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 10}}>
                <div style={{display: 'flex', alignItems: 'center', gap: 8}}>
                  <AlertTriangle size={14} />
                  <span>{stageCheckError}</span>
                </div>
                <button type="button" className="sub-link-btn" onClick={retryStageChecks} disabled={checking}>
                  Retry
                </button>
              </div>
            )}
            {latestRejectionOf(selectedStage).map(r => {
              const items = needsChanges(selectedStage ? [selectedStage] : []);
              const changes = [...items.documents.map(name => `Document ${name}`), ...items.deeds.map(name => `Legal deed ${name}`)];
              const reason = plainText(r.decision?.remarks);
              return (
                <div key={r.step.id} className="ap-rejected">
                  <AlertTriangle size={14} />
                  <div>
                    <b>
                      {rejectedPart({scope: r.scope.scope, name: r.scope.scopeName || r.step.name})} rejected by {r.decision?.by || 'an approver'}
                      {r.decision?.decidedAt ? ` on ${formatDateTime(r.decision.decidedAt)}` : ''}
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
            ) : (
              <>
                <div className="sub-group">
                  <div className="sub-group-head">
                    <span className="sub-group-label">Documents</span>
                    <button type="button" className="sub-link-btn" onClick={() => openPlace('DOCUMENTS')}>
                      Open Document Checklist <ArrowRight size={13} />
                    </button>
                  </div>
                  {stageDocRows.length > 0 ? (
                    <div className="sub-ready-list">
                      {stageDocRows.map(doc => (
                        <ChecklistItemRow key={doc.id} item={doc} />
                      ))}
                    </div>
                  ) : (
                    <div className="sub-ready-list">
                      <ChecklistItemRow
                        item={{
                          id: 'no-mandatory-docs',
                          name: 'No mandatory documents required for this stage',
                          isComplete: true,
                          statusLabel: '',
                        }}
                      />
                    </div>
                  )}
                </div>

                {showLegalDeeds && stageLegalDeeds.length > 0 && (
                  <div className="sub-group">
                    <div className="sub-group-head">
                      <span className="sub-group-label">Legal Deeds</span>
                      <button type="button" className="sub-link-btn" onClick={() => openPlace('LEGAL')}>
                        Open Legal <ArrowRight size={13} />
                      </button>
                    </div>
                    <div className="sub-ready-list">
                      {stageLegalDeeds.map(deed => (
                        <ChecklistItemRow key={deed.id} item={deed} />
                      ))}
                    </div>
                  </div>
                )}
              </>
            )}
          </div>

          <div className="sub-card-footer">
            {isDone ? (
              <span className="sub-footer-hint">Stage approved</span>
            ) : isSubmitted ? (
              <span className="sub-footer-hint">In approval</span>
            ) : isBlocked ? (
              <span className="sub-footer-hint">{selectedStage?.blockedReason || 'Not ready to submit yet'}</span>
            ) : isLoadingFirst ? (
              <button type="button" className="sub-submit-btn" disabled>
                Checking…
              </button>
            ) : (
              <button
                type="button"
                className="sub-submit-btn"
                disabled={!canSubmitRole || !selectedStage}
                onClick={() => selectedStage && setSubmitStageCode(selectedStage.stage)}
              >
                Submit {stageLabel}
              </button>
            )}
          </div>
        </div>

        {/* The approval of this stage, after its submit */}
        <div className="sub-side-card">
          <div className="sub-side-head">
            <h3 className="sub-side-title">
              {stageLayers.length > 0 || isSubmitted || isDone ? `Approval of ${stageLabel}` : `Approval after you submit ${stageLabel}`}
            </h3>
            {stageFlowBadge && <span className={`sub-flow-pill is-${stageFlowBadge.tone}`}>{stageFlowBadge.label}</span>}
          </div>
          {stageLayers.length > 0 ? (
            <LiveStageLevels layers={stageLayers} roundLocked={Boolean(stageRound?.locked)} ended={stageEnded} />
          ) : groupedLevels.length > 0 ? (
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
          {(stageLayers.length > 0 || groupedLevels.length > 0) && (
            <p className="sub-side-note">If something is rejected, the stage opens again for revision.</p>
          )}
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
