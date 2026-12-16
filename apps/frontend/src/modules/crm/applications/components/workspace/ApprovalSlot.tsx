/**
 * The approval of ONE place (a row of a repeating section, such as one deed), shown right where that place is on screen.
 *
 * A screen registers itself by passing the code of its place: `<ApprovalSlot scope="SECTION" code="LEGAL-DEEDS-AMENDMENTS" subjectId={deed.id} />`
 * (it reads the application and refreshes it through the workspace).
 * The slot shows nothing unless the workflow of the application has an approval for that code (`application.approvalPlaces`), so a screen
 * can carry it without knowing any authority name. What it shows comes from the backend: the round of this place and, for each step,
 * `canAct` (the person holds the authority of the step). One review button (the dialog holds Approve and Reject) is drawn only when `canAct` is true.
 */
import {ACTIVITY_EVENT} from '@/modules/crm/activity/lib/activity-store';
import {api} from '@/shared/lib/api';
import {hasAuthority} from '@/shared/lib/auth';
import {DEED_SECTION} from '@liugong/shared';
import {ChevronDown, ShieldCheck} from 'lucide-react';
import {useState, type ReactNode} from 'react';
import {ReopenedDetails} from './ReopenedNotice';
import {reopenCauses, STEP_LABEL, type Scope, type Step} from './approval-shared';
import {useWorkspace} from './WorkspaceContext';

type Props = {
  scope: 'SECTION';
  /** The code of the place: the section code in crm_master_form_sections. */
  code: string;
  /** The row of a repeating section (the id of the deed). */
  subjectId?: string;
  /** Something drawn at the end of the status line (the row menu of a deed). */
  trailing?: ReactNode;
  /** Hide the workflow status pill when the surrounding row already displays a Status column. */
  hideStatusPill?: boolean;
  /** Optional custom label for the submit/resubmit button. */
  submitLabel?: string;
  /** The person who may decide gets ONE "Review & decide" button that opens this (the deed review dialog, which holds Approve and Reject). */
  onOpenApproval: () => void;
  /** When given, "Request approval" first asks this (the confirm dialog of the screen), which calls the function it receives to really send. */
  confirmSubmit?: (send: () => void) => void;
  onError?: (message: string) => void;
};

const stateOf = (steps: Step[]) =>
  steps.some(s => s.status === 'REJECTED' && !s.reopened)
    ? 'REJECTED'
    : steps.some(s => s.reopened)
      ? 'REOPENED'
      : steps.every(s => s.status === 'APPROVED')
        ? 'APPROVED'
        : 'OPEN';

export function ApprovalSlot({scope, code, subjectId, trailing, hideStatusPill = false, submitLabel, onOpenApproval, confirmSubmit, onError}: Props) {
  const {a: application, user, onChange, notify} = useWorkspace();
  const [busy, setBusy] = useState(false);
  const [reasonOpen, setReasonOpen] = useState(false);
  const [error, setError] = useState('');

  const places: any[] = application?.approvalPlaces || [];
  const registered = places.some(p => p.scope === scope && p.sectionCode === code);
  if (!registered || !application?.id) return null;

  const rounds: Scope[] = (application.approval?.current || []).filter(
    (c: Scope) => c.scope === scope && c.sectionCode === code && c.subjectId === subjectId,
  );
  const round = rounds[0];
  const steps = round?.steps || [];
  const state = round ? stateOf(steps) : 'NONE';
  const canSubmit = hasAuthority(user, 'CRM_WORKFLOW_SUBMIT') && (state === 'NONE' || state === 'REJECTED' || state === 'REOPENED');
  // a deed that the FAP form generates has a temporary id until it is stored (it is stored automatically as soon as it shows in the Legal tab);
  // the server cannot start an approval for a row it does not have yet
  const unsaved = code === DEED_SECTION && String(subjectId).startsWith('system-');

  const run = async (path: string, body: any, done: string) => {
    setBusy(true);
    setError('');
    onError?.('');
    try {
      onChange(await api(path, 'POST', body));
      window.dispatchEvent(new CustomEvent(ACTIVITY_EVENT));
      notify(done);
    } catch (e: any) {
      const msg = e.message || 'Could not complete this';
      setError(msg);
      onError?.(msg);
    } finally {
      setBusy(false);
    }
  };
  const submit = () => run(`/applications/${application.id}/sections/${encodeURIComponent(code)}/rows/${encodeURIComponent(subjectId ?? '')}/submit-approval`, {}, 'Approval requested');
  const actable = steps.filter(s => s.canAct);
  if (hideStatusPill && !trailing && !canSubmit && actable.length === 0) return null;

  return (
    <div
      className={hideStatusPill ? 'ap-slot ap-slot-inline' : 'ap-slot'}
      style={hideStatusPill ? {display: 'inline-flex', alignItems: 'center', gap: 6} : {display: 'grid', gap: 6, marginTop: 6}}
    >
      {(!hideStatusPill || trailing) && (
        <div className="ap-slot-head">
          {!hideStatusPill &&
            (state === 'REOPENED' && reopenCauses(steps).length > 0 ? (
              <button
                type="button"
                className={`ap-pill ${state.toLowerCase()}`}
                aria-expanded={reasonOpen}
                onClick={() => setReasonOpen(v => !v)}
                style={{display: 'inline-flex', gap: 5, alignItems: 'center', minWidth: 0, border: 0, cursor: 'pointer', fontFamily: 'inherit'}}
              >
                <ShieldCheck size={13} />
                <span>{STEP_LABEL.REOPENED}</span>
                <ChevronDown size={13} style={{transform: reasonOpen ? 'rotate(180deg)' : 'none', transition: 'transform 0.16s ease'}} />
              </button>
            ) : (
              <span
                className={`ap-pill ${state.toLowerCase()}`}
                style={{display: 'inline-flex', gap: 6, alignItems: 'center', minWidth: 0}}
              >
                <ShieldCheck size={13} />
                {state === 'NONE'
                  ? 'Approval not requested'
                  : state === 'APPROVED'
                    ? STEP_LABEL.APPROVED
                    : state === 'REJECTED'
                      ? STEP_LABEL.REJECTED
                      : state === 'REOPENED'
                        ? STEP_LABEL.REOPENED
                        : 'In approval'}
              </span>
            ))}
          {trailing}
        </div>
      )}
      {!hideStatusPill && state === 'REOPENED' && reasonOpen && (
        <ReopenedDetails steps={steps} actionLabel="this deed" nextRound={(round?.roundNo || 1) + 1} />
      )}
      {canSubmit && (
        <button
          type="button"
          className={code === DEED_SECTION && hideStatusPill ? 'r1-btn-navy sm legal-request-btn' : 'button primary small'}
          disabled={busy || unsaved}
          title={unsaved ? 'The deed is being stored' : undefined}
          onClick={() => (confirmSubmit ? confirmSubmit(submit) : submit())}
        >
          {submitLabel ?? (state === 'REJECTED' || state === 'REOPENED' ? 'Resubmit for approval' : 'Request approval')}
        </button>
      )}
      {actable.length > 0 && (
        <button
          type="button"
          className={code === DEED_SECTION && hideStatusPill ? 'r1-btn-navy sm' : 'button primary small'}
          disabled={busy}
          onClick={onOpenApproval}
        >
          <ShieldCheck size={14} /> Review &amp; decide
        </button>
      )}
      {error && !onError && (
        <small className="input-validation-error" role="alert" style={{display: 'block'}}>
          {error}
        </small>
      )}
    </div>
  );
}
