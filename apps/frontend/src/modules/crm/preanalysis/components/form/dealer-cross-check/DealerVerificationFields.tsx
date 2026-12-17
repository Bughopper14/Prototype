/** Dealer verification, terms of payment and the LMI internal AR check. */
import {TextField} from '@/modules/crm/preanalysis/components/form/fields/TextField';
import {usePreAnalysisContext} from '@/modules/crm/preanalysis/components/PreAnalysisContext';
import {FieldRuleNote} from '@/shared/ui/FieldRuleNote';

export function DealerVerificationFields() {
  const {data, updateField, scrollToPreviewElement, reqMark} = usePreAnalysisContext();
  return (
    <>
      <div>
        <label
          style={{
            fontSize: '0.75rem',
            fontWeight: 700,
            color: '#475569',
            display: 'flex',
            justifyContent: 'space-between',
          }}
        >
          <span>Dealer Check{reqMark('PRE-ANALYSIS-FORM.CROSS-CHECK-WITH-DEALER-LMI.DEALER-CHECK')}</span>
          <span style={{fontSize: '0.68rem', color: '#1e40af', fontWeight: 700}}>Dealer Verification</span>
        </label>
        <input aria-label="Dealer check"
          type="text"
          name="dealerCheck"
          data-field="PRE-ANALYSIS-FORM.CROSS-CHECK-WITH-DEALER-LMI.DEALER-CHECK"
          value={data.dealerCheck || ''}
          onChange={e => updateField('dealerCheck', e.target.value)}
          onFocus={() => scrollToPreviewElement('preana-preview-cell-dealerCheck')}
          style={{
            width: '100%',
            padding: '6px 10px',
            fontSize: '0.8rem',
            borderRadius: '4px',
            border: '1px solid #cbd5e1',
          }}
        />
        <FieldRuleNote code="PRE-ANALYSIS-FORM.CROSS-CHECK-WITH-DEALER-LMI.DEALER-CHECK" value={data.dealerCheck || ''} />
      </div>
      <div style={{display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(min(100%, 210px), 1fr))', gap: '12px'}}>
        <TextField code="PRE-ANALYSIS-FORM.CROSS-CHECK-WITH-DEALER-LMI.TOP-DEALER-TO-CUSTOMER" label="TOP from Dealer to Customer" />
        <TextField code="PRE-ANALYSIS-FORM.CROSS-CHECK-WITH-DEALER-LMI.TOP-LMI-TO-DEALER" label="TOP from LMI to Dealer" />
      </div>
      <TextField code="PRE-ANALYSIS-FORM.CROSS-CHECK-WITH-DEALER-LMI.LMI-AR-CHECK" label="LMI Internal AR Check" />
    </>
  );
}
