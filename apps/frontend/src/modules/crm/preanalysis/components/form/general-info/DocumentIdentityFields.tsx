/** Section 1 in the order of the document: customer / project and tax ID (then the lead and contact fields), and later the Pre-Analysis date. The numbers are in the identity box above. */
import {TextField} from '@/modules/crm/preanalysis/components/form/fields/TextField';
import {INPUT_BASE_WHITE, LABEL_BLOCK} from '@/modules/crm/preanalysis/components/form/fields/field-styles';
import {usePreAnalysisContext} from '@/modules/crm/preanalysis/components/PreAnalysisContext';
import {FieldRuleNote} from '@/shared/ui/FieldRuleNote';

export function DocumentIdentityFields() {
  const {data, scrollToPreviewElement, reqMark} = usePreAnalysisContext();
  return (
    <>
      {/* locked like Company Name in the FAP form and Tax ID below: looks open, cannot be typed in */}
      <div style={{gridColumn: '1 / -1', minWidth: 0}}>
        <label style={LABEL_BLOCK}>
          Customer / Project{reqMark('PRE-ANALYSIS-FORM.GENERAL-INFORMATION.CUSTOMER-PROJECT-NAME')}
        </label>
        <input
          aria-label="Customer / Project"
          type="text"
          name="customerProjectName"
          data-field="PRE-ANALYSIS-FORM.GENERAL-INFORMATION.CUSTOMER-PROJECT-NAME"
          value={data.customerProjectName || ''}
          readOnly
          tabIndex={-1}
          onFocus={() => scrollToPreviewElement('preana-preview-cell-customerProjectName')}
          style={{...INPUT_BASE_WHITE, cursor: 'not-allowed'}}
        />
        <FieldRuleNote
          code="PRE-ANALYSIS-FORM.GENERAL-INFORMATION.CUSTOMER-PROJECT-NAME"
          value={data.customerProjectName || ''}
        />
      </div>
      {/* the NPWP is the one of the application (it is not stored in the Pre-Analysis), so it is only shown */}
      <div style={{gridColumn: '1 / -1', minWidth: 0}}>
        <label
          style={{
            fontSize: '0.75rem',
            fontWeight: 700,
            color: '#475569',
            display: 'block',
            marginBottom: '4px',
          }}
        >
          Tax ID (NPWP){reqMark('PRE-ANALYSIS-FORM.GENERAL-INFORMATION.TAX-ID')}
        </label>
        {/* looks like the other inputs; it cannot be typed in */}
        <input
          aria-label="Tax ID (NPWP)"
          type="text"
          name="taxId"
          data-field="PRE-ANALYSIS-FORM.GENERAL-INFORMATION.TAX-ID"
          value={data.taxId || ''}
          placeholder="Company NPWP is uploaded in FAP Form and Auto Inputted Here"
          readOnly
          tabIndex={-1}
          onFocus={() => scrollToPreviewElement('preana-preview-cell-taxId')}
          style={{...INPUT_BASE_WHITE, cursor: 'not-allowed'}}
        />
        <FieldRuleNote code="PRE-ANALYSIS-FORM.GENERAL-INFORMATION.TAX-ID" value={data.taxId || ''} />
      </div>
    </>
  );
}

/** The document has the Pre-Analysis date after the PICs and before the equity. */
export function PreAnalysisDateField() {
  return (
    <TextField
      code="PRE-ANALYSIS-FORM.GENERAL-INFORMATION.PRE-ANALYSIS-DATE"
      label="Pre-Analysis Date"
      type="date"
      labelStyle={LABEL_BLOCK}
      inputStyle={INPUT_BASE_WHITE}
      emptyIfMissing
      wrapperStyle={{gridColumn: '1 / -1'}}
    />
  );
}
