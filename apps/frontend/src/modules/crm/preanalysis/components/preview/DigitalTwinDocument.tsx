/** The Pre-Analysis document rendered 1:1 with the PDF, from the data being edited. */
import type {MouseEvent} from 'react';
import '@/modules/crm/preanalysis/pre-analysis-doc.css';
import {PreviewDocHeader} from '@/modules/crm/preanalysis/components/preview/PreviewDocHeader';
import {GeneralInfoPreview} from '@/modules/crm/preanalysis/components/preview/GeneralInfoPreview';
import {ProjectInfoPreview} from '@/modules/crm/preanalysis/components/preview/ProjectInfoPreview';
import {CustomerGroupPreview} from '@/modules/crm/preanalysis/components/preview/CustomerGroupPreview';
import {EquipmentPreview} from '@/modules/crm/preanalysis/components/preview/EquipmentPreview';
import {DeliveryQaPreview} from '@/modules/crm/preanalysis/components/preview/DeliveryQaPreview';
import {DealerCrossCheckPreview} from '@/modules/crm/preanalysis/components/preview/DealerCrossCheckPreview';
import {ExpertJudgementPreview} from '@/modules/crm/preanalysis/components/preview/ExpertJudgementPreview';
import {RecommendationPreview} from '@/modules/crm/preanalysis/components/preview/RecommendationPreview';
import {SuggestionsPreview} from '@/modules/crm/preanalysis/components/preview/SuggestionsPreview';
import {CompetitionPreview} from '@/modules/crm/preanalysis/components/preview/CompetitionPreview';
import {SignOffPreview} from '@/modules/crm/preanalysis/components/preview/SignOffPreview';
import {usePreAnalysisContext} from '@/modules/crm/preanalysis/components/PreAnalysisContext';

export function DigitalTwinDocument() {
  const {zoomLevel, handlePreviewCellClick} = usePreAnalysisContext();

  /**
   * A click on a label or anywhere in a row of the document goes to the field of that row in the form (the value cells have their own click: they are left to it).
   * The section of the row is the last section marker before it.
   */
  const onDocumentClick = (e: MouseEvent<HTMLDivElement>) => {
    const target = e.target as HTMLElement;
    if (target.closest('[id^="preana-preview-cell-"]')) return;
    const row = target.closest('tr');
    const cell = row?.querySelector('[id^="preana-preview-cell-"]');
    if (!row || !cell) return;
    let section: string | undefined;
    for (const marker of Array.from(e.currentTarget.querySelectorAll('[id^="preana-preview-sec-"]'))) {
      if (marker === row || marker.contains(row) || marker.compareDocumentPosition(row) & Node.DOCUMENT_POSITION_FOLLOWING) section = marker.id.replace('preana-preview-sec-', 'sec');
      else break;
    }
    handlePreviewCellClick(cell.id.replace('preana-preview-cell-', ''), section);
  };

  return (
    <div
      id="preana-digital-twin-doc"
      className="pre-analysis-digital-twin-doc"
      onClick={onDocumentClick}
      style={{
        width: '840px',
        minWidth: '840px',
        margin: '0 auto',
        zoom: zoomLevel,
        background: '#ffffff',
        boxShadow: '0 4px 24px rgba(15, 23, 42, 0.12)',
        border: '1px solid #cbd5e1',
        padding: '36px 40px',
        color: '#000000',
        boxSizing: 'border-box',
      }}
    >
      {/* Document Header */}
      <PreviewDocHeader />

      {/* Top Thick Navy Divider */}
      <div style={{height: '3px', background: '#1b365d', marginBottom: '8px'}} />

      {/* SECTION 1: 1. GENERAL INFORMATION TABLE */}
      <GeneralInfoPreview />

      {/* SECTION 2: 2. PROJECT INFORMATION */}
      <ProjectInfoPreview />

      {/* SECTION 3: 3. CUSTOMER & GROUP BACKGROUND */}
      <CustomerGroupPreview />

      {/* SECTION 4: 4. EQUIPMENT POSSIBILITY OF SUCCESS */}
      <EquipmentPreview />

      {/* SECTION 5: 5. UNIT DELIVERY STATUS & QA CHECK */}
      <DeliveryQaPreview />

      {/* SECTION 6: 6. CROSS-CHECK WITH DEALER / LMI (quick) */}
      <DealerCrossCheckPreview />

      {/* SECTION 7: 7. PRELIMINARY ASSESSMENT */}
      <ExpertJudgementPreview />

      {/* Recommendation Callout */}
      <RecommendationPreview />

      {/* Suggestion Bullet Points */}
      <SuggestionsPreview />

      {/* Competition Information Table */}
      <CompetitionPreview />

      {/* Approvals / Sign-off Footer - Multi-row with max 3 per row */}
      <SignOffPreview />
    </div>
  );
}
