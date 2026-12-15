/**
 * Redesign 1 approval dialogs:
 * 1) ApprovalDecisionDialog — Reject modal (with Reason chips, affected items checkboxes, Note for Marketing) & Approve confirmation.
 * 2) SubmitStageDialog — Clean confirmation modal with "What happens next" bullet card and optional note to approvers.
 */
import {asShown} from '@/modules/crm/applications/components/workspace/approval-shared';
import {useWorkspace} from '@/modules/crm/applications/components/workspace/WorkspaceContext';
import {layersOf, whoOf} from '@/modules/crm/applications/components/workspace/approval-shared';
import {ChecklistCustomizeDialog} from '@/modules/crm/documents/components/checklist/ChecklistCustomizeDialog';
import {api} from '@/shared/lib/api';
import {hasAuthority} from '@/shared/lib/auth';
import {SCREEN} from '@/shared/master-data';
import {comparisonProfileOfSection, screenOfForm} from '@liugong/shared';
import {Modal} from '@/shared/ui/Modal';
import {ArrowRight, Check, FilePlus2, Loader2, X} from 'lucide-react';
import {useEffect, useState} from 'react';

/**
 * Something a stage still lacks. A business rule on a list (at least N rows, shares that add up) also says which rule (`operatorCode`),
 * on which section, and for which row (`group`: the deed id).
 */
export type Gap = {target: string; label: string; detail?: string; operatorCode?: string; sectionCode?: string; group?: string};

const REJECT_REASONS = [
  'Data does not match',
  'Document missing / invalid',
  'Unreadable / blurry',
  'Customer not eligible',
  'Other',
];

export const GAP_PLACE: Record<string, {stage?: string; tab: number; name: string}> = {
  FAP_FORM: {stage: SCREEN.FAP, tab: 0, name: 'FAP Form'},
  PRE_ANALYSIS: {stage: SCREEN.PRE_ANALYSIS, tab: 8, name: 'Pre-analysis form'},
  LEGAL: {stage: SCREEN.FAP, tab: 5, name: 'Legal'},
  STAKEHOLDERS: {stage: SCREEN.FAP, tab: 1, name: 'Stakeholders'},
  DOCUMENTS: {tab: 9, name: 'Document Checklist'},
};

function formatStageTitle(name: string): string {
  const clean = (name || 'Stage').trim();
  return /\bstage\b/i.test(clean) ? clean : `${clean} Stage`;
}

export function stripStageSuffix(detail: string, stageName?: string): string {
  const text = detail;
  if (!stageName) return text;
  const escaped = stageName.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  return text.replace(new RegExp(`(?:\\s*,\\s*|\\s*-\\s*)?${escaped}$`, 'i'), '').trim();
}

/** What is still missing for the final approval, with a button to the place that fixes each kind. */
function GapList({
  gaps,
  onOpen,
  maxHeight = 220,
  stageName,
  groupNames,
}: {
  gaps: Gap[];
  onOpen: (gap: Gap) => void;
  maxHeight?: number;
  stageName?: string;
  groupNames?: Partial<Record<string, string>>;
}) {
  return (
    <div
      style={{
        maxHeight,
        overflowY: 'auto',
        padding: '12px 14px',
        borderRadius: 10,
        background: '#fef2f2',
        border: '1px solid #fecaca',
        color: '#991b1b',
        fontSize: 12.5,
      }}
    >
      <strong>Requirements incomplete ({gaps.length}), please complete first:</strong>
      {Object.entries(GAP_PLACE).map(([target, place]) => {
        const items = gaps.filter(gap => gap.target === target);
        if (!items.length) return null;
        return (
          <div key={target} style={{marginTop: 10}}>
            <div style={{display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 12}}>
              <strong>
                {groupNames?.[target] || place.name} ({items.length})
              </strong>
              <button type="button" className="r1-link-btn" onClick={() => onOpen(items[0])}>
                Open {place.name} <ArrowRight size={13} />
              </button>
            </div>
            <ul style={{margin: '4px 0 0', paddingLeft: 18}}>
              {items.map((gap, i) => {
                const detailText = gap.detail ? stripStageSuffix(gap.detail, stageName) : '';
                return (
                  <li key={i}>
                    {gap.label}
                    {detailText && (
                      <span style={{color: '#64748b'}}>
                        {' '}
                        - {detailText}
                      </span>
                    )}
                  </li>
                );
              })}
            </ul>
          </div>
        );
      })}
    </div>
  );
}

