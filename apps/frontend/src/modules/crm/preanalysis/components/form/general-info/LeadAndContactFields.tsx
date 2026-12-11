/** Lead source, customer area and the dealer, LMI, LFI and customer contacts. */
import {TextField} from '@/modules/crm/preanalysis/components/form/fields/TextField';
import {
  INPUT_BASE_WHITE,
  LABEL_BLOCK,
  LABEL_INLINE_FLEX,
} from '@/modules/crm/preanalysis/components/form/fields/field-styles';

export function LeadAndContactFields() {
  return (
    <>
      <TextField code="PRE-ANALYSIS-FORM.GENERAL-INFORMATION.LEAD-SOURCE" label="Lead Source" labelStyle={LABEL_BLOCK} />
      <TextField
        code="PRE-ANALYSIS-FORM.GENERAL-INFORMATION.CUSTOMER-AREA"
        label="Customer Area"
        labelStyle={LABEL_BLOCK}
        inputStyle={INPUT_BASE_WHITE}
        emptyIfMissing
      />
      <TextField code="PRE-ANALYSIS-FORM.GENERAL-INFORMATION.DEALER-PIC" label="Dealer PIC" labelStyle={LABEL_INLINE_FLEX} />
      <TextField code="PRE-ANALYSIS-FORM.GENERAL-INFORMATION.LMI-PIC" label="LMI PIC" labelStyle={LABEL_INLINE_FLEX} />
      <TextField code="PRE-ANALYSIS-FORM.GENERAL-INFORMATION.LFI-PIC" label="LFI PIC" labelStyle={LABEL_INLINE_FLEX} />
      <TextField code="PRE-ANALYSIS-FORM.GENERAL-INFORMATION.CUSTOMER-PIC" label="Customer PIC" labelStyle={LABEL_INLINE_FLEX} />
    </>
  );
}
