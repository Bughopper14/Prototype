/** The save button of the form, as the FAP form has it: a primary button in the footer under the form (see PreAnalysisForm). */
import {CheckCircle2, Loader2, Save} from 'lucide-react';
import {usePreAnalysisContext} from '@/modules/crm/preanalysis/components/PreAnalysisContext';

export function SaveDraftButton() {
  const {saveStatus, handleSave, saving, locked, props} = usePreAnalysisContext();
  const busy = saving || (props.isNew && props.busy);
  // a submitted or approved Pre-Analysis cannot be saved (the FAP form has no save button then either)
  if (locked) return null;
  return (
    <>
      {saveStatus === 'saved' && (
        <span style={{fontSize: '0.75rem', color: '#16a34a', fontWeight: 700, display: 'inline-flex', alignItems: 'center', gap: 4, marginRight: 10, whiteSpace: 'nowrap'}}>
          <CheckCircle2 size={14} /> Saved
        </span>
      )}
      <button type="button" className="button primary" disabled={busy} onClick={props.isNew ? props.onSaveNewApplication : handleSave}>
        {busy ? <Loader2 size={15} className="spin" /> : <Save size={15} />}
        {props.isNew ? 'Save & Create Application' : 'Save changes'}
      </button>
    </>
  );
}
