import type {Dispatch, ReactNode, SetStateAction} from 'react';
import {formatRelativeTime} from '../lib/inbox-format';

/** The Approvals tab of the inbox: one card per approval step waiting for the signed-in user. */
export function ApprovalsPanel({
  selectedApp,
  matchesStep,
  busyKey,
  remarksByKey,
  setRemarksByKey,
  renderStepRedirectButton,
  onDecision,
}: {
  selectedApp: any;
  matchesStep: (step: any) => boolean;
  busyKey: string | null;
  remarksByKey: Record<string, string>;
  setRemarksByKey: Dispatch<SetStateAction<Record<string, string>>>;
  renderStepRedirectButton: (appId: string, step: any) => ReactNode;
  onDecision: (appId: string, stepId: any, decision: 'APPROVED' | 'REJECTED') => void;
}) {
  return (
      <div className="inbox-doc-cards">
        {(selectedApp.steps || []).map((step: any) => {
          const key = `step:${step.stepId}`;
          const highlighted = matchesStep(step);
          return (
            <div
              key={step.stepId}
              data-inbox-highlight={highlighted ? 'true' : undefined}
              className={`inbox-action-card ${highlighted ? 'inbox-card--highlighted' : ''}`}
            >
              <div className="inbox-action-card-head">
                <div>
                  <div className="inbox-doc-title">{step.name}</div>
                  <div className="inbox-doc-sub">
                    Scope: {step.scopeType}
                    {step.stageCode ? `, ${step.stageCode}` : ''}
                    {step.startedAt ? `, Waiting ${formatRelativeTime(step.startedAt)}` : ''}
                  </div>
                </div>
                <div style={{display: 'flex', gap: 8, flexWrap: 'wrap'}}>
                  {renderStepRedirectButton(selectedApp.id, step)}
                  <button
                    type="button"
                    className="inbox-btn inbox-btn--reject"
                    disabled={busyKey === key}
                    onClick={() => onDecision(selectedApp.id, step.stepId, 'REJECTED')}
                  >
                    Reject
                  </button>
                  <button
                    type="button"
                    className="inbox-btn inbox-btn--approve"
                    disabled={busyKey === key}
                    onClick={() => onDecision(selectedApp.id, step.stepId, 'APPROVED')}
                  >
                    Approve
                  </button>
                </div>
              </div>

              <textarea name={`remarks-${key}`} aria-label="Approval remarks"
                rows={2}
                className="inbox-remarks-input"
                placeholder="Remarks (required if rejecting, optional if approving)..."
                value={remarksByKey[key] || ''}
                onChange={e => setRemarksByKey(prev => ({...prev, [key]: e.target.value}))}
              />
            </div>
          );
        })}
      </div>
  );
}
