/** 4-step workflow wizard for creating a new workflow (A1–A10) and editing an existing one (B1). */
import {refreshMandatoryRules} from '@/shared/master-data';
import {toCode} from '@liugong/shared';
import {Check, ChevronRight} from 'lucide-react';
import {Fragment, useEffect, useMemo, useState} from 'react';
import {workflowApi, type Catalog, type WorkflowHeader} from '../api';
import {
  approvalOf,
  changeCount,
  checkWorkflow,
  documentsOf,
  emptyDraft,
  orderedStages,
  plural,
  requiredCount,
  setApproval,
  stageDone,
  type ApprovalTarget,
  type Draft,
} from '../model';
import {ApproverModal} from './ApproverModal';
import {ProcessOrderStep} from './ProcessOrderStep';
import {ReviewStep} from './ReviewStep';
import {StageSetupStep} from './StageSetupStep';
import {WizardSidebar} from './WizardSidebar';

type StepNum = 1 | 2 | 3 | 4;
const STEP_LABELS: {num: StepNum; label: string}[] = [
  {num: 1, label: 'Name'},
  {num: 2, label: 'Process order'},
  {num: 3, label: 'Set up each stage'},
  {num: 4, label: 'Review & activate'},
];

export function WorkflowWizard({
  workflowId,
  workflows,
  catalog,
  canEdit,
  notify,
  onExit,
}: {
  workflowId: string | null;
  workflows: WorkflowHeader[];
  catalog: Catalog;
  canEdit: boolean;
  notify: (msg: string) => void;
  onExit: (info?: {activatedName?: string}) => Promise<void> | void;
}) {
  const isNew = workflowId === null;
  const [loading, setLoading] = useState(!isNew);
  const [saving, setSaving] = useState(false);

  const [header, setHeader] = useState<WorkflowHeader | null>(null);
  const [saved, setSaved] = useState<Draft>(emptyDraft);
  const [draft, setDraft] = useState<Draft>(emptyDraft);

  // Step 1 "How do you want to start?" (only for new workflows)
  const [startMode, setStartMode] = useState<'scratch' | 'copy'>('scratch');
  const [copySourceId, setCopySourceId] = useState<string>(workflows[0]?.id ?? '');
  const [copying, setCopying] = useState(false);

  // Current wizard step & selected stage on step 3
  const [step, setStep] = useState<StepNum>(isNew ? 1 : 2);
  const [maxStep, setMaxStep] = useState<StepNum>(isNew ? 1 : 4);
  const [selectedStageKey, setSelectedStageKey] = useState<string | null>(null);

  // Step 4 choice for new / inactive workflows
  const [activateNow, setActivateNow] = useState(true);

  // Approver modal target
  const [approverModal, setApproverModal] = useState<{target: ApprovalTarget; title: string; subtitle: string} | null>(null);

  useEffect(() => {
    if (!workflowId) return;
    let live = true;
    setLoading(true);
    workflowApi
      .get(workflowId)
      .then(res => {
        if (!live) return;
        const d: Draft = {
          name: res.workflow.name,
          description: res.workflow.description ?? '',
          def: res.definition,
        };
        setHeader(res.workflow);
        setSaved(d);
        setDraft(d);
        setActivateNow(!res.workflow.isActive);
      })
      .catch(e => {
        notify(e instanceof Error ? e.message : 'Could not load workflow');
        void onExit();
      })
      .finally(() => live && setLoading(false));
    return () => {
      live = false;
    };
  }, [workflowId, notify, onExit]);

  const activeWorkflow = useMemo(
    () => workflows.find(w => w.isActive && w.id !== workflowId) ?? null,
    [workflows, workflowId],
  );
  const dirtyCount = useMemo(() => (isNew ? 0 : changeCount(saved, draft)), [isNew, saved, draft]);
  const {blocking, warnings} = useMemo(() => checkWorkflow(draft.name, draft.def), [draft.name, draft.def]);
  const allStages = useMemo(() => orderedStages(draft.def), [draft.def]);

  async function applyCopySource(id: string) {
    setCopySourceId(id);
    if (!id) return;
    setCopying(true);
    try {
      const res = await workflowApi.get(id);
      setDraft(prev => ({
        ...prev,
        description: prev.description || (res.workflow.description ?? ''),
        def: res.definition,
      }));
    } catch (e) {
      notify(e instanceof Error ? e.message : 'Could not load workflow to copy');
    } finally {
      setCopying(false);
    }
  }

  function goToStep(next: StepNum, stageKey?: string) {
    setStep(next);
    if (next > maxStep) setMaxStep(next);
    if (stageKey) setSelectedStageKey(stageKey);
    else if (next === 3 && !selectedStageKey && allStages[0]) setSelectedStageKey(allStages[0].stage.key);
  }

  async function saveNew(andActivate: boolean) {
    if (!draft.name.trim()) {
      notify('Give the workflow a name first.');
      goToStep(1);
      return;
    }
    if (andActivate && blocking.length > 0) {
      notify(blocking[0].message);
      return;
    }
    setSaving(true);
    try {
      const created = await workflowApi.create({
        name: draft.name.trim(),
        description: draft.description.trim() || null,
        definition: draft.def,
      });
      if (andActivate) {
        await workflowApi.activate(created.workflow.id);
        await refreshMandatoryRules();
        await onExit({activatedName: created.workflow.name});
      } else {
        notify(`Saved "${created.workflow.name}" as Not active`);
        await onExit();
      }
    } catch (e) {
      notify(e instanceof Error ? e.message : 'Could not save workflow');
    } finally {
      setSaving(false);
    }
  }

  async function saveExisting(andActivate = false) {
    if (!workflowId) return;
    if (!draft.name.trim()) {
      notify('Give the workflow a name first.');
      goToStep(1);
      return;
    }
    if (andActivate && blocking.length > 0) {
      notify(blocking[0].message);
      return;
    }
    setSaving(true);
    try {
      const updated = await workflowApi.save(workflowId, {
        ...draft.def,
        name: draft.name.trim(),
        description: draft.description.trim() || null,
      });
      if (andActivate && !updated.workflow.isActive) {
        await workflowApi.activate(workflowId);
        await refreshMandatoryRules();
        await onExit({activatedName: updated.workflow.name});
        return;
      }
      await refreshMandatoryRules();
      const fresh: Draft = {
        name: updated.workflow.name,
        description: updated.workflow.description ?? '',
        def: updated.definition,
      };
      setHeader(updated.workflow);
      setSaved(fresh);
      setDraft(fresh);
      notify(`Saved as v${updated.workflow.freezeVersion ?? ''}`);
    } catch (e) {
      notify(e instanceof Error ? e.message : 'Could not save changes');
    } finally {
      setSaving(false);
    }
  }

  async function handleSaveAndExit() {
    if (!canEdit) return void onExit();
    if (isNew) {
      if (!draft.name.trim() && draft.def.groups.length === 0) return void onExit();
      return void saveNew(false);
    }
    if (dirtyCount > 0) {
      await saveExisting(false);
    }
    await onExit();
  }

  if (loading) {
    return (
      <div className="wfm wfm-shell">
        <div className="loading-strip" />
      </div>
    );
  }

  const nextVersion = (header?.freezeVersion ?? 0) + 1;
  const codePreview = toCode(draft.name) || '—';
  const isEditingActive = !!header?.isActive;

  // Step 3 stage navigation helpers
  const activeStageIdx = Math.max(
    0,
    allStages.findIndex(x => x.stage.key === selectedStageKey),
  );
  const currentStage = allStages[activeStageIdx]?.stage ?? null;
  const nextStage = allStages[activeStageIdx + 1]?.stage ?? null;
  const stageQuestionsAnswered = currentStage
    ? Number(requiredCount(draft.def, currentStage.key) > 0) +
      Number(documentsOf(draft.def, currentStage.key).length > 0) +
      Number(!!approvalOf(draft.def, {scope: 'STAGE', stageKey: currentStage.key}))
    : 0;
  const remainingStages = allStages.filter(x => !stageDone(draft.def, x.stage.key)).length;

  return (
    <div className="wfm wfm-shell wfm-wizard">
      {/* Top breadcrumb & header */}
      <div className="wfm-crumb">
        <button type="button" className="wfm-crumb-link" onClick={() => void onExit()}>
          Workflow
        </button>
        <ChevronRight size={14} aria-hidden />
        <span>{draft.name.trim() || 'Create workflow'}</span>
      </div>

      <header className="wfm-head">
        <div>
          <h1>{draft.name.trim() || 'Create workflow'}</h1>
          <p>
            {isNew
              ? 'New workflow · draft'
              : `${header?.isActive ? 'Active' : 'Not active'}${header?.freezeVersion != null ? ` · v${header.freezeVersion}` : ''}${
                  header?.applications ? ` · ${plural(header.applications, 'application')} running` : ''
                }`}
          </p>
        </div>
        <button type="button" className="wfm-link bold" disabled={saving} onClick={() => void handleSaveAndExit()}>
          {canEdit ? 'Save & exit' : 'Back to list'}
        </button>
      </header>

      {/* 4-step stepper bar */}
      <nav className="wfm-stepper" aria-label="Workflow steps">
        {STEP_LABELS.map((s, idx) => {
          const isCurrent = step === s.num;
          const isDone = !isNew ? !isCurrent : s.num < step;
          const canClick = !isNew || s.num <= maxStep || (s.num === 2 && !!draft.name.trim());
          return (
            <Fragment key={s.num}>
              {idx > 0 && <span className={`wfm-stepper-line ${s.num <= step || !isNew ? 'done' : ''}`} aria-hidden />}
              <button
                type="button"
                className={`wfm-stepper-item ${isCurrent ? 'current' : isDone ? 'done' : ''}`}
                disabled={!canClick}
                onClick={() => goToStep(s.num)}
              >
                <span className="wfm-stepper-circle" aria-hidden>
                  {isDone ? <Check size={14} strokeWidth={3} /> : s.num}
                </span>
                <span>{s.label}</span>
              </button>
            </Fragment>
          );
        })}
      </nav>

      {/* B1 banner when editing an active workflow */}
      {isEditingActive && (
        <div className="wfm-active-edit-banner">
          You’re editing an active workflow. Changes are saved as v{nextVersion} and only apply to new applications.
        </div>
      )}

      {/* Main content area */}
      {step === 3 ? (
        <StageSetupStep
          def={draft.def}
          catalog={catalog}
          canEdit={canEdit}
          selectedStageKey={currentStage?.key ?? null}
          onSelectStage={setSelectedStageKey}
          onChange={def => setDraft(prev => ({...prev, def}))}
          onPickApproval={(target, title, subtitle) => setApproverModal({target, title, subtitle})}
        />
      ) : (
        <div className="wfm-two-col">
          <div className="wfm-main-col">
            {step === 1 && (
              <section className="wfm-card">
                <div className="wfm-card-head">
                  <h2>Let’s start with a name</h2>
                  <p>You can change everything later.</p>
                </div>

                <label className="wfm-field">
                  <span>Workflow name</span>
                  <input
                    value={draft.name}
                    autoFocus={isNew}
                    disabled={!canEdit}
                    maxLength={150}
                    placeholder="e.g. Alur Pembiayaan Truk"
                    onChange={e => setDraft(prev => ({...prev, name: e.target.value}))}
                  />
                  <small className="wfm-code-hint">Code is made for you: {codePreview}</small>
                </label>

                <label className="wfm-field">
                  <span>Description (optional)</span>
                  <textarea
                    rows={2}
                    value={draft.description}
                    disabled={!canEdit}
                    maxLength={500}
                    placeholder="Short note about when to use this workflow"
                    onChange={e => setDraft(prev => ({...prev, description: e.target.value}))}
                  />
                </label>

                {isNew && (
                  <div className="wfm-start-choice">
                    <h3>How do you want to start?</h3>
                    <div className="wfm-choice-grid">
                      <label className={`wfm-choice-card ${startMode === 'scratch' ? 'on' : ''}`}>
                        <input
                          type="radio"
                          name="start-mode"
                          checked={startMode === 'scratch'}
                          onChange={() => {
                            setStartMode('scratch');
                            setDraft(prev => ({...prev, def: emptyDraft().def}));
                          }}
                        />
                        <div>
                          <strong>Start from scratch</strong>
                          <span>Build the process step by step. Good for a new kind of financing.</span>
                        </div>
                      </label>

                      <label
                        className={`wfm-choice-card ${startMode === 'copy' ? 'on' : ''} ${workflows.length === 0 ? 'disabled' : ''}`}
                        title={workflows.length === 0 ? 'No existing workflows to copy yet' : undefined}
                      >
                        <input
                          type="radio"
                          name="start-mode"
                          disabled={workflows.length === 0}
                          checked={startMode === 'copy'}
                          onChange={() => {
                            setStartMode('copy');
                            const firstId = copySourceId || workflows[0]?.id || '';
                            if (firstId) void applyCopySource(firstId);
                          }}
                        />
                        <div>
                          <strong>Copy an existing workflow</strong>
                          <span>
                            {workflows.length === 0
                              ? 'No existing workflow yet.'
                              : 'Same process and settings. Then change only what is different.'}
                          </span>
                        </div>
                      </label>
                    </div>

                    {startMode === 'copy' && workflows.length > 0 && (
                      <label className="wfm-field wfm-mt-md">
                        <span>Copy from</span>
                        <select value={copySourceId} disabled={copying} onChange={e => void applyCopySource(e.target.value)}>
                          {workflows.map(w => (
                            <option key={w.id} value={w.id}>
                              {w.name}
                              {w.isActive ? ' (Active)' : ''}
                            </option>
                          ))}
                        </select>
                      </label>
                    )}
                  </div>
                )}

                {isNew && (
                  <div className="wfm-soft-note">
                    It stays Not active until you activate it in the last step, so nothing changes for users yet.
                  </div>
                )}
              </section>
            )}

            {step === 2 && (
              <ProcessOrderStep
                def={draft.def}
                catalog={catalog}
                canEdit={canEdit}
                onChange={def => setDraft(prev => ({...prev, def}))}
                onPickApproval={(target, title, subtitle) => setApproverModal({target, title, subtitle})}
              />
            )}

            {step === 4 && (
              <ReviewStep
                def={draft.def}
                catalog={catalog}
                blocking={blocking}
                warnings={warnings}
                showActivateChoice={!isEditingActive}
                activateNow={activateNow}
                onActivateNowChange={setActivateNow}
                onJump={(targetStep, stageKey) => goToStep(targetStep, stageKey)}
              />
            )}
          </div>

          <WizardSidebar
            name={draft.name}
            def={draft.def}
            catalog={catalog}
            step={step}
            isEditingActive={isEditingActive}
            replacingActive={activateNow && !isEditingActive ? activeWorkflow : null}
          />
        </div>
      )}

      {/* Sticky footer bar */}
      <footer className="wfm-footer">
        <div className="wfm-footer-status">
          {!isNew ? (
            dirtyCount > 0 ? (
              <span className="wfm-unsaved">{plural(dirtyCount, 'unsaved change')}</span>
            ) : (
              <span className="wfm-muted">All changes saved</span>
            )
          ) : step === 2 && draft.def.groups.length === 0 ? (
            <span className="wfm-muted">Add at least one step to continue</span>
          ) : step === 3 && currentStage ? (
            <span className="wfm-muted">
              {stageDone(draft.def, currentStage.key)
                ? `${currentStage.name} is done. ${plural(remainingStages, 'stage')} left.`
                : `${currentStage.name} · ${stageQuestionsAnswered} of 3 questions answered`}
            </span>
          ) : step === 4 && (blocking.length > 0 || warnings.length > 0) ? (
            <span className="wfm-muted">
              {blocking.length > 0
                ? `Fix ${plural(blocking.length, 'required item')} to activate`
                : `${plural(warnings.length, 'reminder')} to review`}
            </span>
          ) : null}
        </div>

        <div className="wfm-footer-actions">
          {!isNew && dirtyCount > 0 && canEdit ? (
            <>
              <button type="button" className="wfm-btn secondary" disabled={saving} onClick={() => setDraft(saved)}>
                Discard
              </button>
              <button type="button" className="wfm-btn primary" disabled={saving} onClick={() => void saveExisting(false)}>
                {saving ? 'Saving…' : `Save as v${nextVersion}`}
              </button>
            </>
          ) : (
            <>
              {step > 1 && (
                <button type="button" className="wfm-btn secondary" onClick={() => goToStep((step - 1) as StepNum)}>
                  Back
                </button>
              )}

              {step === 1 && (
                <button
                  type="button"
                  className="wfm-btn primary"
                  disabled={!draft.name.trim() || copying}
                  onClick={() => goToStep(2)}
                >
                  Continue
                  <ChevronRight size={16} />
                </button>
              )}

              {step === 2 && (
                <button
                  type="button"
                  className="wfm-btn primary"
                  disabled={draft.def.stages.length === 0}
                  onClick={() => goToStep(3)}
                >
                  Continue
                  <ChevronRight size={16} />
                </button>
              )}

              {step === 3 &&
                (nextStage ? (
                  <button type="button" className="wfm-btn primary" onClick={() => setSelectedStageKey(nextStage.key)}>
                    Next stage: {nextStage.name}
                    <ChevronRight size={16} />
                  </button>
                ) : (
                  <button type="button" className="wfm-btn primary" onClick={() => goToStep(4)}>
                    Continue
                    <ChevronRight size={16} />
                  </button>
                ))}

              {step === 4 && canEdit && (
                <button
                  type="button"
                  className="wfm-btn primary"
                  disabled={saving || (activateNow && !isEditingActive && blocking.length > 0)}
                  onClick={() => {
                    if (isNew) void saveNew(activateNow);
                    else void saveExisting(activateNow && !isEditingActive);
                  }}
                >
                  {saving
                    ? 'Saving…'
                    : isEditingActive
                      ? `Save as v${nextVersion}`
                      : activateNow
                        ? 'Activate workflow'
                        : 'Save, activate later'}
                  <ChevronRight size={16} />
                </button>
              )}
            </>
          )}
        </div>
      </footer>

      {approverModal && (
        <ApproverModal
          title={approverModal.title}
          subtitle={approverModal.subtitle}
          catalog={catalog}
          currentCode={approvalOf(draft.def, approverModal.target)?.approvalCode ?? null}
          onClose={() => setApproverModal(null)}
          onSave={code => {
            setDraft(prev => ({...prev, def: setApproval(prev.def, approverModal.target, code)}));
            setApproverModal(null);
          }}
        />
      )}
    </div>
  );
}
