/** One field of a Terms & Conditions column: free text, or a pick from options/master-data. */
import {ClearableSelect} from '@/shared/ui/ClearableSelect';
import {RequiredStar} from '@/shared/ui/RequiredStar';
import {useWorkspace} from '@/modules/crm/applications/components/workspace/WorkspaceContext';
import {useMasterData} from '@/shared/master-data';
import type {
  TermsFieldConfig,
  TermsGroupKey,
} from '@/modules/crm/applications/components/workspace/customer/proposal/terms-config';
import {onlyKeys} from '@/shared/ui/fields/field-rules';
import {FORM_SECTION} from '@liugong/shared';

const DIGITS_ONLY_TERMS_KEYS = new Set(['securityDeposit', 'interestRate', 'tenor']);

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
    value =
      draft.financingProposal?.facilityProposed?.currencyChoice ||
      draft.proposal?.currency ||
      '';
  }

  const normalizedValue = field.normalizeValue ? field.normalizeValue(value) : value;
  const isDigitsOnly = DIGITS_ONLY_TERMS_KEYS.has(field.key);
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
    <div className="field-group" data-field={field.dataField} style={{display: 'flex', flexDirection: 'column', width: '100%'}}>
      <label className="field-label" style={LABEL_STYLE}>
        {field.label}
        <RequiredStar field={field.dataField} section={FORM_SECTION.PROPOSAL} />
      </label>
      {selectOptions ? (
        <ClearableSelect
          id={`fap-form-${field.dataField}`}
          dataField={field.dataField}
          className="field-input"
          style={{width: '100%', boxSizing: 'border-box'}}
          value={normalizedValue}
          disabled={!canProposal}
          options={
            value && !selectOptions.some(o => o.value === normalizedValue)
              ? [...selectOptions, {value, label: value}]
              : selectOptions
          }
          onFocus={() => handleTriggerFieldSync(field.dataField, 'proposal')}
          onChange={handleFieldChange}
        />
      ) : (
        <input
          type="text"
          id={`fap-form-${field.dataField}`}
          data-field={field.dataField}
          className="field-input"
          style={{width: '100%', boxSizing: 'border-box'}}
          inputMode={isDigitsOnly ? 'numeric' : undefined}
          pattern={isDigitsOnly ? '[0-9]*' : undefined}
          value={value}
          disabled={!canProposal}
          onFocus={() => handleTriggerFieldSync(field.dataField, 'proposal')}
          onKeyDown={isDigitsOnly ? onlyKeys('digits') : undefined}
          onPaste={
            isDigitsOnly
              ? e => {
                  e.preventDefault();
                  const pasted = (e.clipboardData.getData('text') || '').replace(/\D/g, '');
                  if (!pasted) return;
                  const input = e.currentTarget;
                  const start = input.selectionStart ?? 0;
                  const end = input.selectionEnd ?? 0;
                  const nextVal = (value.slice(0, start) + pasted + value.slice(end)).replace(/\D/g, '');
                  handleFieldChange(nextVal);
                }
              : undefined
          }
          onChange={e => handleFieldChange(isDigitsOnly ? e.target.value.replace(/\D/g, '') : e.target.value)}
        />
      )}
    </div>
  );
}
