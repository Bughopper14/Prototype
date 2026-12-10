/** Fixed assets summary table and the location status. */
import type {SheetValues} from '@/modules/crm/fap/lib/sheet/sheet-values';
import type {FapSheetPreviewProps} from '@/modules/crm/fap/lib/types';
import type {CellWriters} from '@/modules/crm/fap/lib/sheet/cell-writers';

export function applyFixedAssets({
  d,
  props,
  setText,
  isNoneVal,
}: {
  d: SheetValues;
  props: FapSheetPreviewProps;
  setText: CellWriters['setText'];
  isNoneVal: CellWriters['isNoneVal'];
}) {
  // List Fixed Assets Summary Table
  const hasVal = (v: unknown) => v !== undefined && v !== null && String(v).trim() !== '';
  const rawLgHe = (d as any).assetSummaryHeLiuGong;
  const rawLgTruck = (d as any).assetSummaryTruckLiuGong;
  const rawNlgHe = (d as any).assetSummaryHeNonLiuGong;
  const rawNlgTruck = (d as any).assetSummaryTruckNonLiuGong;

  const lgHe = Number(rawLgHe) || 0;

  const lgTruck = Number(rawLgTruck) || 0;

  const nlgHe = Number(rawNlgHe) || 0;

  const nlgTruck = Number(rawNlgTruck) || 0;

  const lgUnit = lgHe + lgTruck;

  const nlgUnit = nlgHe + nlgTruck;

  const totHe = lgHe + nlgHe;

  const totTruck = lgTruck + nlgTruck;

  const totUnit = lgUnit + nlgUnit;

  const lgPct = totUnit > 0 ? ((lgUnit / totUnit) * 100).toFixed(1) + '%' : '0.0%';

  const nlgPct = totUnit > 0 ? ((nlgUnit / totUnit) * 100).toFixed(1) + '%' : '0.0%';

  const totPct = totUnit > 0 ? '100.0%' : '0.0%';

  const hasAnyAssets = [rawLgHe, rawLgTruck, rawNlgHe, rawNlgTruck].some(hasVal);

  if (hasAnyAssets && !(props.diffSide === 'ocr' && totUnit === 0)) {
    setText('fap-cell-asset-lg-he', hasVal(rawLgHe) ? String(lgHe) : '');
    setText('fap-cell-asset-lg-truck', hasVal(rawLgTruck) ? String(lgTruck) : '');
    setText('fap-cell-asset-lg-unit', String(lgUnit));
    setText('fap-cell-asset-lg-pct', lgPct);

    setText('fap-cell-asset-nlg-he', hasVal(rawNlgHe) ? String(nlgHe) : '');
    setText('fap-cell-asset-nlg-truck', hasVal(rawNlgTruck) ? String(nlgTruck) : '');
    setText('fap-cell-asset-nlg-unit', String(nlgUnit));
    setText('fap-cell-asset-nlg-pct', nlgPct);

    setText('fap-cell-asset-tot-he', String(totHe));
    setText('fap-cell-asset-tot-truck', String(totTruck));
    setText('fap-cell-asset-tot-unit', String(totUnit));
    setText('fap-cell-asset-tot-pct', totPct);
  } else {
    setText('fap-cell-asset-lg-he', '');
    setText('fap-cell-asset-lg-truck', '');
    setText('fap-cell-asset-lg-unit', '');
    setText('fap-cell-asset-lg-pct', '');
    setText('fap-cell-asset-nlg-he', '');
    setText('fap-cell-asset-nlg-truck', '');
    setText('fap-cell-asset-nlg-unit', '');
    setText('fap-cell-asset-nlg-pct', '');
    setText('fap-cell-asset-tot-he', '');
    setText('fap-cell-asset-tot-truck', '');
    setText('fap-cell-asset-tot-unit', '');
    setText('fap-cell-asset-tot-pct', '');
  }

  // The premise status name comes from Master Data (sheet values)
  setText('fap-cell-locationStatus', isNoneVal(d.locationStatus) ? '' : d.locationStatus || '');
}
