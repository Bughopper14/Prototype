/** Right sidebar for Steps 1, 2 and 4: live preview ("How an application will go") and activation checklist. */
import {Check, CheckCircle2} from 'lucide-react';
import type {Catalog, Definition, WorkflowHeader} from '../api';
import {stepsOf} from '../definition-ops';
import {
  checkWorkflow,
  groupIsApproved,
  groupTeams,
  listOf,
  orderedStages,
  plural,
  stageDone,
  stagesOf,
  stepApprovalNames,
} from '../model';

export function WizardSidebar({
  name,
  def,
  catalog,
  step,
  isEditingActive,
  replacingActive,
}: {
  name: string;
  def: Definition;
  catalog: Catalog;
  step: 1 | 2 | 3 | 4;
  isEditingActive: boolean;
  replacingActive: WorkflowHeader | null;
}) {
  const steps = stepsOf(def);
  const allStages = orderedStages(def);
  const {blocking, warnings} = checkWorkflow(name, def);

  const hasName = !!name.trim();
  const hasSteps = def.groups.length > 0 && def.stages.length > 0;
  const allStagesDone = allStages.length > 0 && allStages.every(x => stageDone(def, x.stage.key));
  const missingApprovalStep = steps.findIndex(st => st.groups.some(g => !groupIsApproved(def, g.key)));
  const allApproved = steps.length > 0 && missingApprovalStep === -1;

  const checks = [
    {done: hasName, label: 'Give the workflow a name'},
    {done: hasSteps, label: 'Add at least one step'},
    {done: allStagesDone, label: 'Set up every stage'},
    {
      done: allApproved,
      label: missingApprovalStep >= 0 && steps.length > 1 ? `Choose who approves step ${missingApprovalStep + 1}` : 'Choose who approves',
    },
  ];
  const left = checks.filter(c => !c.done).length;
  const readyOnReview = step === 4 && blocking.length === 0 && warnings.length === 0;

  return (
    <aside className="wfm-side">
      <section className="wfm-side-card">
        <h3>How an application will go</h3>
        {readyOnReview ? (
          <div className="wfm-ready-row">
            <CheckCircle2 size={17} />
            <strong>Ready to activate</strong>
          </div>
        ) : steps.length === 0 ? (
          <div className="wfm-empty-flow">
            <span className="wfm-flow-dot dashed" aria-hidden />
            <span>{step === 1 ? 'Nothing yet — add the process in the next step' : 'Nothing yet'}</span>
          </div>
        ) : (
          <ol className="wfm-flow-preview">
            {steps.map(st => {
              const groups = st.groups;
              const stageNames = groups.flatMap(g => stagesOf(def, g.key).map(s => s.name));
              const teams = [...new Set(groups.map(g => groupTeams(def, catalog, g.key)).filter(Boolean))].join(' & ');
              const line = stageNames.length
                ? `${teams ? `${teams} fills ` : ''}${listOf(stageNames)}`
                : groups.map(g => g.name).join(' & ');
              const approvers = stepApprovalNames(def, catalog, groups);
              return (
                <li key={st.order}>
                  <div className="wfm-flow-row">
                    <span className="wfm-flow-dot navy" aria-hidden />
                    <strong>{line}</strong>
                  </div>
                  <div className="wfm-flow-row">
                    {approvers.length > 0 ? (
                      <>
                        <span className="wfm-flow-dot green" aria-hidden />
                        <span>{approvers.join('; ')} approve</span>
                      </>
                    ) : (
                      <>
                        <span className="wfm-flow-dot dashed" aria-hidden />
                        <span className="muted">Who approves? — not chosen yet</span>
                      </>
                    )}
                  </div>
                </li>
              );
            })}
            <li>
              <div className="wfm-flow-row done">
                <CheckCircle2 size={15} className="wfm-flow-check" aria-hidden />
                <strong>Approved</strong>
              </div>
            </li>
          </ol>
        )}
      </section>

      {!isEditingActive && (
        <section className="wfm-side-card">
          <div className="wfm-side-head">
            <h3>Before you can activate</h3>
            <span className={`wfm-side-count ${left === 0 ? 'done' : ''}`}>
              {left === 0 ? 'All done' : `${left} left`}
            </span>
          </div>
          <ul className="wfm-checklist">
            {checks.map(c => (
              <li key={c.label} className={c.done ? 'done' : ''}>
                <span className={`wfm-chk-icon ${c.done ? 'done' : ''}`} aria-hidden>
                  {c.done && <Check size={12} strokeWidth={3} />}
                </span>
                <span>{c.label}</span>
              </li>
            ))}
          </ul>
        </section>
      )}

      {step === 4 && replacingActive && (
        <section className="wfm-replace-card">
          <strong>Replaces the active workflow</strong>
          <p>
            “{replacingActive.name}” becomes Not active.{' '}
            {replacingActive.applications ? `${plural(replacingActive.applications, 'running app')} stay on it.` : 'No running apps are affected.'}
          </p>
        </section>
      )}
    </aside>
  );
}
