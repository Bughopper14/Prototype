/** Section 6: cross-check with the dealer / LMI. */
import {DealerVerificationFields} from '@/modules/crm/preanalysis/components/form/dealer-cross-check/DealerVerificationFields';
import {EntitySlikReviews} from '@/modules/crm/preanalysis/components/form/dealer-cross-check/EntitySlikReviews';
import {AccordionSection} from '@/modules/crm/preanalysis/components/form/AccordionSection';
import {paSectionStep, paSectionTitle} from '@/modules/crm/preanalysis/lib/pa-section-names';

export function DealerCrossCheckSection() {
  return (
    <AccordionSection
      id="sec6"
      step={paSectionStep('6')}
      title={paSectionTitle('6')}
      contentStyle={{padding: '14px', display: 'flex', flexDirection: 'column', gap: '12px'}}
    >
      <DealerVerificationFields />
      <EntitySlikReviews />
    </AccordionSection>
  );
}
