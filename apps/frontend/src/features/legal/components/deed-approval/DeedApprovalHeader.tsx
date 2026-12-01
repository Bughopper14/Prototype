/** Slide-over drawer header showing DEED eyebrow, deed title, status pill, and close button. */
import {deedApprovalStatus} from '@liugong/shared';
import {X} from 'lucide-react';

const STATUS_DISPLAY: Record<string, {tone: string; label: string}> = {
  APPROVED: {tone: 'approved', label: 'Approved'},
  IN_APPROVAL: {tone: 'waiting', label: 'Waiting for review'},
  REJECTED: {tone: 'rejected', label: 'Rejected'},
  NOT_STARTED: {tone: 'draft', label: 'Draft'},
};

export function DeedApprovalHeader({
  deed,
  busy,
  onClose,
}: {
  application?: any;
  deed: any;
  busy: boolean;
  onClose: () => void;
}) {
  const status = deedApprovalStatus(deed);
  const info = STATUS_DISPLAY[status] || STATUS_DISPLAY.NOT_STARTED;
  const typeTitle = deed.type === 'amendment' ? 'Amendment deed' : 'Establishment deed';
  const heading = deed.deedNumber ? `${typeTitle} No. ${deed.deedNumber}` : typeTitle;

  return (
    <header className="deed-drawer-head">
      <div className="deed-drawer-head-main">
        <span className="deed-drawer-eyebrow">DEED</span>
        <div className="deed-drawer-title-row">
          <h2>{heading}</h2>
          <span className={`legal-status-pill ${info.tone}`}>
            <i aria-hidden="true" />
            {info.label}
          </span>
        </div>
      </div>
      <button type="button" className="icon-button" disabled={busy} onClick={onClose} aria-label="Close review">
        <X size={18} />
      </button>
    </header>
  );
}
