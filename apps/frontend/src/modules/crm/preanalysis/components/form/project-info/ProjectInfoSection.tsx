/** Section 2: project information. */
import {ProjectNameLocationFields} from '@/modules/crm/preanalysis/components/form/project-info/ProjectNameLocationFields';
import {ProjectGroupLists} from '@/modules/crm/preanalysis/components/form/project-info/ProjectGroupLists';
import {CustomerRoleFields} from '@/modules/crm/preanalysis/components/form/project-info/CustomerRoleFields';
import {ProjectStatusField} from '@/modules/crm/preanalysis/components/form/project-info/ProjectStatusField';
import {InvestmentPlanField} from '@/modules/crm/preanalysis/components/form/project-info/InvestmentPlanField';
import {FinancingSchemeField} from '@/modules/crm/preanalysis/components/form/project-info/FinancingSchemeField';
import {AccordionSection} from '@/modules/crm/preanalysis/components/form/AccordionSection';
import {paSectionStep, paSectionTitle} from '@/modules/crm/preanalysis/lib/pa-section-names';

export function ProjectInfoSection() {
  return (
    <AccordionSection
      id="sec2"
      step={paSectionStep('2')}
      title={paSectionTitle('2')}
      contentStyle={{padding: '14px', display: 'flex', flexDirection: 'column', gap: '12px'}}
    >
      <ProjectNameLocationFields />

      <ProjectGroupLists />

      <CustomerRoleFields />

      <ProjectStatusField />

      <InvestmentPlanField />
      <FinancingSchemeField />
    </AccordionSection>
  );
}
