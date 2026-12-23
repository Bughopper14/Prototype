import Decimal from 'decimal.js';
import type {ErrorCode} from '@liugong/shared';
export class Problem extends Error {
  constructor(
    public status: number,
    message: string,
    public errors: {field: string; detail: string}[] = [],
    /** What is still missing (a list the screen can show with links), for answers that refuse an action as incomplete. */
    public missing?: {target: string; label: string; detail?: string}[],
    /** A fixed code the screen can act on (for example OCR_BUSY, WRONG_DOCUMENT_TYPE); sent as `code` in the answer. */
    public code?: ErrorCode,
  ) {
    super(message);
  }
}
/** Refuses with `message` unless `ok`. `field` names the form field a validation failure belongs to (it is listed in data.errors); `code` is a specific error code (see ERROR_CODES), else the one of the status. */
export function ensure(ok: unknown, message: string, status = 422, field?: string, code?: ErrorCode): asserts ok {
  if (!ok) throw new Problem(status, message, field ? [{field, detail: message}] : [], undefined, code);
}
export const money = (v: any) => new Decimal(v ?? 0);
const hasAmount = (v: unknown) => v !== null && v !== undefined && String(v).trim() !== '';
const sumAmounts = (...vals: unknown[]) =>
  vals.some(hasAmount)
    ? vals.reduce<Decimal>((acc, v) => acc.plus(money(hasAmount(v) ? v : 0)), new Decimal(0))
    : null;
/** Balance sheet subtotals derived from their component fields (never stored as separate columns). */
export function balanceSheetTotals(row: Record<string, any>) {
  const totalAssets = sumAmounts(row.currentAssets ?? row.current_assets, row.nonCurrentAssets ?? row.non_current_assets);
  const totalLiabilities = sumAmounts(
    row.currentLiabilities ?? row.current_liabilities,
    row.nonCurrentLiabilities ?? row.non_current_liabilities,
  );
  const totalLiabAndEquity = sumAmounts(totalLiabilities?.toFixed(2) ?? null, row.equity);
  return {
    totalAssets: totalAssets ? totalAssets.toFixed(2) : null,
    totalLiabilities: totalLiabilities ? totalLiabilities.toFixed(2) : null,
    totalLiabAndEquity: totalLiabAndEquity ? totalLiabAndEquity.toFixed(2) : null,
  };
}
/** Monthly installment of an annuity; paid in advance when the payment timing is ADVANCE (crm_master_payment_timings). */
export function installment(p: any, inAdvance = false) {
  const principal = money(p.financingValue).minus(money(p.downPaymentValue)),
    rate = money(p.interestRate).div(1200);
  if (!p.tenorMonths || money(p.financingValue).lte(0) || principal.lte(0)) return null;
  if (rate.isZero()) return principal.div(p.tenorMonths).toFixed(2);
  return principal
    .times(rate)
    .div(money(1).minus(money(1).plus(rate).pow(-p.tenorMonths)))
    .div(inAdvance ? money(1).plus(rate) : 1)
    .toFixed(2);
}
export function ratios(r: any) {
  const ratio = (a: any, b: any) =>
    !hasAmount(a) || !hasAmount(b) || money(b).isZero() ? null : money(a).div(b).toFixed(2);
  const totals = balanceSheetTotals(r);
  return {
    currentRatio: ratio(r.currentAssets ?? r.current_assets, r.currentLiabilities ?? r.current_liabilities),
    debtToEquity: ratio(totals.totalLiabilities, r.equity),
    netProfitMargin:
      !hasAmount(r.netIncome ?? r.net_income) || !hasAmount(r.revenue) || money(r.revenue).isZero()
        ? null
        : money(r.netIncome ?? r.net_income).div(r.revenue).times(100).toFixed(2),
    dscr: null,
    dscrNote: 'Depreciation is not captured in FSD v1; DSCR is unavailable.',
  };
}
export * from './normalize';
