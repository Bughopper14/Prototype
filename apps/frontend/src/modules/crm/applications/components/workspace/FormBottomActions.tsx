/** Back / save / submit buttons under the form tabs. */
import {useWorkspace} from '@/modules/crm/applications/components/workspace/WorkspaceContext';
import {ArrowLeft, CheckCircle2, Loader2, Save} from 'lucide-react';

export function FormBottomActions() {
  const {
    onBack,
    saveNewApplication,
    tab,
    draft,
    busy,
    saveStatus,
    save,
    canEdit,
    canEditCustomerPic,
    canProposal,
  } = useWorkspace();
  // Saving a tab needs the edit authority of that tab (taken from the user's DB role)
  // the FAP form holds company / contact, banks and the financing proposal: any of those rights saves its own part
  const canSaveTab = tab === 0 ? canEditCustomerPic || canEdit || canProposal : false;
  if (!draft.isNew && !(tab === 0 && canSaveTab)) return null;
  return (
    <div className="form-bottom-actions">
      <div className="form-bottom-left">
        {draft.isNew ? (
          <button type="button" className="button" onClick={onBack}>
            <ArrowLeft size={15} />
            Cancel / Return to Workspace
          </button>
        ) : null}
      </div>
      <div className="form-bottom-right">
        {draft.isNew ? (
          <button type="button" className="button primary" disabled={busy} onClick={saveNewApplication}>
            {busy ? <Loader2 size={15} className="spin" /> : <Save size={15} />}Save & Create Application
          </button>
        ) : (
          tab === 0 &&
          canSaveTab && (
            <>
              {saveStatus === 'saved' && (
                <span
                  style={{
                    fontSize: '0.75rem',
                    color: '#16a34a',
                    fontWeight: 700,
                    display: 'inline-flex',
                    alignItems: 'center',
                    gap: 4,
                    marginRight: 10,
                    whiteSpace: 'nowrap',
                  }}
                >
                  <CheckCircle2 size={14} /> Saved
                </span>
              )}
              <button
                type="button"
                className="button primary"
                disabled={busy}
                onClick={save}
              >
                {busy ? <Loader2 size={15} className="spin" /> : <Save size={15} />}Save changes
              </button>
            </>
          )
        )}
      </div>
    </div>
  );
}