export function ApprovalDecisionDialog() {
  const {a, user, onChange, notify, busy, setBusy, error, setError, decision, setDecision, comments, setComments, setActiveStage, setTab} = useWorkspace();
  const [gaps, setGaps] = useState<Gap[]>([]);
  const [kind, setKind] = useState<'APPROVED' | 'REJECTED'>('APPROVED');
  const [selectedReasons, setSelectedReasons] = useState<string[]>([]);
  const [requesting, setRequesting] = useState(false);
  /** Mandatory documents of the stages this decision is about that were taken off this application, with the reason. */
  const [removedMandatory, setRemovedMandatory] = useState<{id: string; name: string; reason: string | null; by: string}[]>([]);

  const activeRound = (a.approval?.current || []).find((c: any) => c.steps.some((s: any) => s.id === decision?.stepId));
  const groupRound = activeRound?.scope === 'GROUP' ? activeRound : null;
  const stageRound = activeRound?.scope === 'STAGE' ? activeRound : null;

  const groupStages: any[] = groupRound ? (a.stageProgress || []).filter((s: any) => s.groupCode === groupRound.groupCode) : [];
  const [reopen, setReopen] = useState<string[]>([]);
  const [keep, setKeep] = useState<string[]>([]);
  const [also, setAlso] = useState<string[]>([]);

  const itemsOf = (stageCode: string) =>
    (a.approval?.current || [])
      .map((c: any) => asShown(c, a.documentChecks || []))
      .filter((c: any) => (c.scope === 'DOCUMENT' || c.scope === 'SECTION') && c.stageCode === stageCode && c.steps.length > 0 && c.steps.every((st: any) => st.status === 'APPROVED'))
      .map((c: any) => ({
        kind: c.scope === 'DOCUMENT' ? 'document' : 'deed',
        id: (c.scope === 'DOCUMENT' ? c.checklistId : c.subjectId) as string,
        name: c.scope === 'DOCUMENT' ? String(c.scopeName).replace(/^Document\s+/, '') : String(c.scopeName).replace(/^.* - /, ''),
      }))
      .filter((i: any) => i.id);

  /**
   * What opens again with a stage without an approval of its own, so the approver cannot keep it: the submitted documents with no approval or
   * one that follows the stage's form, and (with the stage of the FAP form) the deeds that were only submitted.
   */
  const stageOfForm = (formCode: string) => (a.workflow?.stages || []).find((s: any) => s.formCode === formCode)?.code;
  const followersOf = (stageCode: string) => [
    ...(a.documentChecks || [])
      .filter((d: any) => (d.files || []).some((f: any) => f.locked))
      .filter((d: any) => (!d.approval ? d.stageCode === stageCode : d.approval.inheritedFrom?.type === 'FORM' && (stageOfForm(d.approval.inheritedFrom.code) ?? d.stageCode) === stageCode))
      .map((d: any) => ({key: `doc-${d.id}`, kind: 'document', name: String(d.documentName || d.documentCode)})),
    ...(screenOfForm((a.workflow?.stages || []).find((s: any) => s.code === stageCode)?.formCode) === 'FAP'
      ? (a.legal?.deeds || []).filter((d: any) => d.approval?.submittedOnly).map((d: any) => ({key: `deed-${d.id}`, kind: 'deed', name: `Deed ${d.deedNumber || '-'}`}))
      : []),
  ];
  const stageItems = stageRound ? itemsOf(stageRound.stageCode) : [];
  /**
   * The approved Document Comparison of a stage. A stage rejection leaves it approved; a group rejection opens it again with its stage. Either
   * way Marketing can upload a newly signed document while the stage is open, which starts its comparison again, and the stage submit is
   * refused while it is not up to date with the form.
   */
  const comparisonsOf = (stageCode: string) =>
    (a.approval?.current || [])
      .filter((c: any) => c.scope === 'SECTION' && !c.subjectId && c.stageCode === stageCode && c.steps.length > 0 && c.steps.every((st: any) => st.status === 'APPROVED'))
      .map((c: any) => ({section: c.sectionCode as string, name: String(c.scopeName).replace(/^Section\s+/, ''), document: comparisonProfileOfSection(c.sectionCode)?.documentName ?? 'signed document'}));
  /**
   * What goes with a stage and cannot be chosen (the documents and deeds that follow it, its Document Comparison) in one box under the stage:
   * a group rejection opens all of it (`reopens`), a stage rejection leaves the comparison approved. `indent` when not already in an indented list.
   */
  const infoBox = (stageCode: string, reopens: boolean, indent: boolean) => {
    const lines = [
      ...followersOf(stageCode).map(f => ({
        key: f.key,
        name: f.kind === 'document' ? f.name : `Legal deed: ${f.name}`,
        note: f.kind === 'document' ? 'Opens with the stage. Marketing can upload a new file.' : 'Opens with the stage. Marketing can correct it in Legal.',
      })),
      ...comparisonsOf(stageCode).map((c: any) => ({
        key: c.section,
        name: c.name,
        note: reopens ? `Marketing uploads a newly signed ${c.document} to compare it again.` : `Marketing can upload a newly signed ${c.document} to compare it again.`,
      })),
    ];
    if (!lines.length) return null;
    return (
      <div className="r1-follow-box" style={{marginLeft: indent ? 22 : 0, border: '1px solid #e2e8f0', borderRadius: 10, background: '#f8fafc'}}>
        {lines.map((l, i) => (
          <div key={l.key} style={{display: 'flex', alignItems: 'center', gap: 10, padding: '8px 12px', fontSize: 12.5, borderTop: i ? '1px solid #e2e8f0' : undefined}}>
            <span style={{flex: 1, fontWeight: 600, color: '#0f172a'}}>
              {l.name}
              <span style={{display: 'block', fontSize: 11.5, color: '#64748b', fontWeight: 500}}>{l.note}</span>
            </span>
          </div>
        ))}
      </div>
    );
  };

  useEffect(() => {
    if (decision) {
      setKind(decision.kind);
      setComments('');
      setSelectedReasons([]);
    }
    setKeep([]);
    setAlso([]);
    setReopen(groupStages.map((s: any) => s.stage));
  }, [decision?.stepId, decision?.kind]);

  useEffect(() => {
    setRemovedMandatory([]);
    if (!decision?.stepId || !activeRound) return;
    const stages = groupRound ? groupStages.map((s: any) => s.stage) : [activeRound.stageCode].filter(Boolean);
    let live = true;
    api(`/applications/${a.id}/document-options`)
      .then((o: any) => live && setRemovedMandatory((o?.overrides || []).filter((x: any) => x.action === 'REMOVE' && x.wasMandatory && stages.includes(x.stageCode))))
      .catch(() => {});
    return () => {
      live = false;
    };
  }, [decision?.stepId, a.id]);

  if (!decision) return null;

  const reject = kind === 'REJECTED';
  const pickStages = reject && groupStages.length > 0;
  // Marketing, or the approver this step waits for (the server checks the same)
  const canRequestDocuments = hasAuthority(user, 'CRM_DOCUMENT_MANAGE') || !!activeRound?.steps.find((s: any) => s.id === decision.stepId)?.canAct;
  const requested = (a.documentChecks || []).filter((d: any) => d.source === 'ADDED');

  const close = () => {
    if (busy) return;
    setGaps([]);
    setError('');
    setDecision(null);
    setComments('');
    setSelectedReasons([]);
  };

  const openGap = (gap: Gap) => {
    const place = GAP_PLACE[gap.target];
    if (!place) return;
    close();
    if (place.stage) setActiveStage(place.stage);
    setTab(place.tab);
  };

  const toggleReason = (reason: string) => {
    setSelectedReasons(prev => (prev.includes(reason) ? prev.filter(r => r !== reason) : [...prev, reason]));
  };

  const confirm = async () => {
    setBusy(true);
    setError('');
    setGaps([]);
    try {
      const noteText = (comments || '').trim();
      const reasonPrefix = reject && selectedReasons.length > 0 ? `[${selectedReasons.join(', ')}]` : '';
      const combined = [reasonPrefix, noteText].filter(Boolean).join(' ');
      const remarks = combined || undefined;
      const kept = pickStages ? groupStages.filter(s => reopen.includes(s.stage)).flatMap(s => itemsOf(s.stage)).filter((i: any) => keep.includes(i.id)) : [];

      onChange(
        await api(`/applications/${a.id}/approvals/${decision.stepId}/decision`, 'POST', {
          decision: kind,
          remarks,
          ...(pickStages
            ? {
                reopenStages: reopen,
                keepApproved: {
                  documents: kept.filter((i: any) => i.kind === 'document').map((i: any) => i.id),
                  deeds: kept.filter((i: any) => i.kind === 'deed').map((i: any) => i.id),
                },
              }
            : {}),
          ...(reject && stageItems.length > 0 && also.length > 0
            ? {
                reopenItems: {
                  documents: stageItems.filter((i: any) => i.kind === 'document' && also.includes(i.id)).map((i: any) => i.id),
                  deeds: stageItems.filter((i: any) => i.kind === 'deed' && also.includes(i.id)).map((i: any) => i.id),
                },
              }
            : {}),
        }),
      );
      setDecision(null);
      setComments('');
      setSelectedReasons([]);
      notify(reject ? 'Rejected' : 'Approved');
    } catch (e: any) {
      setError(e.message);
      setGaps(Array.isArray(e.missing) ? e.missing : []);
    } finally {
      setBusy(false);
    }
  };

  const scopeLabel = activeRound?.scope === 'STAGE'
    ? String(activeRound.scopeName || 'stage').replace(/^Stage\s+/i, '')
    : activeRound?.scope === 'GROUP'
      ? String(activeRound.scopeName || 'group')
      : String(activeRound?.scopeName || decision.step || 'item').replace(/^(Document|Section)\s+/i, '');

  const roundNo = activeRound?.roundNo || 1;
  const picLabel = a.mktPicName || 'Marketing';
  const stageLabelClean = /\bstage\b/i.test(scopeLabel) ? scopeLabel : `${scopeLabel} stage`;
  const modalTitle = reject
    ? activeRound?.scope === 'STAGE'
      ? `Reject the ${stageLabelClean}?`
      : `Reject ${scopeLabel}?`
    : activeRound?.scope === 'STAGE'
      ? `Approve the ${stageLabelClean}?`
      : `Approve ${scopeLabel}?`;

  const modalSubtitle = reject
    ? `${a.customer?.companyName || 'Application'} (Round ${roundNo}), goes back to Marketing (${picLabel})`
    : `${a.customer?.companyName || 'Application'} (${a.applicationNumber || a.id}), Round ${roundNo}`;

  const canConfirm = !busy && (!reject || (comments || '').trim().length > 0) && (!pickStages || reopen.length > 0);

  return (
    <>
      <Modal
        title={modalTitle}
        onClose={close}
        busy={busy}
        hideHeader
        bare
        backdropClassName="r1-modal-backdrop"
        className="r1-modal"
      >
        <div className="r1-modal-head">
          <div>
            <h3>{modalTitle}</h3>
            <p>{modalSubtitle}</p>
          </div>
          <button type="button" className="r1-icon-btn" onClick={close} disabled={busy} aria-label="Close">
            <X size={18} />
          </button>
        </div>

        <div className="r1-modal-body">
          {removedMandatory.length > 0 && (
            <div role="note" style={{padding: '10px 12px', borderRadius: 8, background: '#fffbeb', border: '1px solid #fcd34d', fontSize: 12.5, color: '#78350f'}}>
              {removedMandatory.map(r => (
                <div key={r.id}>
                  <strong>Mandatory document removed: {r.name}</strong>
                  {r.reason ? `, reason: ${r.reason}` : ''} ({r.by})
                </div>
              ))}
            </div>
          )}
          {reject ? (
            <>
              {/* Reason quick-chips */}
              <div>
                <div style={{fontSize: 12.5, fontWeight: 700, color: '#0f172a'}}>Reason</div>
                <div className="r1-chips">
                  {REJECT_REASONS.map(reason => {
                    const active = selectedReasons.includes(reason);
                    return (
                      <button
                        key={reason}
                        type="button"
                        className={`r1-chip${active ? ' active' : ''}`}
                        onClick={() => toggleReason(reason)}
                      >
                        {reason}
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Affected items (Group rejection) */}
              {pickStages && (
                <div>
                  <div style={{display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 6}}>
                    <span style={{fontSize: 12.5, fontWeight: 700, color: '#0f172a'}}>Which stages are affected?</span>
                    <button
                      type="button"
                      className="r1-link-btn"
                      style={{fontSize: 11.5}}
                      onClick={() => setReopen(reopen.length === groupStages.length ? [] : groupStages.map((s: any) => s.stage))}
                    >
                      {reopen.length === groupStages.length ? 'Clear all' : 'Select all'}
                    </button>
                  </div>
                  <div style={{display: 'flex', flexDirection: 'column', gap: 6}}>
                    {groupStages.map((s: any) => {
                      const on = reopen.includes(s.stage);
                      const items = itemsOf(s.stage);
                      return (
                        <div key={s.stage} style={{display: 'flex', flexDirection: 'column', gap: 5}}>
                          <label className={`r1-check-card${on ? ' checked' : ''}`}>
                            <input name={`reopenStage-${s.stage}`}
                              type="checkbox"
                              checked={on}
                              style={{accentColor: '#00285a', width: 15, height: 15}}
                              onChange={e => setReopen(r => (e.target.checked ? [...r, s.stage] : r.filter(c => c !== s.stage)))}
                            />
                            <span style={{flex: 1}}>{s.name}</span>
                            <span style={{fontSize: 11.5, fontWeight: 600, color: on ? '#dc2626' : '#64748b'}}>
                              {on ? 'Opens again' : 'Stays approved'}
                            </span>
                          </label>
                          {on && items.length + comparisonsOf(s.stage).length + followersOf(s.stage).length > 0 && (
                            <div style={{paddingLeft: 22, display: 'flex', flexDirection: 'column', gap: 5}}>
                              {infoBox(s.stage, true, false)}
                              {items.map((i: any) => {
                                const reopensWithStage = !keep.includes(i.id);
                                return (
                                  <label key={i.id} className={`r1-check-card${reopensWithStage ? ' checked' : ''}`} style={{padding: '8px 10px', fontSize: 12.5}}>
                                    <input name={`keepItem-${i.id}`}
                                      type="checkbox"
                                      checked={reopensWithStage}
                                      style={{accentColor: '#00285a', width: 14, height: 14}}
                                      onChange={e => setKeep(k => (e.target.checked ? k.filter(x => x !== i.id) : [...k, i.id]))}
                                    />
                                    <span style={{flex: 1}}>
                                      {i.kind === 'document' ? 'Document' : 'Legal deed'}: {i.name}
                                    </span>
                                  </label>
                                );
                              })}
                            </div>
                          )}
                        </div>
                      );
                    })}
                    {reopen.length === 0 && (
                      <div style={{fontSize: 12, color: '#dc2626', fontWeight: 600}}>Choose at least one stage to open again.</div>
                    )}
                  </div>
                </div>
              )}

              {/* Affected items (Stage rejection) */}
              {stageRound && (
                <div>
                  <div style={{fontSize: 12.5, fontWeight: 700, color: '#0f172a', marginBottom: 6}}>Which items are affected?</div>
                  <div style={{display: 'flex', flexDirection: 'column', gap: 6}}>
                    <label className="r1-check-card checked" style={{cursor: 'default'}}>
                      <input name="reopenFormData" type="checkbox" checked readOnly style={{accentColor: '#00285a', width: 15, height: 15}} />
                      <span style={{flex: 1}}>{scopeLabel} Form data</span>
                      <span style={{fontSize: 11.5, color: '#64748b', fontWeight: 500}}>Always reopens</span>
                    </label>
                    {infoBox(stageRound.stageCode, false, true)}
                    {stageItems.map((i: any) => {
                      const on = also.includes(i.id);
                      return (
                        <label key={i.id} className={`r1-check-card${on ? ' checked' : ''}`}>
                          <input name={`reopenItem-${i.id}`}
                            type="checkbox"
                            checked={on}
                            style={{accentColor: '#00285a', width: 15, height: 15}}
                            onChange={e => setAlso(x => (e.target.checked ? [...x, i.id] : x.filter(y => y !== i.id)))}
                          />
                          <span style={{flex: 1}}>
                            {i.kind === 'deed' ? `${i.name} - Legal Deeds & Amendments` : i.name}
                          </span>
                        </label>
                      );
                    })}
                  </div>
                </div>
              )}

              {/* Note for Marketing */}
              <div>
                <label htmlFor="r1-reject-note" style={{display: 'block', fontSize: 12.5, fontWeight: 700, color: '#0f172a', marginBottom: 6}}>
                  Note for Marketing <span style={{color: '#dc2626'}}>*</span>
                </label>
                <textarea name="rejectNote"
                  id="r1-reject-note"
                  className="r1-textarea danger"
                  value={comments || ''}
                  onChange={e => setComments(e.target.value)}
                  placeholder="Describe what needs to be fixed before re-submitting..."
                />
                <div style={{fontSize: 11.5, color: '#64748b', marginTop: 6}}>
                  Marketing fixes the marked items and submits again as round {roundNo + 1}.
                </div>
              </div>

              {canRequestDocuments && (
                <div
                  style={{
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'space-between',
                    gap: 12,
                    padding: '10px 12px',
                    borderRadius: 8,
                    background: '#f8fafc',
                    border: '1px solid #e2e8f0',
                  }}
                >
                  <div style={{fontSize: 12, color: '#475569'}}>
                    <strong style={{color: '#0f172a'}}>Is a document missing?</strong>
                    <div>Add it to the application checklist for Marketing to upload.</div>
                    {requested.length > 0 && (
                      <div style={{marginTop: 4, fontSize: 11.5, color: '#1d4ed8', fontWeight: 600}}>
                        {requested.length} additional document{requested.length === 1 ? '' : 's'} requested
                      </div>
                    )}
                  </div>
                  <button type="button" className="r1-btn-outline sm" onClick={() => setRequesting(true)}>
                    <FilePlus2 size={13} /> Request documents
                  </button>
                </div>
              )}
            </>
          ) : (
            <>
              <div className="r1-info-box">
                <div className="r1-eyebrow">WHAT HAPPENS NEXT</div>
                <ul style={{margin: '2px 0 0', paddingLeft: 18, fontSize: 13, color: '#1e293b', display: 'flex', flexDirection: 'column', gap: 5}}>
                  <li>Your approval for <strong>{scopeLabel}</strong> will be recorded immediately.</li>
                  <li>If other approvers in the same level are still pending, the workflow waits for them.</li>
                  <li>Once this level is complete, the next approval level is notified automatically.</li>
                </ul>
              </div>
              <div>
                <label htmlFor="r1-approve-note" style={{display: 'block', fontSize: 12.5, fontWeight: 700, color: '#0f172a', marginBottom: 6}}>
                  Note <span style={{fontWeight: 500, color: '#64748b'}}>(optional)</span>
                </label>
                <textarea name="approveNote"
                  id="r1-approve-note"
                  className="r1-textarea"
                  value={comments || ''}
                  onChange={e => setComments(e.target.value)}
                  placeholder="e.g. All documents and figures verified."
                />
              </div>
            </>
          )}

          {gaps.length > 0 ? (
            <GapList gaps={gaps} onOpen={openGap} />
          ) : error ? (
            <div
              style={{
                padding: '10px 12px',
                borderRadius: 8,
                background: '#fef2f2',
                border: '1px solid #fecaca',
                color: '#dc2626',
                fontSize: 12.5,
                fontWeight: 600,
              }}
            >
              {error}
            </div>
          ) : null}
        </div>

        <div className="r1-modal-foot">
          <button type="button" className="r1-btn-outline" onClick={close} disabled={busy}>
            Cancel
          </button>
          <button
            type="button"
            className={reject ? 'r1-btn-reject-solid' : 'r1-btn-approve'}
            disabled={!canConfirm}
            onClick={confirm}
          >
            {busy ? <Loader2 size={14} className="spin" /> : reject ? <X size={14} strokeWidth={2.5} /> : <Check size={14} strokeWidth={2.5} />}
            {reject ? (activeRound?.scope === 'STAGE' ? 'Reject stage' : 'Reject') : 'Approve'}
          </button>
        </div>
      </Modal>

      {requesting && <ChecklistCustomizeDialog application={a} onChange={onChange} notify={notify} onClose={() => setRequesting(false)} />}
    </>
  );
}

export function SubmitStageDialog() {
  const {a, onChange, notify, busy, setBusy, setError, submitStageCode, setSubmitStageCode, comments, setComments, setActiveStage, setTab, missingByStage} = useWorkspace();
  const [gaps, setGaps] = useState<Gap[]>([]);
  const [modalError, setModalError] = useState('');
  const [checking, setChecking] = useState(false);
  const [checkTick, setCheckTick] = useState(0);
  /** A Document Comparison that is not up to date with the form: the submit is refused until a newly signed document is uploaded. */
  const [notices, setNotices] = useState<{label: string; detail: string}[]>([]);

  useEffect(() => {
    if (!submitStageCode) return;
    setComments('');
    setError('');
  }, [submitStageCode, a.id]);

  useEffect(() => {
    if (!submitStageCode) return;
    setModalError('');
    const cached = Array.isArray(missingByStage?.[submitStageCode]) ? missingByStage[submitStageCode] : [];
    setGaps(cached);
    setNotices([]);
    let alive = true;
    setChecking(true);
    api(`/applications/${a.id}/stages/${encodeURIComponent(submitStageCode)}/check`)
      .then((r: any) => {
        if (!alive) return;
        const list: Gap[] = Array.isArray(r?.missing) ? r.missing : [];
        setGaps(list);
        setNotices(Array.isArray(r?.notices) ? r.notices : []);
      })
      .catch((e: any) => {
        if (!alive) return;
        setGaps([]);
        setModalError(e?.message || 'Could not verify stage readiness. Please try again.');
      })
      .finally(() => alive && setChecking(false));
    return () => {
      alive = false;
    };
  }, [submitStageCode, a.id, checkTick]);

  if (!submitStageCode) return null;

  const stage = (a.stageProgress || []).find((s: any) => s.stage === submitStageCode);
  const stageTitle = formatStageTitle(stage?.name ?? 'Stage');
  const stageShortName = stage?.name ?? 'Stage';

  const stageRound = (a.approval?.current || []).find((c: any) => c.scope === 'STAGE' && c.stageCode === submitStageCode);
  const stageLayers = stageRound?.steps?.length ? layersOf(stageRound.steps) : [];
  const levelsSummary = stageLayers.length
    ? stageLayers.map((layer, idx) => `Level ${idx + 1}: ${layer.map(whoOf).join(' & ')}`).join('; ') + '.'
    : 'Approvers are notified according to the configured stage workflow.';

  const close = () => {
    if (busy) return;
    setGaps([]);
    setModalError('');
    setSubmitStageCode(null);
    setComments('');
  };

  const openGap = (gap: Gap) => {
    const place = GAP_PLACE[gap.target];
    if (!place) return;
    close();
    if (place.stage) setActiveStage(place.stage);
    setTab(place.tab);
  };

  const confirm = async () => {
    setBusy(true);
    setError('');
    setModalError('');
    setGaps([]);
    try {
      const remarks = (comments || '').trim() || undefined;
      await api(`/applications/${a.id}/stages/${encodeURIComponent(submitStageCode)}/submit`, 'POST', {remarks});
      onChange(await api(`/applications/${a.id}`));
      setSubmitStageCode(null);
      setComments('');
      notify(`${stageShortName} submitted for approval`);
    } catch (e: any) {
      setModalError(e.message);
      setGaps(Array.isArray(e.missing) ? e.missing : []);
    } finally {
      setBusy(false);
    }
  };

  const modalGaps = gaps.filter(
    g => g.target === 'FAP_FORM' || g.target === 'PRE_ANALYSIS' || g.target === 'LEGAL',
  );
  const hasAnyGaps = gaps.length > 0;
  // a comparison that is not up to date has its own message: the general line is only for other missing documents (known once the check answered)
  const hasOnlyDocGaps = !checking && modalGaps.length === 0 && gaps.some(g => !notices.some(n => n.label === g.label));

  return (
    <Modal
      title={`Submit ${stageTitle} for approval?`}
      onClose={close}
      busy={busy}
      hideHeader
      bare
      backdropClassName="r1-modal-backdrop"
      className="r1-modal"
    >
      <div className="r1-modal-head">
          <div>
            <h3>Submit {stageTitle} for approval?</h3>
            <p>
              {a.customer?.companyName || 'Application'} ({a.applicationNumber || a.id})
            </p>
          </div>
          <button type="button" className="r1-icon-btn" onClick={close} disabled={busy} aria-label="Close">
            <X size={18} />
          </button>
        </div>

        <div className="r1-modal-body">
          <div className="r1-info-box">
            <div className="r1-eyebrow">WHAT HAPPENS NEXT</div>
            <ul style={{margin: '2px 0 0', paddingLeft: 18, fontSize: 13, color: '#1e293b', display: 'flex', flexDirection: 'column', gap: 5}}>
              <li>{stageTitle} is locked, no more edits while it is reviewed.</li>
              <li>{levelsSummary}</li>
              <li>You will be notified when it is approved or rejected.</li>
            </ul>
          </div>

          <div>
            <label htmlFor="r1-submit-note" style={{display: 'block', fontSize: 12.5, fontWeight: 700, color: '#0f172a', marginBottom: 6}}>
              Note to approvers <span style={{fontWeight: 500, color: '#64748b'}}>(optional)</span>
            </label>
            <textarea name="submitNote"
              id="r1-submit-note"
              className="r1-textarea"
              value={comments || ''}
              onChange={e => setComments(e.target.value)}
              placeholder="e.g. Deed amendment will follow next week"
            />
          </div>

          {notices.map(n => (
            <div key={n.label} role="alert" style={{padding: '10px 12px', borderRadius: 8, background: '#fef2f2', border: '1px solid #fecaca', fontSize: 12.5, color: '#991b1b'}}>
              <strong>{n.label} is not up to date.</strong> {n.detail}
            </div>
          ))}

          {modalGaps.length > 0 ? (
            <GapList
              gaps={modalGaps}
              onOpen={openGap}
              maxHeight={220}
              stageName={stageShortName}
              groupNames={{
                FAP_FORM: 'Columns in FAP Form',
                PRE_ANALYSIS: 'Columns in Pre-analysis Form',
                LEGAL: 'Legal Deeds',
              }}
            />
          ) : modalError ? (
            <div
              role="alert"
              style={{
                padding: '10px 12px',
                borderRadius: 8,
                background: '#fef2f2',
                border: '1px solid #fecaca',
                color: '#dc2626',
                fontSize: 12.5,
                fontWeight: 600,
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'space-between',
                gap: 10,
              }}
            >
              <span>{modalError}</span>
              <button
                type="button"
                className="r1-btn-outline"
                style={{padding: '4px 10px', fontSize: 12, flexShrink: 0}}
                disabled={checking || busy}
                onClick={() => setCheckTick(t => t + 1)}
              >
                Retry
              </button>
            </div>
          ) : hasOnlyDocGaps ? (
            <div
              style={{
                padding: '10px 12px',
                borderRadius: 8,
                background: '#fef2f2',
                border: '1px solid #fecaca',
                color: '#991b1b',
                fontSize: 12.5,
                fontWeight: 600,
              }}
            >
              Please complete all required Documents on the Submit tab before submitting.
            </div>
          ) : null}
        </div>

        <div className="r1-modal-foot">
          <button type="button" className="r1-btn-outline" onClick={close} disabled={busy}>
            Cancel
          </button>
          <button
            type="button"
            className="r1-btn-navy"
            disabled={busy || checking || hasAnyGaps || !!modalError}
            title={modalError ? 'Stage readiness check failed' : hasAnyGaps ? 'Complete the missing items first' : undefined}
            onClick={confirm}
          >
            {(busy || checking) && <Loader2 size={14} className="spin" />}
            Submit {stageTitle}
          </button>
        </div>
    </Modal>
  );
}
