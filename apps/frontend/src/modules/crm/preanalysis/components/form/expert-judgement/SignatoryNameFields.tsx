/** Full name, position / department and signature date of a signatory. */
import {usePreAnalysisContext} from '@/modules/crm/preanalysis/components/PreAnalysisContext';
import type {SignatoryItem} from '@/modules/crm/preanalysis/lib/types';
import {EntryInput} from '@/shared/ui/EntryControls';
import {FieldRuleNote} from '@/shared/ui/FieldRuleNote';
import {paRowValueOf} from '@liugong/shared';
import {DateInput} from '@/shared/ui/DateInput';
import {formatSignatureDateDisplay, toIsoSignatureDate} from '@/modules/crm/preanalysis/lib/defaults';

export function SignatoryNameFields({sig, idx}: {sig: SignatoryItem; idx: number}) {
  const {handleUpdateSignatory, triggerSignatorySync, highlightAllSignatureDates, todayDateStr, reqMark} = usePreAnalysisContext();
  // every signatory has the same fields, whatever its role (user, 2026-12-11): the name and the position are columns of the list
  const nameCode = 'PRE-ANALYSIS-FORM.EXPERT-JUDGEMENT-CONCLUSION.SIGNATORY-NAME';
  const positionCode = 'PRE-ANALYSIS-FORM.EXPERT-JUDGEMENT-CONCLUSION.SIGNATORY-POSITION';
  // the date of this box: while empty the box shows today; the first print fixes that day (user, 2026-12-17), a chosen and saved date stays
  const dateCode = 'PRE-ANALYSIS-FORM.EXPERT-JUDGEMENT-CONCLUSION.SIGNATURE-DATE';
  const chosen = toIsoSignatureDate(sig.signatureDate);
  return (
    <div
      style={{
        display: 'grid',
        gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))',
        gap: '10px',
      }}
    >
      <div>
        <label
          style={{
            fontSize: '0.72rem',
            fontWeight: 700,
            color: '#475569',
            display: 'block',
            marginBottom: '3px',
          }}
        >
          Full Name :{reqMark(nameCode)}
        </label>
        <EntryInput
          ariaLabel="Signatory full name"
          dataField={nameCode}
          value={sig.name}
          onChange={v => handleUpdateSignatory(idx, {name: v})}
          onFocus={() => triggerSignatorySync(idx)}
          onClick={e => {
            e.stopPropagation();
            triggerSignatorySync(idx);
          }}
          style={{
            padding: '6px 10px',
            fontSize: '0.8rem',
            fontWeight: 700,
            color: '#0f172a',
            borderRadius: '4px',
          }}
        />
        <FieldRuleNote code={nameCode} value={sig.name || ''} valueOf={paRowValueOf(sig)} />
      </div>
      <div>
        <label
          style={{
            fontSize: '0.72rem',
            fontWeight: 700,
            color: '#475569',
            display: 'block',
            marginBottom: '3px',
          }}
        >
          Position / Department :{reqMark(positionCode)}
        </label>
        <EntryInput
          ariaLabel="Signatory position or department"
          dataField={positionCode}
          value={sig.position}
          onChange={v => handleUpdateSignatory(idx, {position: v})}
          onFocus={() => triggerSignatorySync(idx)}
          onClick={e => {
            e.stopPropagation();
            triggerSignatorySync(idx);
          }}
          style={{padding: '6px 10px', fontSize: '0.8rem', color: '#334155', borderRadius: '4px'}}
        />
        <FieldRuleNote code={positionCode} value={sig.position || ''} valueOf={paRowValueOf(sig)} />
      </div>
      {/* the whole row under name and position, not only its left half (user, 2026-12-16) */}
      <div style={{gridColumn: '1 / -1'}}>
        <label
          style={{
            fontSize: '0.72rem',
            fontWeight: 700,
            color: '#475569',
            display: 'block',
            marginBottom: '3px',
          }}
        >
          Signature Date :{reqMark(dateCode)}
        </label>
        <DateInput
          name={`signatureDate-${idx}`}
          aria-label="Signatory signature date"
          data-field={dateCode}
          value={chosen || toIsoSignatureDate(todayDateStr)}
          // emptied while typing: the box would show today at once and eat the date being typed, so it goes back to today on leaving instead
          onValueChange={v => v && handleUpdateSignatory(idx, {signatureDate: v})}
          onBlur={e => !e.currentTarget.value && chosen && handleUpdateSignatory(idx, {signatureDate: '', dateCleared: true})}
          onFocus={() => highlightAllSignatureDates()}
          onClick={e => e.stopPropagation()}
          style={{padding: '6px 10px', fontSize: '0.8rem', color: '#0f172a', borderRadius: '4px', fontWeight: 700}}
        />
        <div style={{display: 'flex', alignItems: 'center', gap: '8px', marginTop: '4px', fontSize: '0.7rem'}}>
          {chosen ? (
            <button
              type="button"
              data-edit-only
              onClick={e => {
                e.stopPropagation();
                handleUpdateSignatory(idx, {signatureDate: '', dateCleared: true});
              }}
              style={{
                fontSize: '0.7rem',
                padding: '2px 8px',
                borderRadius: '4px',
                background: '#eff6ff',
                color: '#1d4ed8',
                border: '1px solid #bfdbfe',
                cursor: 'pointer',
                fontWeight: 700,
              }}
            >
              Reset to Today ({formatSignatureDateDisplay(todayDateStr)})
            </button>
          ) : (
            <span style={{color: '#64748b'}}>Today until the form is printed or a date is chosen</span>
          )}
        </div>
        <FieldRuleNote code={dateCode} value={chosen || toIsoSignatureDate(todayDateStr)} valueOf={paRowValueOf(sig)} />
      </div>
    </div>
  );
}
