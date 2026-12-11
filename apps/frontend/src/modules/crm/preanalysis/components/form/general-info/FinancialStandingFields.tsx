/** Equity, paid-up capital and source of repayment. */
import {TextField} from '@/modules/crm/preanalysis/components/form/fields/TextField';
import {LABEL_INLINE_FLEX} from '@/modules/crm/preanalysis/components/form/fields/field-styles';
import {stripHtmlTags} from '@/modules/crm/preanalysis/lib/text';
import {usePreAnalysisContext} from '@/modules/crm/preanalysis/components/PreAnalysisContext';
import {FieldRuleNote} from '@/shared/ui/FieldRuleNote';

export function FinancialStandingFields() {
  const {data, updateField, scrollToPreviewElement, reqMark} = usePreAnalysisContext();
  return (
    <>
      <TextField
        code="PRE-ANALYSIS-FORM.GENERAL-INFORMATION.EQUITY"
        label="Equity"
        type="amount"
        labelStyle={LABEL_INLINE_FLEX}
        wrapperStyle={{gridColumn: 'span 2'}}
      />
      <TextField code="PRE-ANALYSIS-FORM.GENERAL-INFORMATION.PAID-UP-CAPITAL" label="Paid up Capital" type="amount" labelStyle={LABEL_INLINE_FLEX} />
      <div>
        <label
          style={{
            fontSize: '0.75rem',
            fontWeight: 700,
            color: '#475569',
            display: 'inline-flex',
            alignItems: 'center',
            marginBottom: '4px',
          }}
        >
          Source of Repayment{reqMark('PRE-ANALYSIS-FORM.GENERAL-INFORMATION.SOURCE-OF-REPAYMENT')}
        </label>
        <input aria-label="Source of repayment"
          type="text"
          name="sourceOfRepayment"
          data-field="PRE-ANALYSIS-FORM.GENERAL-INFORMATION.SOURCE-OF-REPAYMENT"
          value={stripHtmlTags(data.sourceOfRepayment)}
          onChange={e => updateField('sourceOfRepayment', e.target.value)}
          onFocus={() => scrollToPreviewElement('preana-preview-cell-sourceOfRepayment')}
          style={{
            width: '100%',
            padding: '6px 10px',
            fontSize: '0.8rem',
            borderRadius: '4px',
            border: '1px solid #cbd5e1',
          }}
        />
        <FieldRuleNote code="PRE-ANALYSIS-FORM.GENERAL-INFORMATION.SOURCE-OF-REPAYMENT" value={data.sourceOfRepayment || ''} />
      </div>
    </>
  );
}
