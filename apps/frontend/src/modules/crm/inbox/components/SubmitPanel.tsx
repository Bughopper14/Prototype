import {Send} from 'lucide-react';
import type {Dispatch, SetStateAction} from 'react';

type StageCheck = {canSubmit: boolean; missing: (string | {target?: string; label?: string; detail?: string})[]; loading: boolean; error?: string};

/** The Submit tab of the inbox: one card per stage that can be submitted and one per document ready for approval. */
export function SubmitPanel({
  selectedApp,
  stageChecks,
  matchesStage,
  matchesDoc,
  busyKey,
  remarksByKey,
  setRemarksByKey,
  onSubmitStage,
  onSubmitDocument,
  onRetryStageCheck,
}: {
  selectedApp: any;
  stageChecks: Record<string, StageCheck>;
  matchesStage: (st: any) => boolean;
  matchesDoc: (doc: any) => boolean;
  busyKey: string | null;
  remarksByKey: Record<string, string>;
  setRemarksByKey: Dispatch<SetStateAction<Record<string, string>>>;
  onSubmitStage: (appId: string, stageCode: string) => void;
  onSubmitDocument: (appId: string, checklistId: string, documentName: string) => void;
  onRetryStageCheck?: (appId: string, stageCode: string) => void;
}) {
  return (
      <div className="inbox-doc-cards">
        {(selectedApp.stages || []).map((st: any) => {
          const key = `${selectedApp.id}:${st.code}`;
          const check = stageChecks[key];
          const highlighted = matchesStage(st);
          return (
            <div
              key={st.code}
              data-inbox-highlight={highlighted ? 'true' : undefined}
              className={`inbox-action-card ${highlighted ? 'inbox-card--highlighted' : ''}`}
            >
              <div className="inbox-action-card-head">
                <div>
                  <div className="inbox-doc-title">Submit {st.name} Stage</div>
                  <div className="inbox-doc-sub">
                    Status: {st.status === 'NEEDS_CHANGES' ? 'Rejected (resubmit)' : 'In progress'}
                  </div>
                </div>
                <button
                  type="button"
                  className="inbox-btn inbox-btn--primary"
                  disabled={busyKey === key || check?.loading || (check && !check.canSubmit)}
                  onClick={() => onSubmitStage(selectedApp.id, st.code)}
                >
                  <Send size={14} />
                  <span>{busyKey === key ? 'Submitting...' : `Submit ${st.name}`}</span>
                </button>
              </div>

              {check && !check.loading && check.error && (
                <div className="inbox-missing-box" role="alert" style={{display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 10}}>
                  <span>{check.error}</span>
                  {onRetryStageCheck && (
                    <button
                      type="button"
                      className="inbox-btn"
                      onClick={() => onRetryStageCheck(selectedApp.id, st.code)}
                    >
                      Retry
                    </button>
                  )}
                </div>
              )}

              {check && !check.loading && !check.error && !check.canSubmit && check.missing.length > 0 && (
                <div className="inbox-missing-box">
                  <strong>Complete these items before submitting:</strong>
                  <ul>
                    {check.missing.map((m, idx) => {
                      const text =
                        typeof m === 'string'
                          ? m
                          : m?.detail
                            ? `${m.label || m.target || 'Item'} — ${m.detail}`
                            : m?.label || m?.target || '';
                      return <li key={idx}>{text}</li>;
                    })}
                  </ul>
                </div>
              )}

              <textarea name={`remarks-${key}`} aria-label="Notes for approver"
                rows={2}
                className="inbox-remarks-input"
                placeholder="Optional notes for approver..."
                value={remarksByKey[key] || ''}
                onChange={e => setRemarksByKey(prev => ({...prev, [key]: e.target.value}))}
              />
            </div>
          );
        })}

        {(selectedApp.docsReadyForApproval || []).map((doc: any) => {
          const highlighted = matchesDoc(doc);
          return (
          <div
            key={doc.id}
            data-inbox-highlight={highlighted ? 'true' : undefined}
            className={`inbox-action-card ${highlighted ? 'inbox-card--highlighted' : ''}`}
          >
            <div className="inbox-action-card-head">
              <div>
                <div className="inbox-doc-title">{doc.documentName}</div>
                <div className="inbox-doc-sub">
                  Document ready to submit for approval, {doc.stageName}
                </div>
              </div>
              <button
                type="button"
                className="inbox-btn inbox-btn--primary"
                disabled={busyKey === `doc:${doc.id}`}
                onClick={() => onSubmitDocument(selectedApp.id, doc.id, doc.documentName)}
              >
                <Send size={14} />
                <span>{busyKey === `doc:${doc.id}` ? 'Submitting...' : 'Submit document'}</span>
              </button>
            </div>
          </div>
          );
        })}
      </div>
  );
}
