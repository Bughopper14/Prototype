/** Pushes the sheet values into the FAP document inside the iframe, one document section at a time. */
import {createCellWriters} from '@/modules/crm/fap/lib/sheet/cell-writers';
import {applyIdentityAndCustomer} from '@/modules/crm/fap/lib/sheet/sections/identity';
import {applyCustomerProfile} from '@/modules/crm/fap/lib/sheet/sections/customer-profile';
import {applyFinancingPurpose} from '@/modules/crm/fap/lib/sheet/sections/financing-purpose';
import {applyFixedAssets} from '@/modules/crm/fap/lib/sheet/sections/fixed-assets';
import {applyReferences} from '@/modules/crm/fap/lib/sheet/sections/references';
import {applyProjects} from '@/modules/crm/fap/lib/sheet/sections/projects';
import {applyProposalAndTerms} from '@/modules/crm/fap/lib/sheet/sections/proposal-terms';
import {applyRealizationPlan} from '@/modules/crm/fap/lib/sheet/sections/realization-plan';
import {applyNotes} from '@/modules/crm/fap/lib/sheet/sections/notes';
import {applyDocumentChecklist} from '@/modules/crm/fap/lib/sheet/sections/document-checklist';
import {applyShareholders} from '@/modules/crm/fap/lib/sheet/sections/shareholders';
import {applyFinancialStatements} from '@/modules/crm/fap/lib/sheet/sections/financial-statements';
import {applyDebtorSignature} from '@/modules/crm/fap/lib/sheet/sections/debtor-signature';
import {attachCellClickListeners} from '@/modules/crm/fap/lib/sheet/sections/cell-click';
import {applyReadCells} from '@/modules/crm/fap/lib/sheet/sections/read-cells';
import {highlightDiffCells} from '@/modules/crm/fap/lib/sheet/sections/diff-highlight';
import {fitCustomerBox} from '@/modules/crm/fap/lib/sheet/sections/customer-box-height';
import type {SheetValues} from '@/modules/crm/fap/lib/sheet/sheet-values';
import type {FapSheetPreviewProps} from '@/modules/crm/fap/lib/types';
import type {useMasterData} from '@/shared/master-data';

export function syncIframeValues({
  iframe,
  d,
  props,
  zoomLevel,
  master,
}: {
  iframe: HTMLIFrameElement | null;
  d: SheetValues;
  props: FapSheetPreviewProps;
  zoomLevel: number;
  master: ReturnType<typeof useMasterData>;
}) {
  if (!iframe || !iframe.contentDocument) return;
  const doc = iframe.contentDocument;

  // Apply zoom
  if (doc.body) {
    doc.body.style.zoom = String(zoomLevel);
    doc.body.style.background = '#ffffff';
  }

  if (iframe.contentWindow) {
    iframe.contentWindow.onbeforeprint = () => {
      if (doc.body) doc.body.style.zoom = '0.175';
    };
    iframe.contentWindow.onafterprint = () => {
      if (doc.body) doc.body.style.zoom = String(zoomLevel);
    };
  }
  const {isNoneVal, setText, formatFapDate} = createCellWriters(doc);

  applyIdentityAndCustomer({d, props, setText, isNoneVal, formatFapDate});
  applyCustomerProfile({doc, d, setText, master});
  applyFinancingPurpose({d, setText, master});
  applyFixedAssets({d, props, setText, isNoneVal});
  applyReferences({doc, d, setText, isNoneVal});
  applyProjects({d, setText, isNoneVal});
  applyProposalAndTerms({doc, d, setText, master});
  applyRealizationPlan({d, setText});
  applyNotes({doc, d});
  applyDocumentChecklist({doc, d, master});
  applyShareholders({d, setText});
  applyFinancialStatements({doc, d, setText});
  applyDebtorSignature({d, setText});
  applyReadCells({doc, props});
  attachCellClickListeners({doc, props, master});
  highlightDiffCells({doc, props, master});
  fitCustomerBox({doc});
}
