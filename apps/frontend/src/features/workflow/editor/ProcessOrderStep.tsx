/** Step 2 (A2–A4, B1): Process order — steps, stages, parallel/sequential order, and step approvers. */
import {ArrowDown, CheckCircle2, GripHorizontal, Plus} from 'lucide-react';
import {Fragment, useState} from 'react';
import type {Catalog, Definition, Group, Stage} from '../api';
import {placeGroup, placementOptions, removePart, stepsOf, tempKey} from '../definition-ops';
import {
  approvalOf,
  approvalSummary,
  formName,
  groupIsApproved,
  groupTeams,
  stagesOf,
  stepColor,
  teamName,
  type ApprovalTarget,
} from '../model';
import {Menu, type MenuItem} from '../ui';

export function ProcessOrderStep({
  def,
  catalog,
  canEdit,
  onChange,
  onPickApproval,
}: {
  def: Definition;
  catalog: Catalog;
  canEdit: boolean;
  onChange: (next: Definition) => void;
  onPickApproval: (target: ApprovalTarget, title: string, subtitle: string) => void;
}) {
  const steps = stepsOf(def);

  // Inline "New step" form state
  const [addingStep, setAddingStep] = useState(false);
  const [newStepName, setNewStepName] = useState('');
  const [newStepTeam, setNewStepTeam] = useState(catalog.departments[0]?.code ?? '');
  const [newStepForm, setNewStepForm] = useState(catalog.forms[0]?.code ?? '');
  const [newStepStageName, setNewStepStageName] = useState(catalog.forms[0]?.name ?? '');

  // Inline "New stage" form state (keyed by groupKey)
  const [addingStageFor, setAddingStageFor] = useState<string | null>(null);
  const [newStageForm, setNewStageForm] = useState('');
  const [newStageName, setNewStageName] = useState('');
  const [newStageTeam, setNewStageTeam] = useState('');

  // Inline rename of a group
  const [renamingKey, setRenamingKey] = useState<string | null>(null);
  const [renameValue, setRenameValue] = useState('');

  function openNewStep() {
    const firstForm = catalog.forms[0];
    setNewStepName('');
    setNewStepTeam(catalog.departments[0]?.code ?? '');
    setNewStepForm(firstForm?.code ?? '');
    setNewStepStageName(firstForm?.name ?? '');
    setAddingStep(true);
  }

  function submitNewStep() {
    const gName = newStepName.trim();
    const sName = newStepStageName.trim();
    if (!gName || !sName) return;
    const gKey = tempKey('grp');
    const sKey = tempKey('stg');
    const nextOrder = steps.length ? Math.max(...def.groups.map(g => g.order)) + 1 : 1;
    const group: Group = {key: gKey, name: gName, order: nextOrder};
    const stage: Stage = {
      key: sKey,
      groupKey: gKey,
      name: sName,
      departmentCode: newStepTeam || null,
      formCode: newStepForm || null,
      order: 1,
    };
    onChange({...def, groups: [...def.groups, group], stages: [...def.stages, stage]});
    setAddingStep(false);
  }

  function openNewStage(groupKey: string) {
    const existing = stagesOf(def, groupKey);
    const usedForms = new Set(existing.map(s => s.formCode).filter(Boolean));
    const pick = catalog.forms.find(f => !usedForms.has(f.code)) ?? catalog.forms[0];
    const defaultTeam = existing[0]?.departmentCode ?? catalog.departments[0]?.code ?? '';
    setNewStageForm(pick?.code ?? '');
    setNewStageName(pick?.name ?? '');
    setNewStageTeam(defaultTeam);
    setAddingStageFor(groupKey);
  }

  function submitNewStage(groupKey: string) {
    const sName = newStageName.trim();
    if (!sName) return;
    const existing = stagesOf(def, groupKey);
    const allParallel = existing.length <= 1 || existing.every(s => s.order === existing[0].order);
    const order = allParallel ? (existing[0]?.order ?? 1) : Math.max(...existing.map(s => s.order)) + 1;
    const stage: Stage = {
      key: tempKey('stg'),
      groupKey,
      name: sName,
      departmentCode: newStageTeam || null,
      formCode: newStageForm || null,
      order,
    };
    onChange({...def, stages: [...def.stages, stage]});
    setAddingStageFor(null);
  }

  function toggleStageParallel(groupKey: string) {
    const existing = stagesOf(def, groupKey);
    if (existing.length < 2) return;
    const isParallel = existing.every(s => s.order === existing[0].order);
    const orderByKey = new Map<string, number>();
    existing.forEach((s, i) => orderByKey.set(s.key, isParallel ? i + 1 : 1));
    onChange({
      ...def,
      stages: def.stages.map(s => (orderByKey.has(s.key) ? {...s, order: orderByKey.get(s.key)!} : s)),
    });
  }

  function commitRename(groupKey: string) {
    const trimmed = renameValue.trim();
    if (trimmed) {
      onChange({...def, groups: def.groups.map(g => (g.key === groupKey ? {...g, name: trimmed} : g))});
    }
    setRenamingKey(null);
  }

  return (
    <div className="wfm-step-col">
      <div className="wfm-section-lead">
        <h2>Who works on the application, and in what order?</h2>
        <p>Each step is done by one team. The next step starts when the step before it is approved.</p>
      </div>

      {steps.length === 0 && !addingStep && (
        <button type="button" className="wfm-build-box" disabled={!canEdit} onClick={openNewStep}>
          <span className="wfm-build-plus" aria-hidden>
            <Plus size={20} />
          </span>
          <strong>Build it yourself</strong>
          <span>Start with step 1, for example “Marketing prepares the application”</span>
        </button>
      )}

      {steps.map((step, si) => (
        <Fragment key={step.order}>
          {si > 0 && (
            <div className="wfm-step-arrow" aria-hidden>
              <ArrowDown size={16} />
            </div>
          )}

          <div className={step.groups.length > 1 ? 'wfm-parallel-wrap' : ''}>
            {step.groups.length > 1 && <div className="wfm-parallel-label">Step {si + 1} - These run at the same time</div>}
            {step.groups.map(g => {
              const stages = stagesOf(def, g.key);
              const teams = groupTeams(def, catalog, g.key);
              const allParallel = stages.length > 1 && stages.every(s => s.order === stages[0].order);
              const groupAp = approvalOf(def, {scope: 'GROUP', groupKey: g.key});
              const stageAps = stages
                .map(s => approvalOf(def, {scope: 'STAGE', stageKey: s.key}))
                .filter((a): a is NonNullable<typeof a> => !!a);
              const hasApproval = groupIsApproved(def, g.key);

              const moves = placementOptions(def.groups, g.key);
              const menuItems: MenuItem[] = [];
              if (canEdit) {
                for (const m of moves) {
                  menuItems.push({
                    label: m.group === 'together' ? `Run with ${m.label}` : m.label,
                    onClick: () => onChange(placeGroup(def, g.key, m.to)),
                  });
                }
                menuItems.push({
                  label: 'Delete step',
                  tone: 'danger',
                  onClick: () => onChange(removePart(def, 'group', g.key)),
                });
              }

              return (
                <section key={g.key} className="wfm-step-card">
                  <header className="wfm-step-card-head">
                    <span className="wfm-step-num" style={{background: stepColor(si)}}>
                      {si + 1}
                    </span>
                    <div className="wfm-step-title">
                      {renamingKey === g.key ? (
                        <div className="wfm-inline-rename">
                          <input
                            value={renameValue}
                            autoFocus
                            maxLength={150}
                            onChange={e => setRenameValue(e.target.value)}
                            onKeyDown={e => {
                              if (e.key === 'Enter') commitRename(g.key);
                              if (e.key === 'Escape') setRenamingKey(null);
                            }}
                          />
                          <button type="button" className="wfm-btn primary sm" onClick={() => commitRename(g.key)}>
                            Save
                          </button>
                          <button type="button" className="wfm-btn secondary sm" onClick={() => setRenamingKey(null)}>
                            Cancel
                          </button>
                        </div>
                      ) : (
                        <>
                          <h3>{g.name}</h3>
                          <p>{teams ? `Done by ${teams}` : 'No team assigned yet'}</p>
                        </>
                      )}
                    </div>
                    {canEdit && renamingKey !== g.key && (
                      <div className="wfm-step-head-actions">
                        <button
                          type="button"
                          className="wfm-link"
                          onClick={() => {
                            setRenamingKey(g.key);
                            setRenameValue(g.name);
                          }}
                        >
                          Rename
                        </button>
                        <Menu items={menuItems} label={`Actions for ${g.name}`} />
                      </div>
                    )}
                  </header>

                  {stages.length > 1 && (
                    <div className="wfm-order-note">
                      <span>{allParallel ? 'All forms can be filled at the same time' : 'Forms are filled one after another'}</span>
                      {canEdit && (
                        <>
                          <span> - </span>
                          <button type="button" className="wfm-link" onClick={() => toggleStageParallel(g.key)}>
                            Change
                          </button>
                        </>
                      )}
                    </div>
                  )}

                  <div className="wfm-stage-list">
                    {stages.map(st => (
                      <div key={st.key} className="wfm-stage-row">
                        <GripHorizontal size={15} className="wfm-stage-grip" aria-hidden />
                        <div className="wfm-stage-row-copy">
                          <strong>{st.name}</strong>
                          <span>
                            {st.formCode ? formName(catalog, st.formCode) : 'No form'}
                            {st.departmentCode ? ` - ${teamName(catalog, st.departmentCode)}` : ''}
                          </span>
                        </div>
                        {canEdit && (
                          <button
                            type="button"
                            className="wfm-stage-remove"
                            onClick={() => onChange(removePart(def, 'stage', st.key))}
                          >
                            Remove
                          </button>
                        )}
                      </div>
                    ))}
                  </div>

                  {addingStageFor === g.key ? (
                    <div className="wfm-inline-form">
                      <h4>New stage</h4>
                      <div className="wfm-inline-grid">
                        <label>
                          <span>What is filled in?</span>
                          <select
                            value={newStageForm}
                            onChange={e => {
                              const code = e.target.value;
                              setNewStageForm(code);
                              const f = catalog.forms.find(x => x.code === code);
                              if (f) setNewStageName(f.name);
                            }}
                          >
                            {catalog.forms.map(f => (
                              <option key={f.code} value={f.code}>
                                {f.name}
                              </option>
                            ))}
                            <option value="">No form (documents only)</option>
                          </select>
                        </label>
                        <label>
                          <span>Stage name</span>
                          <input
                            value={newStageName}
                            maxLength={150}
                            placeholder="e.g. Pre-analysis"
                            onChange={e => setNewStageName(e.target.value)}
                          />
                        </label>
                      </div>
                      <div className="wfm-inline-subrow">
                        <label className="wfm-inline-team">
                          <span>Team</span>
                          <select value={newStageTeam} onChange={e => setNewStageTeam(e.target.value)}>
                            {catalog.departments.map(d => (
                              <option key={d.code} value={d.code}>
                                {d.name}
                              </option>
                            ))}
                          </select>
                        </label>
                        <div className="wfm-inline-btns">
                          <button type="button" className="wfm-btn secondary sm" onClick={() => setAddingStageFor(null)}>
                            Cancel
                          </button>
                          <button
                            type="button"
                            className="wfm-btn primary sm"
                            disabled={!newStageName.trim()}
                            onClick={() => submitNewStage(g.key)}
                          >
                            Add stage
                          </button>
                        </div>
                      </div>
                    </div>
                  ) : (
                    canEdit && (
                      <button type="button" className="wfm-add-inline" onClick={() => openNewStage(g.key)}>
                        + Add another form to this step
                      </button>
                    )
                  )}

                  <footer className={`wfm-step-approval ${hasApproval ? 'ok' : 'warn'}`}>
                    <span className="wfm-step-ap-icon" aria-hidden>
                      <CheckCircle2 size={16} />
                    </span>
                    <div className="wfm-step-ap-text">
                      {groupAp ? (
                        <>Then approved by {approvalSummary(catalog, groupAp.approvalCode)}</>
                      ) : stageAps.length > 0 ? (
                        <>Approved per stage ({stageAps.map(a => approvalSummary(catalog, a.approvalCode)).join(', ')})</>
                      ) : (
                        <>Who approves this step?</>
                      )}
                    </div>
                    {canEdit && (
                      <button
                        type="button"
                        className="wfm-link"
                        onClick={() =>
                          onPickApproval(
                            {scope: 'GROUP', groupKey: g.key},
                            `Who approves step ${si + 1}?`,
                            `Choose the Master Approval for "${g.name}". The next step starts after it is approved.`,
                          )
                        }
                      >
                        {groupAp ? 'Change' : '+ Choose approvers'}
                      </button>
                    )}
                  </footer>
                </section>
              );
            })}
          </div>
        </Fragment>
      ))}

      {addingStep && (
        <section className="wfm-step-card new-step">
          <div className="wfm-inline-form plain">
            <h4>Step {steps.length + 1}</h4>
            <div className="wfm-inline-grid">
              <label>
                <span>Step name</span>
                <input
                  value={newStepName}
                  autoFocus
                  maxLength={150}
                  placeholder="e.g. Marketing prepares the application"
                  onChange={e => setNewStepName(e.target.value)}
                />
              </label>
              <label>
                <span>Team</span>
                <select value={newStepTeam} onChange={e => setNewStepTeam(e.target.value)}>
                  {catalog.departments.map(d => (
                    <option key={d.code} value={d.code}>
                      {d.name}
                    </option>
                  ))}
                </select>
              </label>
              <label>
                <span>First form</span>
                <select
                  value={newStepForm}
                  onChange={e => {
                    const code = e.target.value;
                    setNewStepForm(code);
                    const f = catalog.forms.find(x => x.code === code);
                    if (f) setNewStepStageName(f.name);
                  }}
                >
                  {catalog.forms.map(f => (
                    <option key={f.code} value={f.code}>
                      {f.name}
                    </option>
                  ))}
                  <option value="">No form (documents only)</option>
                </select>
              </label>
              <label>
                <span>Stage name</span>
                <input
                  value={newStepStageName}
                  maxLength={150}
                  placeholder="e.g. FAP Stage"
                  onChange={e => setNewStepStageName(e.target.value)}
                />
              </label>
            </div>
            <div className="wfm-inline-btns right">
              <button type="button" className="wfm-btn secondary sm" onClick={() => setAddingStep(false)}>
                Cancel
              </button>
              <button
                type="button"
                className="wfm-btn primary sm"
                disabled={!newStepName.trim() || !newStepStageName.trim()}
                onClick={submitNewStep}
              >
                Add step {steps.length + 1}
              </button>
            </div>
          </div>
        </section>
      )}

      {steps.length > 0 && !addingStep && canEdit && (
        <button type="button" className="wfm-add-step-btn" onClick={openNewStep}>
          <Plus size={16} />
          Add step {steps.length + 1}
        </button>
      )}
    </div>
  );
}
