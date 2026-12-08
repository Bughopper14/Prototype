/** Customer section 09: financial statements (max. three fiscal years, figures in IDR). */
import {useWorkspace} from '@/modules/crm/applications/components/workspace/WorkspaceContext';
import {FinancialStatementsCarousel} from '@/modules/crm/applications/components/workspace/customer/FinancialStatementsCarousel';
import {Eye} from 'lucide-react';
import {AccordionSection} from '@/shared/ui/AccordionSection';
import {fapSectionStep, fapSectionTitle} from '@/modules/crm/fap/lib/fap-section-names';

export function FinancialStatementsSection() {
  const {draft, openSections, setOpenSections, handleTriggerSync, toggleSection} = useWorkspace();
  return (
    <AccordionSection
      id="acc-fap-preview-sec-financial"
      dataSection="financial"
      open={!!openSections['fap-preview-sec-financial']}
      onToggle={() => toggleSection('fap-preview-sec-financial')}
      step={fapSectionStep('fap-preview-sec-financial')}
      title={fapSectionTitle('fap-preview-sec-financial')}
      subtitle="Three years of financial performance. All figures in IDR (Max. 3 fiscal years)"
      badge={{text: <>{draft.financialStatements?.length || 0} Fiscal Years</>, success: !!((draft.financialStatements?.length || 0) > 0)}}
      actions={
        <button
          type="button"
          className="fap-acc-sync-btn"
          title="Sync preview document to this section"
          onClick={e => {
            e.stopPropagation();
            handleTriggerSync('fap-preview-sec-financial');
            setOpenSections(s => ({...s, ['fap-preview-sec-financial']: true}));
          }}
        >
          <Eye size={12} /> Sync View
        </button>
      }
    >
      <FinancialStatementsCarousel />
    </AccordionSection>
  );
}
