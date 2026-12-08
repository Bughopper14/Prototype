/** Section 4: equipment possibility of success. */
import {EquipmentFitFields} from '@/modules/crm/preanalysis/components/form/equipment/EquipmentFitFields';
import {UnitCompositionField} from '@/modules/crm/preanalysis/components/form/equipment/UnitCompositionField';
import {ExperienceFields} from '@/modules/crm/preanalysis/components/form/equipment/ExperienceFields';
import {AccordionSection} from '@/modules/crm/preanalysis/components/form/AccordionSection';
import {paSectionStep, paSectionTitle} from '@/modules/crm/preanalysis/lib/pa-section-names';

export function EquipmentSection() {
  return (
    <AccordionSection
      id="sec4"
      step={paSectionStep('4')}
      title={paSectionTitle('4')}
      contentStyle={{padding: '14px', display: 'flex', flexDirection: 'column', gap: '12px'}}
    >
      <EquipmentFitFields />

      <UnitCompositionField />

      <ExperienceFields />
    </AccordionSection>
  );
}
