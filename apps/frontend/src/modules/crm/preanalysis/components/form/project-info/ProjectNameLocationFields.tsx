/** Project name and location. */
import {TextField} from '@/modules/crm/preanalysis/components/form/fields/TextField';

export function ProjectNameLocationFields() {
  return (
    <div style={{display: 'grid', gridTemplateColumns: 'repeat(2, 1fr)', gap: '12px'}}>
      <TextField name="projectName" label="Project Name" emptyIfMissing />
      <TextField name="projectLocation" label="Project Location" emptyIfMissing />
      <TextField
        name="projectAddress"
        label="Project Address"
        emptyIfMissing
        wrapperStyle={{gridColumn: 'span 2'}}
      />
    </div>
  );
}
