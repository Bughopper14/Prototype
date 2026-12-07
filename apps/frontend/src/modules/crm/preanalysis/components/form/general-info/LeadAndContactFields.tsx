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
      <TextField
        name="leadSource"
        label="Lead Source"
        labelStyle={LABEL_BLOCK}
      />
      <TextField
        name="customerArea"
        label="Customer Area"
        labelStyle={LABEL_BLOCK}
        inputStyle={INPUT_BASE_WHITE}
        emptyIfMissing
      />
      <TextField
        name="dealerPic"
        label="Dealer PIC"
        labelStyle={LABEL_INLINE_FLEX}
      />
      <TextField
        name="lmiPic"
        label="LMI PIC"
        labelStyle={LABEL_INLINE_FLEX}
      />
      <TextField
        name="lfiPic"
        label="LFI PIC"
        labelStyle={LABEL_INLINE_FLEX}
      />
      <TextField
        name="customerPic"
        label="Customer PIC"
        labelStyle={LABEL_INLINE_FLEX}
      />
    </>
  );
}
