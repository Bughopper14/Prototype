/** Footer buttons of the Deed View / Review drawer (Flow 1 View = Close; Flow 3 Review = Reject + Approve). */
import {Check, X} from 'lucide-react';

export function DeedApprovalActions({
  personSelected = false,
  canDecide = false,
  stepName,
  onApprove,
  onOpenReject,
  busy,
  onClose,
}: {
  status?: string;
  personSelected?: boolean;
  canEdit?: boolean;
  canSubmit?: boolean;
  canDecide?: boolean;
  masterApproves?: boolean;
  stepName?: string;
  onApprove: () => void;
  onOpenReject: () => void;
  busy: boolean;
  onClose: () => void;
  onEdit?: ((what: 'deed' | 'stakeholders') => void) | undefined;
  onSubmit?: () => void;
}) {
  return (
    <footer className="deed-drawer-foot">
      <div className="deed-drawer-foot-inner">
        {canDecide && !personSelected ? (
          <>
            {stepName && <span className="muted" style={{marginRight: 'auto'}}>Deciding: {stepName}</span>}
            <button type="button" className="r1-btn-reject" disabled={busy} onClick={onOpenReject}>
              <X size={14} />
              Reject
            </button>
            <button type="button" className="r1-btn-approve" disabled={busy} onClick={onApprove}>
              <Check size={14} />
              {busy ? 'Approving...' : 'Approve'}
            </button>
          </>
        ) : (
          <button type="button" className="r1-btn-outline" disabled={busy} onClick={onClose}>
            Close
          </button>
        )}
      </div>
    </footer>
  );
}
