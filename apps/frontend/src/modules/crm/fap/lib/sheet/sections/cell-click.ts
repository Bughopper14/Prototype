/** Makes every data cell clickable so the form can jump to the matching field. */
import type {MasterCatalog} from '@liugong/shared';
import type {FapSheetPreviewProps} from '@/modules/crm/fap/lib/types';
import {CHECKBOX_CELLS, FIELD_TO_CELL_ID_MAP, resolveMasterCheckboxCells} from '@/modules/crm/fap/lib/field-cells';
import {CELL_ID_TO_SECTION_MAP} from '@/modules/crm/fap/lib/section-cells';

export function attachCellClickListeners({
  doc,
  props,
  master,
}: {
  doc: Document;
  props: FapSheetPreviewProps;
  master?: MasterCatalog;
}) {
  // Attach click listeners to all data cells (including dynamic master-driven checkbox cells)
  const cells = doc.querySelectorAll('[id^="fap-cell-"], [data-master-group]');

  cells.forEach(cell => {
    const el = cell as HTMLElement;
    el.style.cursor = 'pointer';
    el.title = 'Click to focus this field in form';
    el.onclick = e => {
      e.stopPropagation();
      const id = el.id;
      const masterGroup = el.dataset.masterGroup;
      const masterCode = el.dataset.masterCode;
      // A tick box of a fixed choice (Business Category, Customer Category) opens its field; any other cell the field the map gives it
      let matchedField =
        Object.entries(CHECKBOX_CELLS).find(([, cells]) => Object.values(cells).includes(id))?.[0] ||
        Object.entries(FIELD_TO_CELL_ID_MAP).find(([_, v]) => v === id)?.[0] ||
        '';
      let matchedSection = CELL_ID_TO_SECTION_MAP[id] || '';
      let extraMeta: any = {};

      const projMatch = id.match(/^fap-cell-proj-(\d+)-(owner|loc|role|status)$/);
      if (projMatch) {
        const rIdx = parseInt(projMatch[1], 10);
        const col = projMatch[2];
        matchedSection = 'fap-preview-sec-projects';
        extraMeta = {rowIndex: rIdx, sectionContext: `projects-${rIdx}`, repeater: 'projects'};
        if (col === 'owner') matchedField = 'projectOwner';
        else if (col === 'loc') matchedField = 'projectLocation';
        else if (col === 'role') matchedField = 'projectRole';
        else if (col === 'status') matchedField = 'contractStatus';
      }

      const refMatch = id.match(
        /^fap-cell-ref-(\d+)-(no|bank|currency|credit|installment|year|rate|record|status)$/,
      );
      if (refMatch) {
        const rIdx = parseInt(refMatch[1], 10);
        const col = refMatch[2];
        matchedSection = 'fap-preview-sec-banks';
        extraMeta = {rowIndex: rIdx, sectionContext: `banks-${rIdx}`, repeater: 'banks'};
        if (col === 'no' || col === 'bank') matchedField = 'bankOrFinInstitution';
        else if (col === 'currency') matchedField = 'currency';
        else if (col === 'credit') matchedField = 'creditFacility';
        else if (col === 'installment') matchedField = 'monthlyInstallment';
        else if (col === 'year') matchedField = 'yearStarted';
        else if (col === 'rate') matchedField = 'interestRate';
        else if (col === 'record') matchedField = 'paymentRecord';
        else if (col === 'status') matchedField = 'facilityStatus';
      }

      const picCellMap: Record<string, string> = {
        'fap-cell-picName': 'picName',
        'fap-cell-phone': 'phone',
        'fap-cell-position': 'position',
        'fap-cell-picEmail': 'email',
        'fap-cell-currentAddress': 'currentAddress',
        'fap-cell-picCity': 'city',
        'fap-cell-picProvince': 'province',
        'fap-cell-picPostalCode': 'postalCode',
      };
      if (picCellMap[id]) {
        matchedSection = 'fap-preview-sec-pic';
        matchedField = picCellMap[id];
        extraMeta = {sectionContext: 'pic'};
      }

      if (id === 'fap-cell-sign-debtor-company') {
        matchedSection = 'fap-preview-sec-header';
        matchedField = 'companyName';
      }

      if (id === 'fap-cell-fin-audited') {
        matchedSection = 'fap-preview-sec-financial';
        matchedField = 'financialAudited';
        extraMeta = {sectionContext: 'financial'};
      }

      const finMatch = id.match(
        /^fap-cell-fin-(bs-yr|is-yr|cur-asset|noncur-asset|tot-asset|cur-liab|noncur-liab|tot-liab|equity|tot-liab-equity|revenue|gross-profit|op-profit|tax|net-income)-(\d+)$/,
      );
      if (finMatch) {
        const metric = finMatch[1];
        const colIdx = parseInt(finMatch[2], 10);
        matchedSection = 'fap-preview-sec-financial';
        extraMeta = {rowIndex: colIdx, sectionContext: 'financial', repeater: 'financial'};
        if (metric === 'bs-yr' || metric === 'is-yr') matchedField = 'fiscalYear';
        else if (metric === 'cur-asset') matchedField = 'currentAssets';
        else if (metric === 'noncur-asset') matchedField = 'nonCurrentAssets';
        else if (metric === 'tot-asset') matchedField = 'totalAssets';
        else if (metric === 'cur-liab') matchedField = 'currentLiabilities';
        else if (metric === 'noncur-liab') matchedField = 'nonCurrentLiabilities';
        else if (metric === 'tot-liab') matchedField = 'totalLiabilities';
        else if (metric === 'equity') matchedField = 'equity';
        else if (metric === 'tot-liab-equity') matchedField = 'totalLiabAndEquity';
        else if (metric === 'revenue') matchedField = 'revenue';
        else if (metric === 'gross-profit') matchedField = 'grossMargin';
        else if (metric === 'op-profit') matchedField = 'operatingMargin';
        else if (metric === 'tax') matchedField = 'tax';
        else if (metric === 'net-income') matchedField = 'netIncome';
      }

      const propCellMap: Record<string, string> = {
        'fap-cell-prop-method': 'financingMethod',
        'fap-cell-prop-curr-choice': 'currencyChoice',
        'fap-cell-prop-val': 'financingValueProp',
        'fap-cell-prop-app-source': 'applicationSource',
        'fap-cell-tc-fl-purpose': 'flInvestment',
        'fap-cell-tc-fl-curr': 'flCurrency',
        'fap-cell-tc-fl-deposit': 'flDeposit',
        'fap-cell-tc-fl-rate': 'flRate',
        'fap-cell-tc-fl-tenor': 'flTenor',
        'fap-cell-tc-fl-payment': 'flPayment',
        'fap-cell-tc-slb-purpose': 'slbPurpose',
        'fap-cell-tc-slb-curr': 'slbCurrency',
        'fap-cell-tc-slb-deposit': 'slbDeposit',
        'fap-cell-tc-slb-rate': 'slbRate',
        'fap-cell-tc-slb-tenor': 'slbTenor',
        'fap-cell-tc-slb-payment': 'slbPayment',
        'fap-cell-tc-if-purpose': 'ifPurpose',
        'fap-cell-tc-if-curr': 'ifCurrency',
        'fap-cell-tc-if-dp': 'ifDownPayment',
        'fap-cell-tc-if-rate': 'ifRate',
        'fap-cell-tc-if-tenor': 'ifTenor',
        'fap-cell-tc-if-payment': 'ifPayment',
        // Unit Realization Plan
        'fap-cell-prop-asset-lg-he': 'propAssetLgHe',
        'fap-cell-prop-asset-lg-truck': 'propAssetLgTruck',
        'fap-cell-prop-asset-lg-unit': 'propAssetLgUnit',
        'fap-cell-prop-asset-nlg-he': 'propAssetNlgHe',
        'fap-cell-prop-asset-nlg-truck': 'propAssetNlgTruck',
        'fap-cell-prop-asset-nlg-unit': 'propAssetNlgUnit',
        'fap-cell-prop-asset-tot-unit': 'propAssetTotUnit',
        // Notes
        'fap-cell-prop-notes': 'proposalNotes',
      };
      if (propCellMap[id]) {
        matchedSection = 'fap-preview-sec-proposal';
        matchedField = propCellMap[id];
        extraMeta = {sectionContext: 'proposal'};
      }
      if (id.startsWith('fap-cell-doc-')) {
        matchedSection = 'fap-preview-sec-proposal';
        matchedField = id;
        extraMeta = {sectionContext: 'proposal'};
      }

      if (id.startsWith('fap-cell-asset-')) {
        matchedSection = 'fap-preview-sec-purpose-assets';
        extraMeta = {sectionContext: 'purpose-assets'};
      }

      if (id === 'fap-cell-ref-total-installment') {
        matchedSection = 'fap-preview-sec-banks';
        matchedField = 'totalMonthlyInstallment';
        extraMeta = {sectionContext: 'banks'};
      } else if (id === 'fap-cell-ref-comments') {
        matchedSection = 'fap-preview-sec-banks';
        matchedField = 'referenceComments';
        extraMeta = {sectionContext: 'banks'};
      }

      const normalizedChoiceId = id.replace(/^fap-cell-lbl-/, 'fap-cell-');
      if (masterGroup === 'industrySegment' || normalizedChoiceId.startsWith('fap-cell-seg-')) {
        const code =
          masterCode ||
          Object.entries(resolveMasterCheckboxCells(master, 'industrySegment')).find(
            ([, cid]) => cid === normalizedChoiceId,
          )?.[0];
        matchedSection = 'fap-preview-sec-projects';
        matchedField = 'industrySegment';
        extraMeta = {sectionContext: 'projects', ...(code ? {industrySegment: code} : {})};
      } else if (masterGroup === 'businessRole' || normalizedChoiceId.startsWith('fap-cell-role-')) {
        const code =
          masterCode ||
          Object.entries(resolveMasterCheckboxCells(master, 'businessRole')).find(
            ([, cid]) => cid === normalizedChoiceId,
          )?.[0];
        matchedSection = 'fap-preview-sec-projects';
        matchedField = 'businessRole';
        extraMeta = {sectionContext: 'projects', ...(code ? {businessRole: code} : {})};
      }

      if (props.onPreviewCellClick) {
        props.onPreviewCellClick(matchedField, matchedSection, extraMeta);
      } else if (matchedSection && props.onSectionClick) {
        props.onSectionClick(matchedSection);
      }
    };

    if ((cell as HTMLElement).id.startsWith('fap-cell-doc-')) {
      const nextTd = (cell as HTMLElement).nextElementSibling as HTMLElement | null;
      if (nextTd && !nextTd.id && nextTd.textContent?.trim()) {
        nextTd.style.cursor = 'pointer';
        nextTd.title = 'Click to focus this field in form';
        nextTd.onclick = ev => {
          ev.stopPropagation();
          (cell as HTMLElement).onclick?.(ev);
        };
      }
    }
  });
}
