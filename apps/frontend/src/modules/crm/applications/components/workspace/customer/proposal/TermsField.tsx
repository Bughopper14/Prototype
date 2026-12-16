/** One field of a Terms & Conditions column: free text, or a pick from options/master-data. */
import {ClearableSelect} from '@/shared/ui/ClearableSelect';
import {RequiredStar} from '@/shared/ui/RequiredStar';
import {useWorkspace} from '@/modules/crm/applications/components/workspace/WorkspaceContext';
import {useMasterData} from '@/shared/master-data';
import type {
  TermsFieldConfig,
  TermsGroupKey,
} from '@/modules/crm/applications/components/workspace/customer/proposal/terms-config';
import {NumberInput} from '@/shared/ui/NumberInput';
import {FieldRuleNote} from '@/shared/ui/FieldRuleNote';
import {fieldKeyOfCode, numberField} from '@liugong/shared';

const LABEL_STYLE = {
  fontSize: '11px',
  minHeight: '28px',
  display: 'flex',
  alignItems: 'flex-end',
  lineHeight: 1.25,
  marginBottom: '4px',
  fontWeight: 700,
  color: '#475569',
} as const;

export function TermsField({group, field}: {group: TermsGroupKey; field: TermsFieldConfig}) {
  const {draft, setDraft, handleTriggerFieldSync, canProposal} = useWorkspace();
  const master = useMasterData();
  const isDisabled = !canProposal || group === ('termsUnassigned' as any);
  const terms = draft.financingProposal?.[group] as Record<string, string> | undefined;

  let value = '';
  const keysToTry = field.readKeys || [field.key];
  for (const k of keysToTry) {
    if (terms?.[k] !== undefined && terms?.[k] !== null && String(terms[k]).trim() !== '') {
      value = String(terms[k]);
      break;
    }
  }

  // Fallback for unassigned state: check if any group had a value
  if (!value && group === ('termsUnassigned' as any)) {
    const prop = draft.financingProposal || {};
    for (const g of ['termsFinancialLease', 'termsSaleAndLeaseBack', 'termsInstallmentFinancing'] as const) {
      const gTerms = prop[g] as Record<string, string> | undefined;
      for (const k of keysToTry) {
        if (gTerms?.[k] !== undefined && gTerms?.[k] !== null && String(gTerms[k]).trim() !== '') {
          value = String(gTerms[k]);
          break;
        }
      }
      if (value) break;
    }
  }

  // Fallback for currency: if empty in terms, fall back to facilityProposed currencyChoice
  if (!value && field.key === 'currency') {
    value = draft.financingProposal?.facilityProposed?.currencyChoice || draft.proposal?.currency || '';
  }

  const normalizedValue = field.normalizeValue ? field.normalizeValue(value) : value;
  // deposit, down payment, rate and tenor are number fields (field-types.ts): the rate takes decimals, the tenor whole months
  const isNumber = !!numberField(field.key);
  const selectOptions =
    field.key === 'paymentMethod' && (master.paymentMethod || []).length > 0
      ? (master.paymentMethod || [])
          .filter(x => x.active || x.value === normalizedValue)
          .map(x => ({value: x.value, label: `${x.name || x.value}${!x.active ? ' (Inactive)' : ''}`}))
      : field.options;

  const handleFieldChange = (val: string) => {
    const patch: Record<string, string> = {[field.key]: val};
    if (field.alsoWrite) {
      for (const ak of field.alsoWrite) {
        patch[ak] = val;
      }
    }
    setDraft((prev: any) => {
      const fp = prev.financingProposal || {};
      const nextFp: any = {
        ...fp,
        [group]: {...(fp[group] || {}), ...patch},
        ...(group !== ('termsUnassigned' as any)
          ? {
              termsUnassigned: {
                ...(fp.termsUnassigned || {}),
                ...patch,
              },
            }
          : {}),
      };
      if (field.key === 'currency') {
        nextFp.facilityProposed = {
          ...(nextFp.facilityProposed || {}),
          currencyChoice: val,
        };
      }
      return {
        ...prev,
        ...(field.key === 'currency' ? {proposal: {...(prev.proposal || {}), currency: val}} : {}),
        financingProposal: nextFp,
      };
    });
  };

  return (
    <div
      className="field-group"
      data-field={field.code}
      style={{display: 'flex', flexDirection: 'column', width: '100%'}}
    >
      <label className="field-label" style={LABEL_STYLE}>
        {field.label}
        <RequiredStar code={field.code} />
      </label>
      {selectOptions ? (
        <ClearableSelect
          id={`fap-form-${field.dataField}`}
          dataField={field.code}
          className="field-input terms-select-input"
          style={{width: '100%', boxSizing: 'border-box'}}
          value={normalizedValue}
          disabled={isDisabled}
          options={
            value && !selectOptions.some(o => o.value === normalizedValue)
              ? [...selectOptions, {value, label: value}]
              : selectOptions
          }
          onFocus={() => handleTriggerFieldSync(field.dataField, 'proposal')}
          onChange={handleFieldChange}
        />
      ) : isNumber ? (
        <NumberInput
          fieldKey={field.key}
          aria-label={field.label}
          id={`fap-form-${field.dataField}`}
          data-field={field.code}
          className="field-input"
          style={{width: '100%', boxSizing: 'border-box'}}
          value={value}
          disabled={isDisabled}
          onFocus={() => handleTriggerFieldSync(field.dataField, 'proposal')}
          onValueChange={handleFieldChange}
        />
      ) : (
        <input name={`terms-${field.dataField}`} aria-label={field.label}
          type="text"
          id={`fap-form-${field.dataField}`}
          data-field={field.code}
          className="field-input"
          style={{width: '100%', boxSizing: 'border-box'}}
          value={value}
          disabled={isDisabled}
          onFocus={() => handleTriggerFieldSync(field.dataField, 'proposal')}
          onChange={e => handleFieldChange(e.target.value)}
        />
      )}
      <div className="terms-field-note">
        <FieldRuleNote
          code={field.code}
          value={value}
          valueOf={code => (fieldKeyOfCode(code) === 'financingValue' ? draft.financingProposal?.facilityProposed?.financingValue ?? draft.proposal?.financingValue : undefined)}
        />
      </div>
    </div>
  );
}
