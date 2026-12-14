/**
 * Small pure normalisers shared by the FAP and Pre-Analysis code: amounts typed the Indonesian or the international way,
 * dates in the formats people type and OCR reads, rich text turned to plain text, and the str / num / pct helpers.
 */

/** Any value as trimmed-free text: null and undefined are ''. */
export const str = (v: unknown): string => (v === undefined || v === null ? '' : String(v));

/** A stored number for a frozen copy: anything that is not a number is 0. */
export const num = (v: unknown): number => Number(v) || 0;

/** null and undefined stay null; anything else is Number(v). */
export const numOrNull = (v: unknown): number | null => (v === null || v === undefined ? null : Number(v));

/** A number as text for a form field: '' when there is none. */
export const numText = (v: unknown): string => (v === null || v === undefined || v === '' ? '' : String(Number(v)));

/** Part of a total in percent, two decimals; 0 when the total is 0. */
export const pct = (part: number, total: number): number => (total ? Math.round((part * 10000) / total) / 100 : 0);

/**
 * Reads an amount typed the Indonesian ("1.500.000", "12,5", "Rp 1.000") or the international way ("1,500,000.50").
 * Everything that is not a digit, '.', ',' or a leading '-' is dropped ("11.5% Flat", "36 Bulan"). Empty or no digit: null.
 *  - both separators: the last one is the decimal separator;
 *  - one separator repeated: thousands separator;
 *  - one separator once: exactly three digits after it behind 1 to 3 digits that do not start with 0 ("1.500", "1,500") is thousands,
 *    anything else is the decimal separator ("12,5", "11.5", "0,500").
 * `machine`: the text comes from the system (a database decimal): '.' is always the decimal separator and ',' a thousands separator.
 */
/** O read for 0 and I / l / | read for 1: the look-alikes a scan or photo gives in a number or a code. */
export function lookalikeDigits(s: string): string {
  return s.replace(/[Oo]/g, '0').replace(/[Il|]/g, '1');
}

/**
 * An amount as the reader gives it from a scan or photo of a printed form: look-alike letters as digits, and a "." or "," followed by exactly
 * three digits is a thousands mark even when the scan mixes them ("4,400.000.000", "17.600,000.000", "2.500,.000.000"). Anything else is read
 * by parseAmount. Only for what the reader returned, never for a stored value (a stored "500.000" is a decimal).
 */
export function parseReadAmount(val: unknown): number | null {
  if (typeof val === 'number') return Number.isFinite(val) ? val : null;
  const text = lookalikeDigits(String(val ?? '').trim().replace(/^(rp|idr|usd)\b\.?/i, ''))
    .replace(/\s+/g, '')
    .replace(/[.,]{2,}/g, m => m[m.length - 1]);
  if (/^-?\d{1,3}([.,]\d{3})+$/.test(text)) return Number(text.replace(/[.,]/g, ''));
  return parseAmount(text);
}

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

const MONTH_NUMBER: Record<string, number> = {
  jan: 1, january: 1, januari: 1,
  feb: 2, february: 2, februari: 2, pebruari: 2,
  mar: 3, march: 3, maret: 3,
  apr: 4, april: 4,
  may: 5, mei: 5,
  jun: 6, june: 6, juni: 6,
  jul: 7, july: 7, juli: 7,
  aug: 8, august: 8, agu: 8, agt: 8, agustus: 8,
  sep: 9, sept: 9, september: 9,
  oct: 10, october: 10, okt: 10, oktober: 10,
  nov: 11, november: 11, nop: 11, nopember: 11,
  dec: 12, december: 12, des: 12, desember: 12,
};

const isoDate = (y: number, m: number, d: number): string | null => {
  if (!(m >= 1 && m <= 12 && d >= 1 && y >= 1000)) return null;
  const last = new Date(Date.UTC(y, m, 0)).getUTCDate();
  if (d > last) return null;
  return `${String(y).padStart(4, '0')}-${String(m).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
};

/**
 * A date as yyyy-mm-dd, or null when it is not a real date. Accepts yyyy-mm-dd (also with '/' or '.', and with a time after it),
 * dd/mm/yyyy, dd-mm-yyyy, dd.mm.yyyy and dd MMM yyyy / dd-MMM-yyyy with English or Indonesian month names (Mei, Agustus, Des...).
 * A day first is read as day/month/year.
 */
export function toIsoDate(value: unknown): string | null {
  const s = str(value).trim();
  if (!s) return null;
  let m = s.match(/^(\d{4})[-/.](\d{1,2})[-/.](\d{1,2})(?!\d)/);
  if (m) return isoDate(Number(m[1]), Number(m[2]), Number(m[3]));
  m = s.match(/^(\d{1,2})[-/.](\d{1,2})[-/.](\d{4})(?!\d)/);
  if (m) return isoDate(Number(m[3]), Number(m[2]), Number(m[1]));
  m = s.match(/^(\d{1,2})(?:st|nd|rd|th)?[\s.,/-]+([A-Za-z]+)\.?[\s.,/-]+(\d{4})(?!\d)/);
  if (m) {
    const month = MONTH_NUMBER[m[2].toLowerCase()];
    return month ? isoDate(Number(m[3]), month, Number(m[1])) : null;
  }
  return null;
}

/**
 * The text of saved rich text: block ends and <br> become line breaks, cells a space, other tags go, entities are decoded.
 * `lines: false` collapses all white space into single spaces (one line).
 */
export function htmlToPlain(value: unknown, options: {lines?: boolean} = {}): string {
  const s = str(value);
  if (!s.trim()) return '';
  const text = s
    .replace(/<\/(p|div|li|h[1-6]|tr)>/gi, '\n')
    .replace(/<br\s*\/?>/gi, '\n')
    .replace(/<\/(td|th)>/gi, ' ')
    // only real tags (a letter or / after the <): plain text such as "x <5 and y> 3" keeps what is between the signs
    .replace(/<\/?[a-zA-Z][^>]*>/g, '')
    .replace(/&nbsp;/gi, ' ')
    .replace(/&lt;/gi, '<')
    .replace(/&gt;/gi, '>')
    .replace(/&quot;/gi, '"')
    .replace(/&#39;/g, "'")
    .replace(/&amp;/gi, '&');
  if (options.lines === false) return text.replace(/\s+/g, ' ').trim();
  return text
    .replace(/[ \t]+\n/g, '\n')
    .replace(/\n\s*\n/g, '\n')
    .trim();
}
