/** UBO and company background. */
import {UboEntriesField} from '@/features/pre-analysis/components/form/customer-group/UboEntriesField';
import {PreAnalysisRichEditor} from '@/features/pre-analysis/components/PreAnalysisRichEditor';
import {usePreAnalysisContext} from '@/features/pre-analysis/components/PreAnalysisContext';

export function CompanyBackgroundFields() {
  const {data, updateField, scrollToPreviewElement, reqMark} = usePreAnalysisContext();
  return (
    <>
      <UboEntriesField />
      <div>
        <label style={{fontSize: '0.75rem', fontWeight: 700, color: '#475569'}}>
          Company Background (Entity, Group Profile & Key Milestones){reqMark('companyBackground')}
        </label>
        <PreAnalysisRichEditor
          value={data.companyBackground || ''}
          onChange={val => updateField('companyBackground', val)}
          onFocus={() => scrollToPreviewElement('preana-preview-cell-companyBackground')}
          height={280}
          dataField="companyBackground"
        />
      </div>
    </>
  );
}
