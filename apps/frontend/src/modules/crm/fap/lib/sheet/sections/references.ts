/** Bank facilities (references) table, up to 5 rows. */
import {safeHtml} from '@/shared/lib/sanitize-html';
import type {SheetValues} from '@/modules/crm/fap/lib/sheet/sheet-values';
import type {CellWriters} from '@/modules/crm/fap/lib/sheet/cell-writers';

export function applyReferences({
  doc,
  d,
  setText,
  isNoneVal,
}: {
  doc: Document;
  d: SheetValues;
  setText: CellWriters['setText'];
  isNoneVal: CellWriters['isNoneVal'];
}) {
  // References (Bank Facilities / Fasilitas Bank table) up to 5 rows
  const refList = d.bankReferences || [];

  let totalMonthlyInstallment = 0;

  for (let i = 0; i < 5; i++) {
    const item = refList[i];
    const bank = (item?.bankOrFinInstitution || '').trim();
    const curr = (item?.currency || '').trim();
    const credit = Number(item?.creditFacility) || 0;
    const instVal = Number(item?.monthlyInstallment) || 0;
    const year = Number(item?.yearStarted) || 0;
    const rate = Number(item?.interestRate) || 0;
    const record = (item?.paymentRecord || '').trim();
    const facStatusRaw = (item?.facilityStatus || item?.status || '').trim();
    const facStatus = isNoneVal(facStatusRaw) ? '' : facStatusRaw;
    const hasContent = Boolean(bank || curr || credit > 0 || instVal > 0 || year > 0 || rate > 0 || record || facStatus);

    if (item && hasContent) {
      setText(`fap-cell-ref-${i}-no`, String(i + 1));
      setText(`fap-cell-ref-${i}-bank`, bank);
      setText(`fap-cell-ref-${i}-currency`, curr);
      setText(`fap-cell-ref-${i}-credit`, credit > 0 ? credit.toLocaleString('id-ID') : '');
      totalMonthlyInstallment += instVal;
      setText(`fap-cell-ref-${i}-installment`, instVal > 0 ? instVal.toLocaleString('id-ID') : '');
      setText(`fap-cell-ref-${i}-year`, year > 0 ? String(year) : '');
      setText(`fap-cell-ref-${i}-rate`, rate > 0 ? `${item.interestRate}%` : '');
      setText(`fap-cell-ref-${i}-record`, record);
      setText(`fap-cell-ref-${i}-status`, facStatus);
    } else {
      setText(`fap-cell-ref-${i}-no`, '');
      setText(`fap-cell-ref-${i}-bank`, '');
      setText(`fap-cell-ref-${i}-currency`, '');
      setText(`fap-cell-ref-${i}-credit`, '');
      setText(`fap-cell-ref-${i}-installment`, '');
      setText(`fap-cell-ref-${i}-year`, '');
      setText(`fap-cell-ref-${i}-rate`, '');
      setText(`fap-cell-ref-${i}-record`, '');
      setText(`fap-cell-ref-${i}-status`, '');
    }
  }

  setText(
    'fap-cell-ref-total-installment',
    totalMonthlyInstallment > 0 ? totalMonthlyInstallment.toLocaleString('id-ID') : '',
  );

  const commentsCell = doc.getElementById('fap-cell-ref-comments');
  if (commentsCell) {
    commentsCell.innerHTML = safeHtml(d.referenceComments);
  }
}
