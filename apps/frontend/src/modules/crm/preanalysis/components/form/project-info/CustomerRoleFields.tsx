/** Role of the customer, other contractors, project owner and bowheer information. */
import {TextField} from '@/modules/crm/preanalysis/components/form/fields/TextField';
import {PreAnalysisRichEditor} from '@/modules/crm/preanalysis/components/PreAnalysisRichEditor';
import {usePreAnalysisContext} from '@/modules/crm/preanalysis/components/PreAnalysisContext';

export function CustomerRoleFields() {
  const {data, updateField, scrollToPreviewElement, reqMark} = usePreAnalysisContext();
  return (
    <>
      <div style={{display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(min(100%, 210px), 1fr))', gap: '12px'}}>
        <TextField code="PRE-ANALYSIS-FORM.PROJECT-INFORMATION.CUSTOMER-ROLE" label="Role of Customer" />
        <TextField code="PRE-ANALYSIS-FORM.PROJECT-INFORMATION.OTHER-CONTRACTORS" label="Other Contractor work in the same bowheer" />
      </div>
      <div>
        <label style={{fontSize: '0.75rem', fontWeight: 700, color: '#475569'}}>
          Project Owner{reqMark('PRE-ANALYSIS-FORM.PROJECT-INFORMATION.PROJECT-OWNER')}
        </label>
        <PreAnalysisRichEditor
          value={data.projectOwner || ''}
          onChange={val => updateField('projectOwner', val)}
          onFocus={() => scrollToPreviewElement('preana-preview-cell-projectOwner')}
          height={120}
          dataField="PRE-ANALYSIS-FORM.PROJECT-INFORMATION.PROJECT-OWNER"
        />
      </div>
      <TextField code="PRE-ANALYSIS-FORM.PROJECT-INFORMATION.PROJECT-OWNER-MAIN-BUSINESS" label="Main Business of Project Owner" emptyIfMissing />
      <div>
        <label style={{fontSize: '0.75rem', fontWeight: 700, color: '#475569'}}>
          Bowheer Information{reqMark('PRE-ANALYSIS-FORM.PROJECT-INFORMATION.BOWHEER-INFO')}
        </label>
        <PreAnalysisRichEditor
          value={data.bowheerInfo || ''}
          onChange={val => updateField('bowheerInfo', val)}
          onFocus={() => scrollToPreviewElement('preana-preview-cell-bowheerInfo')}
          height={130}
          dataField="PRE-ANALYSIS-FORM.PROJECT-INFORMATION.BOWHEER-INFO"
        />
      </div>
    </>
  );
}
