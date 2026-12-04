/** Reject Deed Reason Modal (Flow 3 Step 3): reason chips, note (0/500), What happens next, Cancel / Reject deed. */
import {Check, X} from 'lucide-react';
import {useEffect, useState} from 'react';
import {createPortal} from 'react-dom';

const DEED_REJECT_REASONS = [
  "Data doesn't match the file",
  'File unreadable',
  'Wrong document',
  'Shares or roles incorrect',
  'Other',
];

export function DeedRejectModal({
  application,
  deed,
  busy,
  error,
  onConfirm,
  onClose,
}: {
  application: any;
  deed: any;
  busy: boolean;
  error?: string;
  onConfirm: (remarks: string) => void;
  onClose: () => void;
}) {
  const [reason, setReason] = useState<string>(DEED_REJECT_REASONS[0]);
  const [note, setNote] = useState('');

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !busy) {
        e.stopPropagation();
        onClose();
      }
    };
    window.addEventListener('keydown', onKey, true);
    return () => window.removeEventListener('keydown', onKey, true);
  }, [busy, onClose]);

  const typeWords = deed?.type === 'amendment' ? 'amendment deed' : 'establishment deed';
  const title = `Reject ${typeWords}${deed?.deedNumber ? ` No. ${deed.deedNumber}` : ''}?`;
  const companyName = application?.customer?.companyName || application?.companyName || 'Application';
  const submittedBy = deed?.approval?.submittedBy || '';
  const trimmedNote = note.trim();
  const canConfirm = Boolean(reason && trimmedNote) && !busy;

  const handleConfirm = () => {
    if (!canConfirm) return;
    const composed =
      reason && reason !== 'Other' && !trimmedNote.toLowerCase().startsWith(reason.toLowerCase())
        ? `${reason}: ${trimmedNote}`
        : trimmedNote;
    onConfirm(composed);
  };

  return createPortal(
    <div className="modal-scrim deed-reject-scrim" onClick={() => !busy && onClose()}>
      <div
        className="modal deed-confirm-modal deed-reject-modal"
        role="dialog"
        aria-modal="true"
        aria-label={title}
        onClick={e => e.stopPropagation()}
      >
        <header className="deed-confirm-head">
          <div>
            <h3>{title}</h3>
            <p className="deed-confirm-sub">
              {companyName}
              {submittedBy ? `, submitted by ${submittedBy}` : ''}
            </p>
          </div>
          <button
            type="button"
            className="icon-button"
            aria-label="Close"
            disabled={busy}
            onClick={onClose}
          >
            <X size={17} />
          </button>
        </header>

        <div className="modal-body deed-confirm-body">
          <div className="deed-reject-field">
            <span className="field-label">
              Reason <span className="field-required">*</span>
            </span>
            <div className="legal-remarks-chips" role="radiogroup" aria-label="Reject reason">
              {DEED_REJECT_REASONS.map(opt => {
                const active = reason === opt;
                return (
                  <button
                    key={opt}
                    type="button"
                    role="radio"
                    aria-checked={active}
                    disabled={busy}
                    className={`legal-remark-chip${active ? ' selected' : ''}`}
                    onClick={() => setReason(opt)}
                  >
                    {active && (
                      <span className="legal-chip-check">
                        <Check size={10} strokeWidth={3} />
                      </span>
                    )}
                    <span>{opt}</span>
                  </button>
                );
              })}
            </div>
          </div>

          <div className="deed-reject-field">
            <label className="field-label" htmlFor="deed-reject-note">
              Note to submitter <span className="field-required">*</span>{' '}
              <small className="muted">(shown on the deed)</small>
            </label>
            <div className="deed-reject-textarea-wrap">
              <textarea
                id="deed-reject-note"
                rows={3}
                maxLength={500}
                disabled={busy}
                value={note}
                onChange={e => setNote(e.target.value)}
                placeholder="Explain what doesn't match or needs to be fixed..."
              />
              <span className="deed-reject-counter">{note.length} / 500</span>
            </div>
          </div>

          <div className="deed-modal-next-box">
            <strong>What happens next</strong>
            <p>The deed goes back to Drafts with your note so it can be fixed and sent again.</p>
          </div>

          {error && (
            <div className="error" role="alert">
              {error}
            </div>
          )}
        </div>

        <div className="deed-confirm-foot">
          <button type="button" className="r1-btn-outline" disabled={busy} onClick={onClose}>
            Cancel
          </button>
          <button
            type="button"
            className="r1-btn-reject-solid"
            disabled={!canConfirm}
            onClick={handleConfirm}
          >
            {busy ? 'Rejecting...' : 'Reject deed'}
          </button>
        </div>
      </div>
    </div>,
    document.body,
  );
}
