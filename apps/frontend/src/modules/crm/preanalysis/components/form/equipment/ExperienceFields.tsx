/** Prior LiuGong experience and service agreement / FMC. */
import {TextField} from '@/modules/crm/preanalysis/components/form/fields/TextField';

export function ExperienceFields() {
  return (
    <div style={{display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(min(100%, 210px), 1fr))', gap: '12px'}}>
      <TextField code="PRE-ANALYSIS-FORM.EQUIPMENT-POSSIBILITY-OF-SUCCESS.PRIOR-LIUGONG-EXPERIENCE" label="Prior LiuGong Experience" />
      <TextField code="PRE-ANALYSIS-FORM.EQUIPMENT-POSSIBILITY-OF-SUCCESS.SERVICE-AGREEMENT-FMC" label="Have Service Agreement / FMC" />
    </div>
  );
}
