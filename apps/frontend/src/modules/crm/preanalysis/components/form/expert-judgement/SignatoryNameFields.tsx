/** Full name and position / department of a signatory. */
import {usePreAnalysisContext} from '@/modules/crm/preanalysis/components/PreAnalysisContext';
import type {SignatoryItem} from '@/modules/crm/preanalysis/lib/types';
import {EntryInput} from '@/shared/ui/EntryControls';
import {FieldRuleNote} from '@/shared/ui/FieldRuleNote';

export function SignatoryNameFields({sig, idx}: {sig: SignatoryItem; idx: number}) {
  const {handleUpdateSignatory, triggerSignatorySync, reqMark} = usePreAnalysisContext();
  const roleKey =
    idx === 0 || /propose/i.test(sig.role)
      ? 'proposedBy'
      : idx === 1 || /review/i.test(sig.role)
        ? 'reviewedBy'
        : idx === 2 || /approve/i.test(sig.role)
          ? 'approvedBy'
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
          Full Name :{roleKey ? reqMark(roleKey) : null}
        </label>
        <EntryInput
          textKind="PERSON_NAME"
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
        {roleKey && <FieldRuleNote formCode="PRE-ANALYSIS-FORM" fieldKey={roleKey} value={sig.name || ''} />}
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
