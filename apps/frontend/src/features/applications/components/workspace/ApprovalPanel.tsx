/**
 * Submit tab: shows what is still missing for the active stage before it can be submitted for approval,
 * the approval levels that run after submission, and quick links to other stages.
 */
import {useMemo} from 'react';
import {AlertCircle, AlertTriangle, ArrowRight, Check, CheckCircle2, Circle, Clock} from 'lucide-react';
import {hasAuthority} from '@/shared/lib/auth';
import {date} from '@/shared/lib/format';
import {GAP_PLACE, stripStageSuffix, type Gap} from '@/features/applications/components/workspace/dialogs/ApprovalDialogs';
import {screenOf} from '@/features/applications/lib/workspace/stage';
import {useWorkspace} from './WorkspaceContext';
import {whoOf, type Step} from '@/features/applications/components/workspace/approval-shared';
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
  sectionCode?: string | null;
  groupCode?: string | null;
  approvalName?: string | null;
  levels?: {levelNo: number; authorityName: string; isPicMarketing?: boolean}[];
};

type ChecklistRowItem = {
  id: string;
  name: string;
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
        <span>{item.name}</span>
      </span>
      {!item.isComplete && item.statusLabel && <span className="sub-ready-status warn">{item.statusLabel}</span>}
    </div>
  );
}

