/** Close, edit, submit, approve and reject buttons. */
import {AlertCircle, Check, Pencil, Send} from 'lucide-react';

export function DeedApprovalActions({
  status,
  canSubmit,
  canDecide = false,
  stepName,
  onDecide,
  submitHere,
  busy,
  comments,
  onClose,
  onEdit,
  onSubmit,
}: {
  status: string;
  canSubmit: boolean;
  /** The workflow's approval of this deed waits for this person: Approve / Reject are drawn here. */
  canDecide?: boolean;
  /** Set when more than one step waits for this person: the one these buttons decide. */
  stepName?: string;
  onDecide: (decision: 'APPROVED' | 'REJECTED') => void;
  /** True when the workflow has no approval for the deeds: the deed is submitted here and nobody decides on it. */
  submitHere: boolean;
  busy: boolean;
  comments: string;
  onClose: () => void;
  onEdit: ((what: 'deed' | 'stakeholders') => void) | undefined;
  onSubmit: () => void;
}) {
  return (
    <footer className="deed-drawer-foot">
      <div className="modal-actions deed-drawer-actions">
        {canDecide && (
          <>
            {stepName && <span className="muted">Deciding: {stepName}</span>}
            <button
              className="button danger"
              disabled={busy || !comments.trim()}
              title={comments.trim() ? 'Reject the deed' : 'Write the reason first'}
              onClick={() => onDecide('REJECTED')}
            >
              <AlertCircle size={14} />
              Reject
            </button>
            <button className="button primary" disabled={busy} onClick={() => onDecide('APPROVED')}>
              <Check size={14} />
              Approve
            </button>
          </>
        )}
        {canSubmit && onEdit && (
          <>
            <button className="button" disabled={busy} onClick={() => onEdit('stakeholders')}>
              <Pencil size={14} />
              Edit stakeholders
            </button>
            <button className="button" disabled={busy} onClick={() => onEdit('deed')}>
              <Pencil size={14} />
              Edit deed
            </button>
          </>
        )}
        {submitHere && canSubmit && (
          <button className="button primary" disabled={busy} onClick={onSubmit}>
            <Send size={14} />
            {status === 'REJECTED' ? 'Resubmit Deed' : 'Submit Deed'}
          </button>
        )}
        <button className="button" disabled={busy} onClick={onClose}>
          Close
        </button>
      </div>
    </footer>
  );
}
