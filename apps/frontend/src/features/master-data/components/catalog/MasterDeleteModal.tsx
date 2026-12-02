import type {MasterItem} from '@liugong/shared';
import {AlertCircle, ChevronDown, ChevronRight, Trash2, X} from 'lucide-react';
import {useEffect, useState} from 'react';
import {createPortal} from 'react-dom';
import type {MasterItemUsageDetailsPayload} from '../../masterFormat';

export function MasterDeleteModal({
  groupKey,
  item,
  details,
  singular,
  busy,
  onClose,
  onDeactivate,
  onConfirmDelete,
}: {
  groupKey: string;
  item: MasterItem;
  details: MasterItemUsageDetailsPayload;
  singular: string;
  busy: boolean;
  onClose: () => void;
  onDeactivate: () => void;
  onConfirmDelete: () => void;
}) {
  const [expanded, setExpanded] = useState(false);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !busy) onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [busy, onClose]);

  const supportsDeactivate = groupKey !== 'documents';
  const hasWhereUsedDetails =
    details.applications.length > 0 ||
    details.businessPartnersCount > 0 ||
    details.childItemsCount > 0 ||
    details.workflowDocsCount > 0;

  return createPortal(
    <div
      className="modal-scrim master-delete-scrim"
      onClick={e => {
        if (e.target === e.currentTarget && !busy) onClose();
      }}
    >
      <section
        className="master-delete-modal"
        role="dialog"
        aria-modal="true"
        aria-labelledby="master-delete-title"
      >
        <div className="master-delete-head">
          <div className="master-delete-head-left">
            <span
              className={`master-delete-icon ${details.canDelete ? 'danger' : 'warning'}`}
              aria-hidden="true"
            >
              {details.canDelete ? <Trash2 size={16} /> : <AlertCircle size={17} />}
            </span>
            <div>
              <h3 id="master-delete-title">
                {details.canDelete ? `Delete ${item.name}?` : `${item.name} can't be deleted`}
              </h3>
              <p className="master-delete-sub">
                {details.canDelete
                  ? `Not used in any applications or records`
                  : details.blockReasons.length
                    ? `Used in ${details.blockReasons.join(' and ')}`
                    : `Referenced by existing records`}
              </p>
            </div>
          </div>
          <button
            type="button"
            className="master-delete-close"
            disabled={busy}
            onClick={onClose}
            aria-label="Close"
          >
            <X size={16} />
          </button>
        </div>

        <div className="master-delete-body">
          {details.canDelete ? (
            <p className="master-delete-desc">
              Are you sure you want to permanently remove this {singular}? This action cannot be undone.
            </p>
          ) : (
            <>
              <p className="master-delete-desc">
                {supportsDeactivate
                  ? 'Deactivate it instead: it disappears from dropdowns, but existing applications keep showing it.'
                  : 'This item is referenced by existing workflow checklists or applications and cannot be removed.'}
              </p>

              {hasWhereUsedDetails && (
                <div className="master-used-expand">
                  <button
                    type="button"
                    className="master-used-link"
                    onClick={() => setExpanded(v => !v)}
                  >
                    <span>See where it is used</span>
                    {expanded ? <ChevronDown size={14} /> : <ChevronRight size={14} />}
                  </button>

                  {expanded && (
                    <div className="master-used-details-box">
                      {(details.businessPartnersCount > 0 ||
                        details.childItemsCount > 0 ||
                        details.workflowDocsCount > 0) && (
                        <div className="master-used-extra-summary">
                          {details.businessPartnersCount > 0 && (
                            <span>
                              {details.businessPartnersCount}{' '}
                              {details.businessPartnersCount === 1 ? 'customer record' : 'customer records'}
                            </span>
                          )}
                          {details.childItemsCount > 0 && details.childLabel && <span>{details.childLabel}</span>}
                          {details.workflowDocsCount > 0 && (
                            <span>
                              {details.workflowDocsCount}{' '}
                              {details.workflowDocsCount === 1 ? 'workflow stage' : 'workflow stages'}
                            </span>
                          )}
                        </div>
                      )}

                      {details.applications.length > 0 && (
                        <ul className="master-used-app-list">
                          {details.applications.map(app => (
                            <li key={app.id}>
                              <span className="master-used-app-main">
                                <strong>{app.applicationNumber}</strong>
                                <span>{app.companyName}</span>
                              </span>
                              <span
                                className={`master-used-app-status ${app.status === 'Approved' ? 'approved' : 'progress'}`}
                              >
                                {app.status}
                              </span>
                            </li>
                          ))}
                        </ul>
                      )}
                      {details.usedIn > details.applications.length && (
                        <div className="master-used-more">
                          Showing {details.applications.length} of {details.usedIn} applications.
                        </div>
                      )}
                    </div>
                  )}
                </div>
              )}
            </>
          )}
        </div>

        <div className="master-delete-footer">
          <button type="button" className="master-drawer-btn-secondary" disabled={busy} onClick={onClose}>
            Cancel
          </button>
          {details.canDelete ? (
            <button
              type="button"
              className="master-delete-confirm-btn"
              disabled={busy}
              onClick={onConfirmDelete}
            >
              {busy ? 'Deleting…' : `Delete ${singular}`}
            </button>
          ) : (
            supportsDeactivate &&
            item.active && (
              <button
                type="button"
                className="master-add-primary-btn"
                disabled={busy}
                onClick={onDeactivate}
              >
                {busy ? 'Deactivating…' : `Deactivate ${singular}`}
              </button>
            )
          )}
        </div>
      </section>
    </div>,
    document.body,
  );
}
