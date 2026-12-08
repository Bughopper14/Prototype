/** Customer section 08: facility proposed, terms & conditions, unit realization plan, notes and document requirements. */
import {useWorkspace} from '@/modules/crm/applications/components/workspace/WorkspaceContext';
import {DocumentRequirementsCard} from '@/modules/crm/applications/components/workspace/customer/proposal/DocumentRequirementsCard';
import {FacilityProposedCard} from '@/modules/crm/applications/components/workspace/customer/proposal/FacilityProposedCard';
import {ProposalNotesCard} from '@/modules/crm/applications/components/workspace/customer/proposal/ProposalNotesCard';
import {TermsAndConditionsCard} from '@/modules/crm/applications/components/workspace/customer/proposal/TermsAndConditionsCard';
import {UnitRealizationPlanCard} from '@/modules/crm/applications/components/workspace/customer/proposal/UnitRealizationPlanCard';
import {Eye} from 'lucide-react';
import {AccordionSection} from '@/shared/ui/AccordionSection';
import {fapSectionStep, fapSectionTitle} from '@/modules/crm/fap/lib/fap-section-names';

export function FinancingProposalSection() {
  const {draft, setOpenSections, handleTriggerSync, toggleSection, openSections} = useWorkspace();
  return (
    <AccordionSection
      id="acc-fap-preview-sec-proposal"
      dataSection="proposal"
      open={!!openSections['fap-preview-sec-proposal']}
      onToggle={() => toggleSection('fap-preview-sec-proposal')}
      step={fapSectionStep('fap-preview-sec-proposal')}
      title={fapSectionTitle('fap-preview-sec-proposal')}
      subtitle="Facility proposed, terms & conditions, unit realization plan, and document requirements"
      badge={{text: <>{draft.financingProposal?.facilityProposed?.units?.length || 0} Units</>}}
      actions={
        <button
          type="button"
          className="fap-acc-sync-btn"
          title="Sync preview document to this section"
          onClick={e => {
            e.stopPropagation();
            handleTriggerSync('fap-preview-sec-proposal');
            setOpenSections(s => ({...s, ['fap-preview-sec-proposal']: true}));
          }}
        >
          <Eye size={12} /> Sync View
        </button>
      }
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
