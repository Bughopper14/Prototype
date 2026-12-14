/** Full name and position / department of a signatory. */
import {usePreAnalysisContext} from '@/modules/crm/preanalysis/components/PreAnalysisContext';
import type {SignatoryItem} from '@/modules/crm/preanalysis/lib/types';
import {EntryInput} from '@/shared/ui/EntryControls';
import {FieldRuleNote} from '@/shared/ui/FieldRuleNote';
import {paRowValueOf} from '@liugong/shared';

export function SignatoryNameFields({sig, idx}: {sig: SignatoryItem; idx: number}) {
  const {handleUpdateSignatory, triggerSignatorySync, reqMark} = usePreAnalysisContext();
  // every signatory has the same fields, whatever its role (user, 2026-12-11): the name and the position are columns of the list
  const nameCode = 'PRE-ANALYSIS-FORM.EXPERT-JUDGEMENT-CONCLUSION.SIGNATORY-NAME';
  const positionCode = 'PRE-ANALYSIS-FORM.EXPERT-JUDGEMENT-CONCLUSION.SIGNATORY-POSITION';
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
    </div>
  );
}
