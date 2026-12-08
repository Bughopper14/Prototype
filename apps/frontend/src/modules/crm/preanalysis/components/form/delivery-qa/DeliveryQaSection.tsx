/** Section 5: unit delivery status and QA check. */
import {DeliveryStatusFields} from '@/modules/crm/preanalysis/components/form/delivery-qa/DeliveryStatusFields';
import {QaIlinkCommentField} from '@/modules/crm/preanalysis/components/form/delivery-qa/QaIlinkCommentField';
import {QaConclusionField} from '@/modules/crm/preanalysis/components/form/delivery-qa/QaConclusionField';
import {AccordionSection} from '@/modules/crm/preanalysis/components/form/AccordionSection';
import {paSectionStep, paSectionTitle} from '@/modules/crm/preanalysis/lib/pa-section-names';

export function DeliveryQaSection() {
  return (
    <AccordionSection
      id="sec5"
      step={paSectionStep('5')}
      title={paSectionTitle('5')}
      contentStyle={{padding: '14px', display: 'flex', flexDirection: 'column', gap: '12px'}}
    >
      <DeliveryStatusFields />
      <QaIlinkCommentField />
      <QaConclusionField />
    </AccordionSection>
  );
}
