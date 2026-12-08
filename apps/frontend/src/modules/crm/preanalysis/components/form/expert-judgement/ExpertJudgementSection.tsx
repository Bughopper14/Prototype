/** Section 7: expert judgement conclusion. */
import {GoodProjectCustomerToggles} from '@/modules/crm/preanalysis/components/form/expert-judgement/GoodProjectCustomerToggles';
import {RecommendationField} from '@/modules/crm/preanalysis/components/form/expert-judgement/RecommendationField';
import {SuggestionsEditor} from '@/modules/crm/preanalysis/components/form/expert-judgement/SuggestionsEditor';
import {CompetitionTableEditor} from '@/modules/crm/preanalysis/components/form/expert-judgement/CompetitionTableEditor';
import {SignOffEditor} from '@/modules/crm/preanalysis/components/form/expert-judgement/SignOffEditor';
import {AccordionSection} from '@/modules/crm/preanalysis/components/form/AccordionSection';
import {paSectionStep, paSectionTitle} from '@/modules/crm/preanalysis/lib/pa-section-names';

export function ExpertJudgementSection() {
  return (
    <AccordionSection
      id="sec7"
      step={paSectionStep('7')}
      title={paSectionTitle('7')}
      contentStyle={{padding: '14px', display: 'flex', flexDirection: 'column', gap: '12px'}}
    >
      <GoodProjectCustomerToggles />

      <RecommendationField />

      <SuggestionsEditor />

      <CompetitionTableEditor />

      <SignOffEditor />
    </AccordionSection>
  );
}
