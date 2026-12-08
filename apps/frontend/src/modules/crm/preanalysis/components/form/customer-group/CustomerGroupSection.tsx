/** Section 3: customer and group background. */
import {CompanyBackgroundFields} from '@/modules/crm/preanalysis/components/form/customer-group/CompanyBackgroundFields';
import {UboInformationField} from '@/modules/crm/preanalysis/components/form/customer-group/UboInformationField';
import {MilestonesField} from '@/modules/crm/preanalysis/components/form/customer-group/MilestonesField';
import {ExistingFincoBackupField} from '@/modules/crm/preanalysis/components/form/customer-group/ExistingFincoBackupField';
import {AccordionSection} from '@/modules/crm/preanalysis/components/form/AccordionSection';
import {paSectionStep, paSectionTitle} from '@/modules/crm/preanalysis/lib/pa-section-names';

export function CustomerGroupSection() {
  return (
    <AccordionSection
      id="sec3"
      step={paSectionStep('3')}
      title={paSectionTitle('3')}
      contentStyle={{padding: '14px', display: 'flex', flexDirection: 'column', gap: '12px'}}
    >
      <CompanyBackgroundFields />
      <UboInformationField />

      <MilestonesField />
      <ExistingFincoBackupField />
    </AccordionSection>
  );
}
