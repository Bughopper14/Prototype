/** The save button of the form, as the FAP form has it: a primary button in the footer under the form (see PreAnalysisForm). */
import {AlertCircle, CheckCircle2, Loader2, Save} from 'lucide-react';
import {usePreAnalysisContext} from '@/modules/crm/preanalysis/components/PreAnalysisContext';
import {parseBusinessRuleErrors, saveErrorShownAtFields, scrollToSaveError} from '@/shared/lib/scroll-to-error';
import {refreshAttachedRules, setSaveRuleErrors, useAttachedRules} from '@/shared/master-data';
import {useEffect, useLayoutEffect, useMemo, useState} from 'react';

export function SaveDraftButton() {
  const {saveStatus, saveError, handleSave, saving, locked, props} = usePreAnalysisContext();
  const busy = saving || (props.isNew && props.busy);
  const attachedRules = useAttachedRules();
  const parsedRuleErrors = useMemo(
    () => parseBusinessRuleErrors(saveError, attachedRules),
    [saveError, attachedRules],
  );
  const parsedRuleKey = parsedRuleErrors.map(m => `${m.code}:${m.message}`).join('\u0001');
  const [serverRulesReady, setServerRulesReady] = useState(false);

  useLayoutEffect(() => {
    if (!saveError) {
      setSaveRuleErrors({});
      setServerRulesReady(false);
      return;
    }
    setSaveRuleErrors(
      Object.fromEntries(parsedRuleErrors.map(m => [m.code, m.message])),
      parsedRuleErrors.filter(m => !m.item).map(m => m.code),
    );
    setServerRulesReady(true);
  }, [saveError, parsedRuleKey]);

  // a refused save: the rules may have changed since the page was opened
  useEffect(() => {
    if (saveError) void refreshAttachedRules();
  }, [saveError]);

  // a refused save: go to the field whose message the error names (the error itself is shown next to this button)
  useEffect(() => {
    if (!saveError || !serverRulesReady) return;
    scrollToSaveError(
      saveError,
      null,
      parsedRuleErrors.map(m => m.code),
    );
  }, [saveError, serverRulesReady, parsedRuleKey]);
  // a business rule refusal whose messages are already under the fields is not repeated here
  const [errorAtFields, setErrorAtFields] = useState(false);
  useLayoutEffect(() => setErrorAtFields(saveErrorShownAtFields(saveError)), [saveError, serverRulesReady, parsedRuleKey]);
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
