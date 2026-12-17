/** Equipment-to-job fit and utilization against the project duration. */
import {TextField} from '@/modules/crm/preanalysis/components/form/fields/TextField';

export function EquipmentFitFields() {
  return (
    <div style={{display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(min(100%, 210px), 1fr))', gap: '12px'}}>
      <TextField code="PRE-ANALYSIS-FORM.EQUIPMENT-POSSIBILITY-OF-SUCCESS.EQUIPMENT-JOB-FIT" label="Equipment-to-Job Fit" />
      <TextField code="PRE-ANALYSIS-FORM.EQUIPMENT-POSSIBILITY-OF-SUCCESS.UTILIZATION-DURATION" label="Utilization vs Project Duration" />
    </div>
  );
}
