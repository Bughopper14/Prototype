/** Customer section 09: financial statements (figures in IDR; how many fiscal years is a business rule of Fiscal Year). */
import {useWorkspace} from '@/modules/crm/applications/components/workspace/WorkspaceContext';
import {FinancialStatementsCarousel} from '@/modules/crm/applications/components/workspace/customer/FinancialStatementsCarousel';
import {AccordionSection} from '@/shared/ui/AccordionSection';
import {fapSectionStep, fapSectionTitle} from '@/modules/crm/fap/lib/fap-section-names';

export function FinancialStatementsSection() {
  const {openSections, toggleSection} = useWorkspace();
  return (
    <AccordionSection
      id="acc-fap-preview-sec-financial"
      dataSection="financial"
      open={!!openSections['fap-preview-sec-financial']}
      onToggle={() => toggleSection('fap-preview-sec-financial')}
      step={fapSectionStep('fap-preview-sec-financial')}
      title={fapSectionTitle('fap-preview-sec-financial')}
    >
      <FinancialStatementsCarousel />
    </AccordionSection>
  );
}
