/** Section 1: general information. */
import {ApplicationIdentityBox} from '@/modules/crm/preanalysis/components/form/general-info/ApplicationIdentityBox';
import {
  DocumentIdentityFields,
  PreAnalysisDateField,
} from '@/modules/crm/preanalysis/components/form/general-info/DocumentIdentityFields';
import {LeadAndContactFields} from '@/modules/crm/preanalysis/components/form/general-info/LeadAndContactFields';
import {FinancialStandingFields} from '@/modules/crm/preanalysis/components/form/general-info/FinancialStandingFields';
import {AccordionSection} from '@/modules/crm/preanalysis/components/form/AccordionSection';
import {paSectionStep, paSectionTitle} from '@/modules/crm/preanalysis/lib/pa-section-names';

export function GeneralInfoSection() {
  return (
    <AccordionSection
      id="sec1"
      step={paSectionStep('1')}
      title={paSectionTitle('1')}
      contentStyle={{padding: '14px', display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(min(100%, 210px), 1fr))', gap: '12px'}}
    >
      {/* the order of the document: customer / project, tax ID, (FAP No in the box), lead source ... customer PIC, date, equity, paid up capital, source of repayment */}
      <ApplicationIdentityBox />
      <DocumentIdentityFields />
      <LeadAndContactFields />
      <PreAnalysisDateField />
      <FinancialStandingFields />
    </AccordionSection>
  );
}
