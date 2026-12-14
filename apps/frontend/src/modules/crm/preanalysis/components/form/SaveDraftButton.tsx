/** The save button of the form, as the FAP form has it: a primary button in the footer under the form (see PreAnalysisForm). */
import {AlertCircle, CheckCircle2, Loader2, Save} from 'lucide-react';
import {usePreAnalysisContext} from '@/modules/crm/preanalysis/components/PreAnalysisContext';
import {saveErrorShownAtFields, scrollToSaveError} from '@/shared/lib/scroll-to-error';
import {useEffect, useLayoutEffect, useState} from 'react';

export function SaveDraftButton() {
  const {saveStatus, saveError, handleSave, saving, locked, props} = usePreAnalysisContext();
  const busy = saving || (props.isNew && props.busy);
  // a refused save: go to the field whose message the error names (the error itself is shown next to this button)
  useEffect(() => scrollToSaveError(saveError), [saveError]);
  // a business rule refusal whose messages are already under the fields is not repeated here
  const [errorAtFields, setErrorAtFields] = useState(false);
  useLayoutEffect(() => setErrorAtFields(saveErrorShownAtFields(saveError)), [saveError]);
  // a submitted or approved Pre-Analysis cannot be saved (the FAP form has no save button then either)
  if (locked) return null;
  return (
    <>
      {saveError && !errorAtFields && (
        <span
          role="alert"
          style={{
            fontSize: '0.75rem',
            color: '#b91c1c',
            fontWeight: 700,
            display: 'inline-flex',
            alignItems: 'center',
            gap: 4,
            marginRight: 10,
          }}
        >
          <AlertCircle size={14} /> {saveError}
        </span>
      )}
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
        onClick={props.isNew ? props.onSaveNewApplication : handleSave}
      >
        {busy ? <Loader2 size={15} className="spin" /> : <Save size={15} />}
        {props.isNew ? 'Save & Create Application' : 'Save changes'}
      </button>
    </>
  );
}
