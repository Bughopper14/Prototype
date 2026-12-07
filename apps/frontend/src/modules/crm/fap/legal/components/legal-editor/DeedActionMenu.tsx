/** Row action menu of a draft deed: View, Edit draft, Manage stakeholders, Delete draft. */
import {Eye, Pencil, Trash2, Users} from 'lucide-react';
import {createPortal} from 'react-dom';

import {isDeedReopened} from '@/modules/crm/fap/legal/lib/deed-approver-labels';
import {useLegalEditorContext} from '@/modules/crm/fap/legal/components/legal-editor/LegalEditorContext';

export function DeedActionMenu() {
  const {
    application,
    actionMenu,
    setActionMenu,
    setEditing,
    setDeleting,
    onOpenApproval,
    deeds,
    locked,
    rowsFor,
  } = useLegalEditorContext();

  if (!actionMenu) return null;
  const target = deeds.find(x => x.id === actionMenu.id);
  if (!target) return null;

  const canEdit = !locked(target);
  const canDelete = canEdit && !isDeedReopened(application, target);
  const hasStoredDeed = Boolean(application?.legal?.deeds?.some((d: any) => d.id === target.id));

  return createPortal(
    <div
      className="legal-menu-layer"
      onClick={() => setActionMenu(null)}
      onKeyDown={e => {
        if (e.key === 'Escape') setActionMenu(null);
      }}
    >
      <div
        className="legal-action-menu"
        role="menu"
        aria-label="Deed actions"
        style={{left: actionMenu.left, top: actionMenu.top}}
        onClick={e => e.stopPropagation()}
      >
        <button type="button"
          role="menuitem"
          autoFocus
          onClick={() => {
            setActionMenu(null);
            if (hasStoredDeed) {
              onOpenApproval(target.id);
            } else {
              setEditing({...structuredClone(target), stakeholders: rowsFor(target), initialStep: 1});
            }
          }}
        >
          <Eye size={15} />
          View
        </button>
        {canEdit && (
          <>
            <button type="button"
              role="menuitem"
              onClick={() => {
                setEditing({...structuredClone(target), stakeholders: rowsFor(target), initialStep: 1});
                setActionMenu(null);
              }}
            >
              <Pencil size={15} />
              Edit draft
            </button>
            <button type="button"
              role="menuitem"
              onClick={() => {
                setEditing({...structuredClone(target), stakeholders: rowsFor(target), initialStep: 2});
                setActionMenu(null);
              }}
            >
              <Users size={15} />
              Manage stakeholders
            </button>
          </>
        )}
        {canDelete && (
          <>
            <div className="legal-action-menu-divider" role="separator" />
            <button type="button"
              role="menuitem"
              className="legal-delete-button"
              onClick={() => {
                setDeleting(target);
                setActionMenu(null);
              }}
            >
              <Trash2 size={15} />
              Delete draft
            </button>
          </>
        )}
      </div>
    </div>,
    document.body,
  );
}