function escapeRegex(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

function matchesDeedGap(gap: Gap, deed: any, deedTitle: string): boolean {
  const label = String(gap.label || '').toLowerCase();
  const num = String(deed.deedNumber || '').trim().toLowerCase();
  if (num) {
    return new RegExp(`(?:^|\\b)${escapeRegex(deedTitle.toLowerCase())}(?:\\b|$)|\\bdeed\\s+${escapeRegex(num)}(?:\\b|$)`, 'i').test(
      label,
    );
  }
  const kind = deed.type === 'establishment' ? 'establishment deed' : 'amendment deed';
  return label.startsWith(`${kind} `);
}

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

  const selectedStage = stages.find(st => st.stage === selectedStageCode) || stages[0];

  const hasCheckedStage = Boolean(selectedStage && Object.prototype.hasOwnProperty.call(missingByStage, selectedStage.stage));
  const gaps = selectedStage ? missingByStage[selectedStage.stage] || [] : [];
  const missingCount = gaps.length;
  const stageProgressPct =
    selectedStage && typeof progressByStage?.[selectedStage.stage] === 'number'
      ? progressByStage[selectedStage.stage]
      : missingCount === 0
        ? 100
        : Math.max(15, 100 - Math.min(20, missingCount * 4));

  const approvalPlaces: ApprovalPlace[] = a.approvalPlaces || [];
  const stagePlace = approvalPlaces.find(p => p.scope === 'STAGE' && p.stageCode === selectedStage?.stage);
  const groupPlace = approvalPlaces.find(p => p.scope === 'GROUP' && p.groupCode && p.groupCode === selectedStage?.groupCode);
  const deedSectionPlace = approvalPlaces.find(
    p => p.scope === 'SECTION' && p.sectionCode === 'BUSINESS-PROFILE-DEED-LEGALITY',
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
    const hasComparisonApproval = approvalPlaces.some(
      p => p.scope === 'SECTION' && p.sectionCode === 'DOCUMENT-COMPARISON',
    );
    const matchedDocGaps = new Set<Gap>();
    const rows: ChecklistRowItem[] = ((a.documentChecks || []) as any[])
      .filter((d: any) => d.stageCode === stageCode && d.isMandatory)
      .map((d: any) => {
        const hasFile = Array.isArray(d.files) && d.files.length > 0;
        const approvalState = d.approval?.state || d.approvalStatus || 'NOT_STARTED';
        const needsApproval =
          Boolean(d.approval) ||
          docApprovalPlaces.has(d.documentCode) ||
          (d.documentCode === 'FAP' && hasComparisonApproval);
        const matchedGap = gaps.find(
          g =>
            g.target === 'DOCUMENTS' &&
            (g.label === d.documentName ||
              g.label === `Document ${d.documentName}` ||
              (d.documentCode === 'FAP' && (g.label === 'Document Comparison' || g.label === 'Signed FAP document'))),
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
            statusLabel = 'Not uploaded yet';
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
        statusLabel: g.detail ? stripStageSuffix(g.detail, stageLabel) : 'Incomplete',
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
    const matchedLegalGaps = new Set<Gap>();
    const rows: ChecklistRowItem[] = [];

    for (const d of deeds) {
      const deedKind = d.type === 'establishment' ? 'Establishment Deed' : 'Amendment Deed';
      const deedTitle = d.deedNumber ? `${deedKind} ${d.deedNumber}` : deedKind;
      const deedSpecificGaps = legalGaps.filter(g => matchesDeedGap(g, d, deedTitle));
      deedSpecificGaps.forEach(g => matchedLegalGaps.add(g));

      const stakeholdersList = Array.isArray(d.stakeholders) ? d.stakeholders : [];
      const missingEstStakeholder = d.type === 'establishment' && stakeholdersList.length === 0;
      const totalShare = stakeholdersList.reduce((sum: number, s: any) => sum + Number(s.sharePercentage || 0), 0);
      const badShare = stakeholdersList.length > 0 && Math.abs(totalShare - 100) > 0.01;
      const approvalStatus = String(d.approval?.status || 'NOT_SUBMITTED').toUpperCase();

      const primaryGap = deedSpecificGaps[0];
      let isComplete = false;
      let statusLabel = '';

      if (primaryGap) {
        statusLabel = primaryGap.detail ? stripStageSuffix(primaryGap.detail, stageLabel) : primaryGap.label;
      } else if (missingEstStakeholder) {
        statusLabel = 'Requires at least 1 stakeholder';
      } else if (badShare) {
        statusLabel = `Shareholding ${totalShare.toFixed(2)}% (must total 100%)`;
      } else if (hasDeedApproval && approvalStatus !== 'APPROVED') {
        statusLabel =
          approvalStatus === 'IN_APPROVAL'
            ? 'In approval'
            : approvalStatus === 'REJECTED'
              ? 'Rejected'
              : 'Not submitted for approval';
      } else {
        isComplete = true;
      }

      rows.push({
        id: d.id || deedTitle,
        name: deedTitle,
        isComplete,
        statusLabel,
      });
    }

    const unmatchedGaps = legalGaps.filter(g => !matchedLegalGaps.has(g));
    unmatchedGaps.forEach((g, idx) => {
      rows.push({
        id: `legal-gap-${idx}`,
        name: g.label,
        isComplete: false,
        statusLabel: g.detail ? stripStageSuffix(g.detail, stageLabel) : 'Incomplete',
      });
    });

    if (!rows.length) {
      rows.push({
        id: 'missing-establishment-deed',
        name: 'Minimum 1 Establishment Deed is required',
        isComplete: false,
        statusLabel: 'Add in Legal tab',
      });
    }

    return rows;
  }, [showLegalDeeds, a.legal?.deeds, deedSectionPlace, legalGaps, stageLabel]);

  const openPlace = (target: 'DOCUMENTS' | 'LEGAL') => {
    const place = GAP_PLACE[target];
    if (!place) return;
    if (place.stage) setActiveStage(place.stage);
    setTab(place.tab);
    window.scrollTo({top: 0, behavior: 'smooth'});
  };

  const groupedLevels = useMemo(() => {
    const map = new Map<number, string[]>();
    for (const lv of stagePlace?.levels || []) {
      const list = map.get(lv.levelNo) || [];
      const who = whoOf({authorityName: lv.authorityName || ''} as Step);
      if (!list.includes(who)) list.push(who);
      map.set(lv.levelNo, list);
    }
    return [...map.entries()].sort((x, y) => x[0] - y[0]);
  }, [stagePlace]);

  const approval = a.approval || {current: []};
  const rejected = (approval.current || []).filter((c: any) => c.state === 'REJECTED');
  const reopenedByStage = new Map<string, {forms: string[]; documents: string[]; deeds: string[]}>();
  for (const r of approval.current || []) {
    if (r.scope !== 'STAGE' || !r.reopened) continue;
    reopenedByStage.set(r.stageCode, r.reopened);
  }

  const switchToStage = (st: StageProgressItem) => {
    selectWorkflowStage(st.stage);
  };

  const isDone = !!selectedStage?.completed;
  const isSubmitted = !!selectedStage?.submitted && !isDone;
  const isBlocked = !!selectedStage && !selectedStage.canSubmit && !isSubmitted && !isDone;
  const isLoadingFirst = checking && !hasCheckedStage && !isDone && !isSubmitted && !isBlocked;
  const isReady = !!selectedStage && selectedStage.canSubmit && !isSubmitted && !isDone && hasCheckedStage && missingCount === 0;

  const progressPct = isDone || isSubmitted
    ? 100
    : isBlocked || isLoadingFirst
      ? 0
      : missingCount === 0
        ? 100
        : stageProgressPct;
  const progressTone = isDone || isReady ? 'green' : isSubmitted ? 'blue' : 'amber';

  const otherStages = stages.filter(st => st.stage !== selectedStage?.stage);

  return (
    <section className="panel" style={{background: 'transparent', border: 'none', padding: 0, boxShadow: 'none'}}>
      {rejected.map((r: any) => (
        <div key={r.id} className="ap-rejected" style={{marginBottom: 16}}>
          <AlertTriangle size={18} />
          <div>
            <b>{r.name} was rejected</b> — fix it and submit again.
            {r.decision?.remarks && <p>{r.decision.remarks}</p>}
            {(() => {
              const items = reopenedByStage.get(r.stageCode);
              if (!items) return null;
              if (!items.forms.length && !items.documents.length && !items.deeds.length) return null;
              return (
                <div className="ap-reopened">
                  <small>Opened again for revision:</small>
                  <ul>
                    {items.forms.map(name => (
                      <li key={'f-' + name}>{name}</li>
                    ))}
                    {items.documents.map(name => (
                      <li key={'d-' + name}>Document · {name}</li>
                    ))}
                    {items.deeds.map(name => (
                      <li key={'e-' + name}>Legal deed · {name}</li>
                    ))}
                  </ul>
                </div>
              );
            })()}
            <small>
              {r.decision?.by} · {r.decision?.decidedAt ? date(r.decision.decidedAt) : ''}
              {r.decision?.via === 'LARK' ? ' · from Lark' : ''}
            </small>
          </div>
        </div>
      ))}

      <div className="sub-layout">
        {/* Left Main Card */}
        <div className="sub-card">
          <div className="sub-card-head">
            <div className="sub-card-title-row">
              <div>
                <h2 className="sub-card-title">Submit {stageLabel}</h2>
                <p className="sub-card-subtitle">
                  {isDone
                    ? `${stageLabel} has been approved.`
                    : isSubmitted
                      ? `${stageLabel} is locked and currently waiting for approval.`
                      : isBlocked
                        ? selectedStage?.blockedReason || `Complete the prerequisite stage before submitting ${stageLabel}.`
                        : isLoadingFirst
                          ? `Checking requirements for ${stageLabel}…`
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
              ) : missingCount > 0 ? (
                <span className="sub-pill amber">
                  {progressPct}% · {missingCount} {missingCount === 1 ? 'item' : 'items'} left
                </span>
              ) : (
                <span className="sub-pill green">Ready</span>
              )}
            </div>
            <div className="sub-progress-track">
              <div className={`sub-progress-fill ${progressTone}`} style={{width: `${progressPct}%`}} />
            </div>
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

                {showLegalDeeds && (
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
              <span className="sub-footer-hint">Waiting for approval</span>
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

        {/* Right Sidebar */}
        <aside className="sub-sidebar">
          <div className="sub-side-card">
            <h3 className="sub-side-title">Stage Approval Flow</h3>
            {groupedLevels.length > 0 || groupPlace ? (
              <div className="sub-stepper">
                {groupedLevels.map(([levelNo, roles]) => (
                  <div key={levelNo} className="sub-step">
                    <span className="sub-step-badge">{levelNo}</span>
                    <div className="sub-step-body">
                      <span className="sub-step-level">Level {levelNo}</span>
                      <span className="sub-step-role">{roles.join(' & ') || 'Approver'}</span>
                      <span className="sub-step-meta">
                        {roles.length <= 1 ? '1 approver' : `${roles.length} approvers · all must approve`}
                      </span>
                    </div>
                  </div>
                ))}
                {groupPlace && (
                  <div className="sub-step">
                    <span className="sub-step-badge">→</span>
                    <div className="sub-step-body">
                      <span className="sub-step-level">Then</span>
                      <span className="sub-step-role">
                        {groupPlace.approvalName || `${selectedStage?.group || 'Group'} approval`}
                      </span>
                      <span className="sub-step-meta">Starts when all stages in group are approved</span>
                    </div>
                  </div>
                )}
              </div>
            ) : (
              <p className="sub-card-subtitle" style={{margin: 0}}>
                No stage approval levels configured.
              </p>
            )}
            <p className="sub-side-note">If something is rejected, the stage opens again for revision.</p>
          </div>

          {otherStages.length > 0 && (
            <div className="sub-side-card">
              <h3 className="sub-side-title">Other stages</h3>
              <div className="sub-other-list">
                {otherStages.map(st => {
                  const stMissing = (missingByStage[st.stage] || []).length;
                  return (
                    <div key={st.stage} className="sub-other-row">
                      <div className="sub-other-left">
                        {st.completed ? (
                          <CheckCircle2 size={15} color="#16a34a" style={{marginTop: 2, flexShrink: 0}} />
                        ) : st.submitted ? (
                          <Clock size={15} color="#2563eb" style={{marginTop: 2, flexShrink: 0}} />
                        ) : st.canSubmit ? (
                          <Circle size={15} color="#0f2942" style={{marginTop: 2, flexShrink: 0}} />
                        ) : (
                          <Circle size={15} color="#cbd5e1" style={{marginTop: 2, flexShrink: 0}} />
                        )}
                        <div>
                          <div className="sub-other-name">{st.name}</div>
                          <div className={`sub-other-sub ${st.canSubmit && !st.submitted && !st.completed && stMissing > 0 ? 'warn' : ''}`}>
                            {st.completed
                              ? 'Approved'
                              : st.submitted
                                ? 'In approval'
                                : st.canSubmit
                                  ? stMissing > 0
                                    ? `${stMissing} items left`
                                    : 'Ready to submit'
                                  : st.blockedReason || 'Waiting for previous stage'}
                          </div>
                        </div>
                      </div>
                      <button type="button" className="sub-link-btn" onClick={() => switchToStage(st)}>
                        Open <ArrowRight size={12} />
                      </button>
                    </div>
                  );
                })}
              </div>
            </div>
          )}
        </aside>
      </div>
    </section>
  );
}
