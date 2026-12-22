/**
 * Reads an amount typed either the Indonesian way ("1.500.000.000", "11,5", "11.5% Flat", "36 Bulan")
 * or the international way ("1,500,000.50", "1,234.56", "0.500").
 * When both `.` and `,` appear, the rightmost separator is treated as the decimal point.
 * With `{machine: true}`, `,` is always treated as a thousands separator and `.` as decimal.
 */
export function parseAmount(val: unknown, options: {machine?: boolean} = {}): number | null {
  if (typeof val === 'number') return Number.isFinite(val) ? val : null;
  let text = String(val ?? '')
    .trim()
    .replace(/^(rp|idr|usd)\b\.?/i, '')
    .replace(/[.,]?-+\s*$/, '')
    .replace(/[^\d.,-]/g, '');
  if (!/\d/.test(text)) return null;
  const negative = text.startsWith('-');
  if (negative) text = text.slice(1);
  if (text.includes('-')) return null;
  let n: number;
  if (options.machine) n = Number(text.replace(/,/g, ''));
  else {
    const dots = (text.match(/\./g) || []).length;
    const commas = (text.match(/,/g) || []).length;
    if (dots && commas) {
      const decimal = text.lastIndexOf('.') > text.lastIndexOf(',') ? '.' : ',';
      const group = decimal === '.' ? ',' : '.';
      n = Number(text.split(group).join('').replace(decimal, '.'));
    } else if (dots > 1 || commas > 1) n = Number(text.replace(/[.,]/g, ''));
    else if (/^[1-9]\d{0,2}[.,]\d{3}$/.test(text)) n = Number(text.replace(/[.,]/, ''));
    else n = Number(text.replace(',', '.'));
  }
  if (!Number.isFinite(n)) return null;
  return negative ? -n : n;
}
