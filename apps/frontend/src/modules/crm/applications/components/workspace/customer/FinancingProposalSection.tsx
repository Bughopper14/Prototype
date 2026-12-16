/** Customer section 08: facility proposed, terms & conditions, unit realization plan, notes and document requirements. */
import {useWorkspace} from '@/modules/crm/applications/components/workspace/WorkspaceContext';
import {DocumentRequirementsCard} from '@/modules/crm/applications/components/workspace/customer/proposal/DocumentRequirementsCard';
import {FacilityProposedCard} from '@/modules/crm/applications/components/workspace/customer/proposal/FacilityProposedCard';
import {ProposalNotesCard} from '@/modules/crm/applications/components/workspace/customer/proposal/ProposalNotesCard';
import {TermsAndConditionsCard} from '@/modules/crm/applications/components/workspace/customer/proposal/TermsAndConditionsCard';
import {UnitRealizationPlanCard} from '@/modules/crm/applications/components/workspace/customer/proposal/UnitRealizationPlanCard';
import {AccordionSection} from '@/shared/ui/AccordionSection';
import {fapSectionStep, fapSectionTitle} from '@/modules/crm/fap/lib/fap-section-names';

export function FinancingProposalSection() {
  const {toggleSection, openSections} = useWorkspace();
  return (
    <AccordionSection
      id="acc-fap-preview-sec-proposal"
      dataSection="proposal"
      open={!!openSections['fap-preview-sec-proposal']}
      onToggle={() => toggleSection('fap-preview-sec-proposal')}
      step={fapSectionStep('fap-preview-sec-proposal')}
      title={fapSectionTitle('fap-preview-sec-proposal')}
    >
      <div style={{display: 'flex', flexDirection: 'column', gap: '20px'}}>
        <FacilityProposedCard />
        <TermsAndConditionsCard />
        <UnitRealizationPlanCard />
        <ProposalNotesCard />
        <DocumentRequirementsCard />

      </div>
    </AccordionSection>
  );
}
