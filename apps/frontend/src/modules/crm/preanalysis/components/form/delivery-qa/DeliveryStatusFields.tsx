/** Delivery status and delivery date. */
import {TextField} from '@/modules/crm/preanalysis/components/form/fields/TextField';

export function DeliveryStatusFields() {
  return (
    <div style={{display: 'grid', gridTemplateColumns: 'repeat(2, 1fr)', gap: '12px'}}>
      <TextField code="PRE-ANALYSIS-FORM.UNIT-DELIVERY-STATUS-QA-CHECK.DELIVERY-STATUS" label="Delivery Status" />
      <TextField code="PRE-ANALYSIS-FORM.UNIT-DELIVERY-STATUS-QA-CHECK.DELIVERY-DATE" label="Delivery Date" type="date" />
    </div>
  );
}
