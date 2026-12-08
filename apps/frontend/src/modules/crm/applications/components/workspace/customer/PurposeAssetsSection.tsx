/** Customer section 05: financing purpose and the list of fixed assets (LiuGong vs non-LiuGong). */
import {FixedAssetsTable} from '@/modules/crm/applications/components/workspace/customer/purpose-assets/FixedAssetsTable';
import {FinancingPurposeColumn} from '@/modules/crm/applications/components/workspace/customer/purpose-assets/FinancingPurposeColumn';
import {useWorkspace} from '@/modules/crm/applications/components/workspace/WorkspaceContext';
import {Eye} from 'lucide-react';
import {AccordionSection} from '@/shared/ui/AccordionSection';
import {fapSectionStep, fapSectionTitle} from '@/modules/crm/fap/lib/fap-section-names';

export function PurposeAssetsSection() {
  const {draft, openSections, setOpenSections, handleTriggerSync, toggleSection} = useWorkspace();
  return (
    <AccordionSection
      id="acc-fap-preview-sec-purpose-assets"
      dataSection="purpose-assets"
      open={!!openSections['fap-preview-sec-purpose-assets']}
      onToggle={() => toggleSection('fap-preview-sec-purpose-assets')}
      step={fapSectionStep('fap-preview-sec-purpose-assets')}
      title={fapSectionTitle('fap-preview-sec-purpose-assets')}
      subtitle="Financing purpose and summary of fixed asset ownership (LiuGong vs Non-LiuGong)"
      badge={{text: <>{(Number(draft.assetSummaryHeLiuGong) || 0) +
                  (Number(draft.assetSummaryTruckLiuGong) || 0) +
                  (Number(draft.assetSummaryHeNonLiuGong) || 0) +
                  (Number(draft.assetSummaryTruckNonLiuGong) || 0)}{' '}
                Total Units</>, success: !!((Number(draft.assetSummaryHeLiuGong) || 0) + (Number(draft.assetSummaryTruckLiuGong) || 0) + (Number(draft.assetSummaryHeNonLiuGong) || 0) + (Number(draft.assetSummaryTruckNonLiuGong) || 0) > 0)}}
      actions={
        <button
          type="button"
          className="fap-acc-sync-btn"
          title="Sync preview document to this section"
          onClick={e => {
            e.stopPropagation();
            handleTriggerSync('fap-preview-sec-purpose-assets');
            setOpenSections(s => ({...s, ['fap-preview-sec-purpose-assets']: true}));
          }}
        >
          <Eye size={12} /> Sync View
        </button>
      }
    >
      <div
        style={{
          display: 'grid',
          gridTemplateColumns: 'repeat(auto-fit, minmax(320px, 1fr))',
          gap: '16px',
          alignItems: 'start',
        }}
      >
        {/* Left: Tujuan Pembiayaan / Financing Purpose */}
        <FinancingPurposeColumn />

        {/* Right: List Fixed Assets Table */}
        <FixedAssetsTable />
      </div>
    </AccordionSection>
  );
}
