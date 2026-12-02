/**
 * What a draft deed asks before it is sent: "Ready for review" (ownership is 100%: send it) or "Ownership required" (it is not: go fix it).
 * `reviewers` is who the workflow asks to approve the deed (null: the workflow has no approval for deeds, the deed is only submitted).
 */
import {X} from 'lucide-react';
import {createPortal} from 'react-dom';

export function DeedSubmitDialog({
  deedTitle,
  holders,
  totalShare,
  reviewers,
  busy = false,
  onSend,
  onManage,
  onClose,
}: {
  deedTitle: string;
  /** People on the deed that hold shares. */
  holders: number;
  totalShare: number;
  reviewers: string | null;
  busy?: boolean;
  onSend: () => void;
  onManage: () => void;
  onClose: () => void;
}) {
  const ready = holders > 0 && Math.abs(totalShare - 100) < 0.01;
  const total = `${Math.round(totalShare * 100) / 100}%`;
  const recorded = `${holders} shareholder${holders === 1 ? '' : 's'}, ${total} recorded`;
  const target = reviewers || 'the approvers';
  const title = ready
    ? reviewers
      ? 'Request approval?'
      : 'Submit this deed?'
    : 'This draft is not ready for approval';

  return createPortal(
    <div className="modal-scrim" onClick={onClose}>
      <div className="modal deed-confirm-modal" role="dialog" aria-modal="true" aria-label={title} onClick={e => e.stopPropagation()}>
        <header className="deed-confirm-head">
          <div>
            <span className={`deed-confirm-eyebrow ${ready ? 'is-ready' : 'is-blocked'}`}>
              {ready ? 'READY FOR REVIEW' : 'OWNERSHIP REQUIRED'}
            </span>
            <h3>{title}</h3>
          </div>
          <button type="button" className="icon-button" aria-label="Close" onClick={onClose}>
            <X size={17} />
          </button>
        </header>
        <div className="modal-body deed-confirm-body">
          <p className="deed-confirm-lead">
            {ready
              ? reviewers
                ? `Send ${deedTitle} to ${target} for review.`
                : `Submit ${deedTitle}.`
              : holders === 0
                ? `Add a shareholder before sending this deed to ${target}.`
                : `The shares on this deed must add up to 100% before it is sent to ${target}.`}
          </p>
          <div className="deed-modal-next-box">
            <strong>Ownership</strong>
            <p>{recorded}</p>
          </div>
          <p className="deed-confirm-note">
            {ready
              ? reviewers
                ? `The deed becomes read-only while ${target} reviews it.`
                : 'The deed becomes read-only once it is submitted.'
              : 'The total must be 100%.'}
          </p>
        </div>
        <div className="deed-confirm-foot">
          <button type="button" className="r1-btn-outline" disabled={busy} onClick={onClose}>
            {ready ? 'Back' : 'Back to drafts'}
          </button>
          <button
            type="button"
            className="r1-btn-navy deed-confirm-primary"
            disabled={busy}
            onClick={ready ? onSend : onManage}
          >
            {ready ? (reviewers ? 'Send for review' : 'Submit') : 'Manage stakeholders'}
          </button>
        </div>
      </div>
    </div>,
    document.body,
  );
}
