/** Slide-over drawer header showing DEED / DEED - YOUR REVIEW / PERSON ON DEED eyebrow, title, status pill, and close button. */
import {getDeedWaitingText, isDeedReopened} from '@/modules/crm/fap/legal/lib/deed-approver-labels';
import {deedApprovalStatus} from '@liugong/shared';
import {X} from 'lucide-react';
import {deedNoLabel} from '@/modules/crm/fap/legal/lib/deed-number';

export function getDrawerDeedStatusInfo(application: any, deed: any): {tone: string; label: string} {
  const status = deedApprovalStatus(deed);
  const reopened = isDeedReopened(application, deed);
  if (deed?.approval?.submittedOnly && !reopened) return {tone: 'approved', label: 'Submitted'};
  if (reopened) return {tone: 'rejected', label: 'Rejected'};
  if (status === 'APPROVED') return {tone: 'approved', label: 'Approved'};
  if (status === 'IN_APPROVAL') return {tone: 'waiting', label: getDeedWaitingText(application, deed)};
  if (status === 'REJECTED') return {tone: 'rejected', label: 'Rejected'};
  return {tone: 'draft', label: 'Draft'};
}

export function DeedApprovalHeader({
  application,
  deed,
  canDecide = false,
  personName,
  busy,
  onClose,
}: {
  application?: any;
  deed: any;
  canDecide?: boolean;
  personName?: string | null;
  busy: boolean;
  onClose: () => void;
}) {
  const info = getDrawerDeedStatusInfo(application, deed);
  const typeTitle = deed.type === 'amendment' ? 'Amendment deed' : 'Establishment deed';
  const heading = deed.deedNumber ? `${typeTitle} ${deedNoLabel(deed.deedNumber)}` : typeTitle;

  const eyebrow = personName
    ? `PERSON ON DEED${deed.deedNumber ? ` ${deedNoLabel(deed.deedNumber)}` : ''}`
    : canDecide
      ? 'DEED - YOUR REVIEW'
      : 'DEED';

  return (
    <header className="deed-drawer-head">
      <div className="deed-drawer-head-main">
        <span className="deed-drawer-eyebrow">{eyebrow}</span>
        <div className="deed-drawer-title-row">
          <h2>{personName || heading}</h2>
          {!personName && (
            <span className={`legal-status-pill ${info.tone}`}>
              <i aria-hidden="true" />
              {info.label}
            </span>
          )}
        </div>
      </div>
      <button type="button" className="icon-button" disabled={busy} onClick={onClose} aria-label="Close">
        <X size={18} />
      </button>
    </header>
  );
}
