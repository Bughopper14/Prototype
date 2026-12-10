/** Unit realization plan counts. */
import type {CellWriters} from '@/modules/crm/fap/lib/sheet/cell-writers';
import type {SheetValues} from '@/modules/crm/fap/lib/sheet/sheet-values';

export function applyRealizationPlan({d, setText}: {d: SheetValues; setText: CellWriters['setText']}) {
  const prop = d.financingProposal || {};
  // Unit Realization Plan
  const rPlan = prop.realizationPlan || {};

  const hasVal = (v: unknown) => v !== undefined && v !== null && String(v).trim() !== '';
  const rpLgHe = Number(rPlan.lgHe) || 0;
  const rpLgTruck = Number(rPlan.lgTruck) || 0;
  const rpLgUnit = rpLgHe + rpLgTruck;

  const rpNlgHe = Number(rPlan.nlgHe) || 0;
  const rpNlgTruck = Number(rPlan.nlgTruck) || 0;
  const rpNlgUnit = rpNlgHe + rpNlgTruck;

  const rpTotUnit = rpLgUnit + rpNlgUnit;
  const hasAnyPlan = [rPlan.lgHe, rPlan.lgTruck, rPlan.nlgHe, rPlan.nlgTruck].some(hasVal);

  setText('fap-cell-prop-asset-lg-he', hasVal(rPlan.lgHe) ? String(rpLgHe) : '');
  setText('fap-cell-prop-asset-lg-truck', hasVal(rPlan.lgTruck) ? String(rpLgTruck) : '');
  setText('fap-cell-prop-asset-lg-unit', hasAnyPlan ? String(rpLgUnit) : '');
  setText('fap-cell-prop-asset-nlg-he', hasVal(rPlan.nlgHe) ? String(rpNlgHe) : '');
  setText('fap-cell-prop-asset-nlg-truck', hasVal(rPlan.nlgTruck) ? String(rpNlgTruck) : '');
  setText('fap-cell-prop-asset-nlg-unit', hasAnyPlan ? String(rpNlgUnit) : '');
  setText('fap-cell-prop-asset-tot-unit', hasAnyPlan ? String(rpTotUnit) : '');
}
