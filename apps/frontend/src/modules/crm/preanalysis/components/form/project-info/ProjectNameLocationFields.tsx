/** Project name and location. */
import {TextField} from '@/modules/crm/preanalysis/components/form/fields/TextField';

export function ProjectNameLocationFields() {
  return (
    <div style={{display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(min(100%, 210px), 1fr))', gap: '12px'}}>
      <TextField code="PRE-ANALYSIS-FORM.PROJECT-INFORMATION.PROJECT-NAME" label="Project Name" emptyIfMissing />
      <TextField code="PRE-ANALYSIS-FORM.PROJECT-INFORMATION.PROJECT-LOCATION" label="Project Location" emptyIfMissing />
      <TextField
        code="PRE-ANALYSIS-FORM.PROJECT-INFORMATION.PROJECT-ADDRESS"
        label="Project Address"
        emptyIfMissing
        wrapperStyle={{gridColumn: '1 / -1'}}
      />
    </div>
  );
}
