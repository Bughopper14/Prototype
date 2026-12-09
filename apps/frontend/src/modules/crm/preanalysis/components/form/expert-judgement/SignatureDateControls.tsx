/** Default signature date (follows today when the document is opened). */
import {
  formatSignatureDateDisplay,
  getTodaySignatureDate,
  toIsoSignatureDate,
} from '@/modules/crm/preanalysis/lib/defaults';
import {DateInput} from '@/shared/ui/DateInput';
import {usePreAnalysisContext} from '@/modules/crm/preanalysis/components/PreAnalysisContext';
import {businessToday} from '@liugong/shared';

export function SignatureDateControls() {
  const {signatureDateToDisplay, updateField, highlightAllSignatureDates, todayDateStr, reqMark} =
    usePreAnalysisContext();
  const dateInputValue = toIsoSignatureDate(signatureDateToDisplay);
  const todayIso = businessToday();
  const futureError = dateInputValue && dateInputValue > todayIso ? 'Signature Date cannot be future date' : '';
  const todayDisplay = formatSignatureDateDisplay(todayDateStr);
  return (
    <div
      style={{
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'space-between',
        flexWrap: 'wrap',
        gap: '10px',
        marginBottom: '14px',
        background: '#f8fafc',
        padding: '10px 14px',
        borderRadius: '6px',
        border: '1.5px solid #cbd5e1',
      }}
    >
      <div style={{display: 'flex', alignItems: 'center', gap: '8px'}}>
        <label style={{fontSize: '0.78rem', fontWeight: 700, color: '#1e3a8a'}}>
          Default Signature Date{reqMark('signatureDate')}:
        </label>
        <DateInput
          name="signatureDate"
          data-field="signatureDate"
          max={todayIso}
          value={dateInputValue}
          onValueChange={v => updateField('signatureDate', v)}
          onFocus={highlightAllSignatureDates}
          onClick={highlightAllSignatureDates}
          style={{
            padding: '4px 10px',
            fontSize: '0.8rem',
            borderRadius: '4px',
            border: '1px solid #cbd5e1',
            width: '155px',
            fontWeight: 700,
            color: '#0f172a',
            background: '#ffffff',
          }}
        />
        {futureError && (
          <small className="input-validation-error" role="alert">
            {futureError}
          </small>
        )}
      </div>
      <div style={{display: 'flex', alignItems: 'center', gap: '8px'}}>
        <span
          style={{
            fontSize: '0.7rem',
            color: '#16a34a',
            background: '#f0fdf4',
            border: '1px solid #bbf7d0',
            padding: '2px 8px',
            borderRadius: '4px',
            fontWeight: 700,
          }}
        >
          ✓ Auto-updates to today's date on open
        </span>
        <button
          type="button"
          onClick={() => {
            const today = getTodaySignatureDate();
            updateField('signatureDate', today);
            highlightAllSignatureDates();
          }}
          style={{
            fontSize: '0.72rem',
            padding: '3px 10px',
            borderRadius: '4px',
            background: '#eff6ff',
            color: '#1d4ed8',
            border: '1px solid #bfdbfe',
            cursor: 'pointer',
            fontWeight: 700,
          }}
        >
          Reset to Today ({todayDisplay})
        </button>
      </div>
    </div>
  );
}
