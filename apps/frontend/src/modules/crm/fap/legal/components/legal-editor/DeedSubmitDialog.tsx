/**
 * What a draft deed asks before it is sent: "Ready for review" (ownership is 100% and mandatory deed/stakeholder fields are filled)
 * or blocked ("Ownership required" / "Mandatory fields required") with a direct shortcut to fix the missing details.
 * `reviewers` is who the workflow asks to approve the deed (null: the workflow has no approval for deeds, the deed is only submitted).
 */
import type {DeedMandatoryGaps} from '@liugong/shared';
import {X} from 'lucide-react';
import {createPortal} from 'react-dom';
import {Modal} from '@/shared/ui/Modal';

export function DeedSubmitDialog({
  deedTitle,
  holders,
  totalShare,
  reviewers,
  mandatoryGaps,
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
  mandatoryGaps?: DeedMandatoryGaps;
  busy?: boolean;
  onSend: () => void;
  onManage: (step: 1 | 2) => void;
  onClose: () => void;
}) {
  const ownershipOk = holders > 0 && Math.abs(totalShare - 100) < 0.01;
  const deedMissing = mandatoryGaps?.deedMissing || [];
  const stakeholderMissing = mandatoryGaps?.stakeholderMissing || [];
  const hasDeedGaps = deedMissing.length > 0;
  const hasStakeholderGaps = stakeholderMissing.length > 0;
  const hasMandatoryGaps = hasDeedGaps || hasStakeholderGaps;
  const ready = ownershipOk && !hasMandatoryGaps;

  const total = `${Math.round(totalShare * 100) / 100}%`;
  const recorded = `${holders} shareholder${holders === 1 ? '' : 's'}, ${total} recorded`;
  const target = reviewers || 'the approvers';
  const title = ready
    ? reviewers
      ? 'Request approval?'
      : 'Submit this deed?'
    : 'This draft is not ready for approval';

  const eyebrow = ready ? 'READY FOR REVIEW' : !ownershipOk ? 'OWNERSHIP REQUIRED' : 'MANDATORY FIELDS REQUIRED';
  const lead = ready
    ? reviewers
      ? `Send ${deedTitle} to ${target} for review.`
      : `Submit ${deedTitle}.`
    : !ownershipOk
      ? holders === 0
        ? `Add a shareholder before sending this deed to ${target}.`
        : `The shares on this deed must add up to 100% before it is sent to ${target}.`
      : `Fill all mandatory fields on ${
          hasDeedGaps && hasStakeholderGaps ? 'the deed details and stakeholders' : hasDeedGaps ? 'the deed details' : 'every stakeholder'
        } before sending this deed to ${target}.`;

  const note = ready
    ? reviewers
      ? `The deed becomes read-only while ${target} reviews it.`
      : 'The deed becomes read-only once it is submitted.'
    : !ownershipOk && hasMandatoryGaps
      ? 'The share total must be 100%, and all mandatory deed and stakeholder fields must be filled.'
      : !ownershipOk
        ? 'The total must be 100%.'
        : 'You can save this deed as a draft now, or open the editor to complete the missing mandatory fields.';

  const fixStep: 1 | 2 = !ownershipOk ? 2 : hasDeedGaps ? 1 : 2;
  const fixLabel = fixStep === 1 ? 'Fill deed details' : 'Manage stakeholders';

  return createPortal(
    <Modal title={title} onClose={onClose} hideHeader className="deed-confirm-modal">
        <header className="deed-confirm-head">
          <div>
            <span className={`deed-confirm-eyebrow ${ready ? 'is-ready' : 'is-blocked'}`}>
              {eyebrow}
            </span>
            <h3>{title}</h3>
          </div>
          <button type="button" className="icon-button" aria-label="Close" onClick={onClose}>
            <X size={17} />
          </button>
        </header>
        <div className="modal-body deed-confirm-body">
          <p className="deed-confirm-lead">{lead}</p>
          <div className="deed-modal-next-box">
            <strong>Ownership</strong>
            <p>{recorded}</p>
          </div>
          {hasDeedGaps && (
            <div className="deed-modal-next-box" style={{borderColor: '#fecaca', background: '#fef2f2'}}>
              <strong>Missing mandatory deed fields</strong>
              <p>{deedMissing.map(f => f.label).join(', ')}</p>
            </div>
          )}
          {hasStakeholderGaps && (
            <div className="deed-modal-next-box" style={{borderColor: '#fecaca', background: '#fef2f2'}}>
              <strong>Missing mandatory stakeholder fields</strong>
              {stakeholderMissing.map(s => (
                <p key={s.index}>
                  <b>{s.name}:</b> {s.fields.map(f => f.label).join(', ')}
                </p>
              ))}
            </div>
          )}
          <p className="deed-confirm-note">{note}</p>
        </div>
        <div className="deed-confirm-foot">
          <button type="button" className="r1-btn-outline" disabled={busy} onClick={onClose}>
            {ready ? 'Back' : 'Cancel'}
          </button>
          <button
            type="button"
            className="r1-btn-navy deed-confirm-primary"
            disabled={busy}
            onClick={ready ? onSend : () => onManage(fixStep)}
          >
            {ready ? (reviewers ? 'Send for review' : 'Submit') : fixLabel}
          </button>
        </div>
    </Modal>,
    document.body,
  );
}
