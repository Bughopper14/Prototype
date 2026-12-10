/** Default signature date (follows today when the document is opened). */
import {
  formatSignatureDateDisplay,
  getTodaySignatureDate,
  toIsoSignatureDate,
} from '@/modules/crm/preanalysis/lib/defaults';
import {DateInput} from '@/shared/ui/DateInput';
import {usePreAnalysisContext} from '@/modules/crm/preanalysis/components/PreAnalysisContext';
import {businessToday} from '@liugong/shared';
import {FieldRuleNote} from '@/shared/ui/FieldRuleNote';

const toIsoDay = (raw: unknown): string | null => {
  const match = /^(\d{4}-\d{2}-\d{2})/.exec(String(raw ?? '').trim());
  return match ? match[1] : null;
};

export function SignatureDateControls() {
  const {signatureDateToDisplay, updateField, highlightAllSignatureDates, todayDateStr, reqMark, props} =
    usePreAnalysisContext();
  const dateInputValue = toIsoSignatureDate(signatureDateToDisplay);
  const todayIso = businessToday();
  const companyEstablishedDate =
    toIsoDay(props.application?.establishmentDate) ||
    toIsoDay(props.application?.customer?.establishmentDate) ||
    toIsoDay(props.customer?.establishmentDate) ||
    toIsoDay(props.application?.nibDate) ||
    toIsoDay(props.application?.customer?.nibDate) ||
    toIsoDay(props.customer?.nibDate);
  const minIso =
    companyEstablishedDate && companyEstablishedDate >= '1900-01-01' ? companyEstablishedDate : '1900-01-01';
  const dateError =
    dateInputValue && dateInputValue > todayIso
      ? 'Signature Date cannot be future date'
      : dateInputValue && dateInputValue < minIso
        ? companyEstablishedDate
          ? `Signature Date cannot be earlier than company establishment date (${minIso})`
          : 'Signature Date cannot be before 1900-01-01'
        : '';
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
          Default Signature Date{reqMark('PRE-ANALYSIS-FORM.EXPERT-JUDGEMENT-CONCLUSION.SIGNATURE-DATE')}:
        </label>
        <DateInput
          name="signatureDate"
          aria-label="Default signature date"
          data-field="PRE-ANALYSIS-FORM.EXPERT-JUDGEMENT-CONCLUSION.SIGNATURE-DATE"
          min={minIso}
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
        <FieldRuleNote code="PRE-ANALYSIS-FORM.EXPERT-JUDGEMENT-CONCLUSION.SIGNATURE-DATE" value={dateInputValue} />
        {dateError && (
          <small className="input-validation-error" role="alert">
            {dateError}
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
