/** UBO and company background. */
import {UboEntriesField} from '@/modules/crm/preanalysis/components/form/customer-group/UboEntriesField';
import {PreAnalysisRichEditor} from '@/modules/crm/preanalysis/components/PreAnalysisRichEditor';
import {usePreAnalysisContext} from '@/modules/crm/preanalysis/components/PreAnalysisContext';

export function CompanyBackgroundFields() {
  const {data, updateField, scrollToPreviewElement, reqMark} = usePreAnalysisContext();
  return (
    <>
      <UboEntriesField />
      <div>
        <label style={{fontSize: '0.75rem', fontWeight: 700, color: '#475569'}}>
          Company Background (Entity, Group Profile & Key Milestones){reqMark('PRE-ANALYSIS-FORM.CUSTOMER-GROUP-BACKGROUND.COMPANY-BACKGROUND')}
        </label>
        <PreAnalysisRichEditor
          value={data.companyBackground || ''}
          onChange={val => updateField('companyBackground', val)}
          onFocus={() => scrollToPreviewElement('preana-preview-cell-companyBackground')}
          height={280}
          dataField="PRE-ANALYSIS-FORM.CUSTOMER-GROUP-BACKGROUND.COMPANY-BACKGROUND"
        />
      </div>
    </>
  );
}
