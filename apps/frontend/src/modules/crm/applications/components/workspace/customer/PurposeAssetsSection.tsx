/** Customer section 05: financing purpose and the list of fixed assets (LiuGong vs non-LiuGong). */
import {FixedAssetsTable} from '@/modules/crm/applications/components/workspace/customer/purpose-assets/FixedAssetsTable';
import {FinancingPurposeColumn} from '@/modules/crm/applications/components/workspace/customer/purpose-assets/FinancingPurposeColumn';
import {useWorkspace} from '@/modules/crm/applications/components/workspace/WorkspaceContext';
import {AccordionSection} from '@/shared/ui/AccordionSection';
import {fapSectionStep, fapSectionTitle} from '@/modules/crm/fap/lib/fap-section-names';

export function PurposeAssetsSection() {
  const {openSections, toggleSection} = useWorkspace();
  return (
    <AccordionSection
      id="acc-fap-preview-sec-purpose-assets"
      dataSection="purpose-assets"
      open={!!openSections['fap-preview-sec-purpose-assets']}
      onToggle={() => toggleSection('fap-preview-sec-purpose-assets')}
      step={fapSectionStep('fap-preview-sec-purpose-assets')}
      title={fapSectionTitle('fap-preview-sec-purpose-assets')}
    >
      <div
        style={{
          display: 'flex',
          flexDirection: 'column',
          gap: '16px',
        }}
      >
        {/* Top: Tujuan Pembiayaan / Financing Purpose */}
        <FinancingPurposeColumn />

        {/* Bottom: List Fixed Assets Table */}
        <FixedAssetsTable />
      </div>
    </AccordionSection>
  );
}
