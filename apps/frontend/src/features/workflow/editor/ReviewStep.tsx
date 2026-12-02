/** Step 4 (A9–A10): Review & activate — missing/warning items with Fix now, full flow summary, and Activate now vs later. */
import {AlertCircle, CheckCircle2} from 'lucide-react';
import {Fragment} from 'react';
import type {Catalog, Definition} from '../api';
import {stepsOf} from '../definition-ops';
import {
  documentsOf,
  formName,
  groupTeams,
  listOf,
  plural,
  requiredCount,
  stagesOf,
  stepApprovalNames,
  stepColor,
  type Todo,
} from '../model';

export function ReviewStep({
  def,
  catalog,
  blocking,
  warnings,
  showActivateChoice,
  activateNow,
  onActivateNowChange,
  onJump,
}: {
  def: Definition;
  catalog: Catalog;
  blocking: Todo[];
  warnings: Todo[];
  showActivateChoice: boolean;
  activateNow: boolean;
  onActivateNowChange: (now: boolean) => void;
  onJump: (step: 1 | 2 | 3, stageKey?: string) => void;
}) {
  const steps = stepsOf(def);
  const allTodos = [...blocking.map(t => ({...t, hard: true})), ...warnings.map(t => ({...t, hard: false}))];

  return (
    <div className="wfm-review-col">
      {/* A9: Missing items / warnings with "Fix now" */}
      {allTodos.length > 0 && (
        <section className="wfm-card">
          <h2>Almost there — {plural(allTodos.length, 'thing')} to check</h2>
          <p className="wfm-sub">
            {blocking.length > 0
              ? 'Fix the required items before activating. Click any item to go straight there.'
              : 'These are recommendations — you can fix them now or still activate as is.'}
          </p>
          <ul className="wfm-todo-list">
            {allTodos.map((t, idx) => (
              <li key={idx} className={`wfm-todo-item ${t.hard ? 'hard' : 'warn'}`}>
                <AlertCircle size={18} aria-hidden />
                <div>
                  <strong>{t.message}</strong>
                  <span>{t.crumb}</span>
                </div>
                <button type="button" className="wfm-btn secondary sm" onClick={() => onJump(t.step, t.stageKey)}>
                  Fix now
                </button>
              </li>
            ))}
          </ul>
        </section>
      )}

      {/* A10: Check your workflow */}
      <section className="wfm-card">
        <h2>Check your workflow</h2>
        <p className="wfm-sub">This is exactly what will happen to a new application.</p>

        <ol className="wfm-review-flow">
          {steps.map((st, si) => {
            const team = listOf([...new Set(st.groups.map(g => groupTeams(def, catalog, g.key)).filter(Boolean))]);
            const stages = st.groups.flatMap(g => stagesOf(def, g.key));
            const allParallel = stages.length > 1 && stages.every(s => s.order === stages[0].order);
            const formLabels = stages.map(s => (s.formCode ? `the ${formName(catalog, s.formCode)}` : s.name));
            const reqFields = stages.reduce((sum, s) => sum + requiredCount(def, s.key), 0);
            const docsCount = stages.reduce((sum, s) => sum + documentsOf(def, s.key).length, 0);
            const stats = [
              allParallel ? 'At the same time' : stages.length > 1 ? 'One after another' : null,
              reqFields > 0 ? plural(reqFields, 'required field') : null,
              docsCount > 0 ? plural(docsCount, 'document') : null,
            ]
              .filter(Boolean)
              .join(' - ');
            const approvals = stepApprovalNames(def, catalog, st.groups);

            return (
              <Fragment key={`${st.order}-${si}`}>
                <li className="wfm-review-step">
                  <span className="wfm-step-num sm" style={{background: stepColor(si)}}>
                    {si + 1}
                  </span>
                  <div className="wfm-review-copy">
                    <strong>
                      {team ? `${team} fills ` : ''}
                      {listOf(formLabels)}
                    </strong>
                    {stats && <span>{stats}</span>}
                  </div>
                  <button type="button" className="wfm-link" onClick={() => onJump(2)}>
                    Edit
                  </button>
                </li>

                {approvals.length > 0 && (
                  <li className="wfm-review-ap">
                    <span className="wfm-review-check" aria-hidden>
                      <CheckCircle2 size={16} />
                    </span>
                    <div className="wfm-review-copy">
                      <strong>{approvals.join(', ')} approve</strong>
                      {si < steps.length - 1 && <span>Step {si + 2} starts after this</span>}
                    </div>
                  </li>
                )}
              </Fragment>
            );
          })}

          <li className="wfm-review-end">
            <span className="wfm-review-check" aria-hidden>
              <CheckCircle2 size={16} />
            </span>
            <strong>Application approved</strong>
          </li>
        </ol>

        {showActivateChoice && (
          <div className="wfm-when-use">
            <h3>When do you want to use it?</h3>
            <div className="wfm-choice-grid" role="radiogroup" aria-label="When do you want to use it?">
              <label className={`wfm-choice-card ${activateNow ? 'on' : ''}`}>
                <input type="radio" name="when-use" checked={activateNow} onChange={() => onActivateNowChange(true)} />
                <div>
                  <strong>Activate now</strong>
                  <p>New applications use this workflow. Running applications are not affected.</p>
                </div>
              </label>

              <label className={`wfm-choice-card ${!activateNow ? 'on' : ''}`}>
                <input type="radio" name="when-use" checked={!activateNow} onChange={() => onActivateNowChange(false)} />
                <div>
                  <strong>Save, activate later</strong>
                  <p>Keep it as Not active. Activate from the workflow list.</p>
                </div>
              </label>
            </div>
          </div>
        )}
      </section>
    </div>
  );
}
