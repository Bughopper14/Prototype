/** Section 1 in the order of the document: customer / project and tax ID (then the lead and contact fields), and later the Pre-Analysis date. The numbers are in the identity box above. */
import {TextField} from '@/modules/crm/preanalysis/components/form/fields/TextField';
import {INPUT_BASE_WHITE, LABEL_BLOCK} from '@/modules/crm/preanalysis/components/form/fields/field-styles';
import {usePreAnalysisContext} from '@/modules/crm/preanalysis/components/PreAnalysisContext';
import {FieldRuleNote} from '@/shared/ui/FieldRuleNote';

export function DocumentIdentityFields() {
  const {data, scrollToPreviewElement, reqMark} = usePreAnalysisContext();
  return (
    <>
      <TextField
        code="PRE-ANALYSIS-FORM.GENERAL-INFORMATION.CUSTOMER-PROJECT-NAME"
        label="Customer / Project"
        labelStyle={LABEL_BLOCK}
        inputStyle={INPUT_BASE_WHITE}
        emptyIfMissing
        wrapperStyle={{gridColumn: '1 / -1'}}
      />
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
        {data.taxId ? (
          <input
            aria-label="Tax ID (NPWP)"
            type="text"
            name="taxId"
            data-field="PRE-ANALYSIS-FORM.GENERAL-INFORMATION.TAX-ID"
            className="preana-input-greyed-out"
            value={data.taxId}
            readOnly
            tabIndex={-1}
            onFocus={() => scrollToPreviewElement('preana-preview-cell-taxId')}
            style={{
              width: '100%',
              boxSizing: 'border-box',
              padding: '6px 10px',
              fontSize: '0.8rem',
              borderRadius: '4px',
              border: '1px solid #94a3b8',
              backgroundColor: '#cbd5e1',
              background: '#cbd5e1',
              color: '#1e293b',
              fontStyle: 'normal',
              cursor: 'not-allowed',
              fontWeight: 500,
            }}
          />
        ) : (
          <div
            role="textbox"
            aria-readonly="true"
            aria-label="Tax ID (NPWP)"
            data-field="PRE-ANALYSIS-FORM.GENERAL-INFORMATION.TAX-ID"
            className="preana-input-greyed-out"
            onClick={() => scrollToPreviewElement('preana-preview-cell-taxId')}
            style={{
              width: '100%',
              boxSizing: 'border-box',
              padding: '6px 10px',
              fontSize: '0.8rem',
              lineHeight: 1.35,
              borderRadius: '4px',
              border: '1px solid #94a3b8',
              backgroundColor: '#cbd5e1',
              background: '#cbd5e1',
              color: '#475569',
              fontStyle: 'italic',
              cursor: 'not-allowed',
              fontWeight: 500,
              whiteSpace: 'normal',
              overflowWrap: 'break-word',
              wordBreak: 'break-word',
            }}
          >
            Company NPWP is uploaded in FAP Form and Auto Inputted Here
          </div>
        )}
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
