/** Full name and position / department of a signatory. */
import {usePreAnalysisContext} from '@/modules/crm/preanalysis/components/PreAnalysisContext';
import type {SignatoryItem} from '@/modules/crm/preanalysis/lib/types';
import {EntryInput} from '@/shared/ui/EntryControls';
import {FieldRuleNote} from '@/shared/ui/FieldRuleNote';

export function SignatoryNameFields({sig, idx}: {sig: SignatoryItem; idx: number}) {
  const {handleUpdateSignatory, triggerSignatorySync, reqMark} = usePreAnalysisContext();
  const roleCode =
    idx === 0 || /propose/i.test(sig.role)
      ? 'PRE-ANALYSIS-FORM.EXPERT-JUDGEMENT-CONCLUSION.PROPOSED-BY'
      : idx === 1 || /review/i.test(sig.role)
        ? 'PRE-ANALYSIS-FORM.EXPERT-JUDGEMENT-CONCLUSION.REVIEWED-BY'
        : idx === 2 || /approve/i.test(sig.role)
          ? 'PRE-ANALYSIS-FORM.EXPERT-JUDGEMENT-CONCLUSION.APPROVED-BY'
          : null;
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
          Full Name :{roleCode ? reqMark(roleCode) : null}
        </label>
        <EntryInput
          textKind="PERSON_NAME"
          ariaLabel="Signatory full name"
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
        {roleCode && <FieldRuleNote code={roleCode} value={sig.name || ''} />}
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
          Position / Department :
        </label>
        <EntryInput
          ariaLabel="Signatory position or department"
          value={sig.position}
          onChange={v => handleUpdateSignatory(idx, {position: v})}
          onFocus={() => triggerSignatorySync(idx)}
          onClick={e => {
            e.stopPropagation();
            triggerSignatorySync(idx);
          }}
          style={{padding: '6px 10px', fontSize: '0.8rem', color: '#334155', borderRadius: '4px'}}
        />
      </div>
    </div>
  );
}
