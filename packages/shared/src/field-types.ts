/**
 * The one list of number fields (form field key -> what may be typed). It has no limits (minimum, maximum, range of years): a limit is a
 * business rule of the field (Master Data > Business Rules), never a value in the code. The inputs, the checks in input-validation.ts and
 * the server read it from here: a new number field is one line in NUMBER_FIELDS.
 *
 * DIGITS   a phone number: kept as text, so leading zeros stay (whether a code such as NIB or RT takes digits only is a business rule)
 * INTEGER  a whole number (quantity, tenor, months)
 * YEAR     a year (4 digits)
 * DECIMAL  a number with up to 2 decimals (rates, percentages, tons); a typed comma is the decimal point (11,5 = 11.5)
 * AMOUNT   money in whole units, shown with thousand separators while typing (1,500,000).
 * Every number but a phone may be typed with a minus: whether a field takes a negative value is a business rule (Not negative).
 *          Whole on purpose: users type thousands with dots ("1.500.000"), so a decimal point would turn that into 1.50.
 */
import {parseAmount} from './amount';

export type NumberKind = 'DIGITS' | 'INTEGER' | 'YEAR' | 'DECIMAL' | 'AMOUNT';
export type NumberField = {
  kind: NumberKind;
  /** DIGITS: most digits that can be typed. */
  maxLength?: number;
};

const digits = (maxLength?: number): NumberField => ({kind: 'DIGITS', ...(maxLength ? {maxLength} : {})});
const integer = (): NumberField => ({kind: 'INTEGER'});
const year: NumberField = {kind: 'YEAR'};
const amount: NumberField = {kind: 'AMOUNT'};

export const NUMBER_FIELDS: Record<string, NumberField> = {
  // phone numbers (which characters they take is a business rule)
  phone: digits(),
  mobilePhone: digits(),
  phoneFax: digits(),
  // whole numbers
  quantity: integer(),
  tenorMonths: integer(),
  tenor: integer(),
  experienceYears: integer(),
  experienceMonths: integer(),
  ageYears: integer(),
  ageMonths: integer(),
  assetSummaryHeLiuGong: integer(),
  assetSummaryTruckLiuGong: integer(),
  assetSummaryHeNonLiuGong: integer(),
  assetSummaryTruckNonLiuGong: integer(),
  lgHe: integer(),
  lgTruck: integer(),
  nlgHe: integer(),
  nlgTruck: integer(),
  // years
  yearStarted: year,
  years: year,
  fiscalYear: year,
  // decimals
  interestRate: {kind: 'DECIMAL'},
  sharePercentage: {kind: 'DECIMAL'},
  classTon: {kind: 'DECIMAL'},
  // money
  creditFacility: amount,
  monthlyInstallment: amount,
  financingValue: amount,
  downPaymentValue: amount,
  downPayment: amount,
  securityDeposit: amount,
  shareAmount: amount,
  paidUpCapital: amount,
  depositedCapital: amount,
  primaryCapital: amount,
  currentAssets: amount,
  nonCurrentAssets: amount,
  totalAssets: amount,
  currentLiabilities: amount,
  nonCurrentLiabilities: amount,
  totalLiabilities: amount,
  totalLiabAndEquity: amount,
  revenue: amount,
  equity: amount,
  grossMargin: amount,
  operatingMargin: amount,
  tax: amount,
  netIncome: amount,
};

/**
 * The most characters a text input takes: the size of its column (rt, rw varchar(5); nib, npwp varchar(32)). Not a rule: what a form takes
 * (digits only, exactly 13 characters) is a business rule of the field.
 */
export const TEXT_MAX_LENGTH: Record<string, number> = {rt: 5, rw: 5, nib: 32, npwp: 32};
export const textMaxLength = (key: string): number | undefined =>
  Object.prototype.hasOwnProperty.call(TEXT_MAX_LENGTH, key) ? TEXT_MAX_LENGTH[key] : undefined;

/**
 * Codes written with digits but kept as text (RT, RW, NIB, NPWP, establishment act and deed numbers): they take text rules (length,
 * digits only) and number rules (a row count), like a phone. Not a rule itself.
 */
export const DIGIT_CODE_KEYS: ReadonlySet<string> = new Set(['rt', 'rw', 'nib', 'npwp', 'establishmentActNo', 'deedNumber']);

export function numberField(key: string): NumberField | undefined {
  return Object.prototype.hasOwnProperty.call(NUMBER_FIELDS, key) ? NUMBER_FIELDS[key] : undefined;
}

export const numberKeysOf = (...kinds: NumberKind[]) =>
  Object.keys(NUMBER_FIELDS).filter(k => kinds.includes(NUMBER_FIELDS[k].kind));

/** Decimals allowed while typing: 2 for a DECIMAL, none for everything else (money is whole). */
export function decimalsOf(field: NumberField): number {
  return field.kind === 'DECIMAL' ? 2 : 0;
}

/** Shows a whole amount with thousand separators (1500000 -> 1,500,000, -2500 -> -2,500); a stored ".00" is dropped. */
export function groupDigits(v: unknown): string {
  const s = String(v ?? '').trim();
  if (!s) return '';
  const negative = s.startsWith('-');
  const d = s.split('.')[0].replace(/\D/g, '');
  if (!d) return negative ? '-' : '';
  return (negative ? '-' : '') + d.replace(/\B(?=(\d{3})+(?!\d))/g, ',');
}

/**
 * What is left of a typed text once only what the field takes is kept: digits, for a DECIMAL one decimal point (a comma
 * counts as the point) with at most 2 decimals, a leading minus (not for a phone), at most maxLength digits for a phone
 * and 4 for a year.
 */
export function cleanNumberInput(field: NumberField, raw: unknown): string {
  const text = String(raw ?? '');
  const places = decimalsOf(field);
  const negative = field.kind !== 'DIGITS' && text.trim().startsWith('-');
  let out: string;
  if (places === 0) out = text.replace(/\D/g, '');
  else {
    const kept = text.replace(/,/g, '.').replace(/[^\d.]/g, '');
    const dot = kept.indexOf('.');
    out = dot < 0 ? kept : kept.slice(0, dot + 1) + kept.slice(dot + 1).replace(/\./g, '').slice(0, places);
  }
  // a number has no leading zeros: typing 15 after the 0 an empty share shows gives 15, not 015 (0.5 stays; a phone keeps its 0)
  if (field.kind !== 'DIGITS') out = out.replace(/^0+(?=\d)/, '');
  if (field.kind === 'DIGITS' && field.maxLength) out = out.slice(0, field.maxLength);
  if (field.kind === 'YEAR') out = out.slice(0, 4);
  return negative ? '-' + out : out;
}

/** onKeyDown filter: blocks a key the field can never take (letters, e, +); navigation and shortcuts always pass. */
export function blocksNumberKey(field: NumberField, key: string, ctrlOrMeta: boolean): boolean {
  if (ctrlOrMeta || key.length !== 1) return false;
  if (/\d/.test(key)) return false;
  if ((key === '.' || key === ',') && decimalsOf(field) > 0) return false;
  if (key === '-' && field.kind !== 'DIGITS') return false;
  return true;
}

/**
 * A pasted number written the Indonesian way ("Rp 1.500.000", "11,5", "1,500,000.50"): the separator that comes last is the
 * decimal one unless it is followed by exactly three digits (then it groups thousands, as the server's parseAmount reads it).
 * Money is whole, so the decimals of a pasted amount are dropped (not glued onto the number). Codes keep their digits only.
 */
export function cleanPastedNumber(field: NumberField, raw: unknown): string {
  const text = String(raw ?? '').trim();
  if (field.kind !== 'DECIMAL' && field.kind !== 'AMOUNT') return cleanNumberInput(field, text);
  const parsed = parseAmount(text);
  if (parsed === null) return '';
  const normalized = field.kind === 'AMOUNT' ? String(Math.trunc(parsed)) : String(parsed);
  return cleanNumberInput(field, normalized);
}

/**
 * Whether a saved value is a number of its kind, without the min/max limits (those show under the field; a new row starts at 0,
 * so a draft must still save). '' if fine. Phones may keep their + ( ) . - and spaces, as typed before. Stored money may still
 * read back as "1500000.00", so the server takes up to 2 decimals for an amount; the screen only lets whole amounts be typed.
 */
export function numberKindError(key: string, value: unknown): string {
  const field = numberField(key);
  if (!field || value === undefined || value === null) return '';
  // a number (not text) was not typed: it may be a total worked out in the browser (0.1 + 0.2), the database rounds it
  if (typeof value === 'number' && field.kind !== 'DIGITS') {
    if (!Number.isFinite(value) || Math.abs(value) >= 1e16) return 'Invalid number';
    if (field.kind === 'INTEGER' || field.kind === 'YEAR') {
      return Number.isInteger(value) ? '' : 'Must be a whole number';
    }
    const places = field.kind === 'AMOUNT' ? 2 : decimalsOf(field);
    const factor = Math.pow(10, places);
    if (!Number.isInteger(value) && Math.abs(value * factor - Math.round(value * factor)) > 0.0001) {
      return `Must be a number with at most ${places} decimals`;
    }
    return '';
  }
  const text = String(value).trim();
  if (!text || text === '-') return '';
  // a phone number may keep + ( ) . - and spaces typed earlier: which characters it takes is a business rule of the field (Master Data)
  if (field.kind === 'DIGITS') return '';
  let candidate = text;
  if (field.kind === 'AMOUNT' || field.kind === 'DECIMAL') {
    if (!/^-?[\d.,]+$/.test(text)) return 'Must be a number';
    const hasDot = text.includes('.');
    const hasComma = text.includes(',');
    const validGrouped =
      /^-?\d{1,3}(\.\d{3})+(,\d+)?$/.test(text) ||
      /^-?\d{1,3}(,\d{3})+(\.\d+)?$/.test(text);
    const validSingleSep =
      /^-?\d+(\.\d+)?$/.test(text) ||
      /^-?\d+,\d+$/.test(text);
    if (!validGrouped && !validSingleSep) return 'Must be a number';
    if (hasComma || (hasDot && (text.match(/\./g) || []).length > 1)) {
      const parsed = parseAmount(text);
      if (parsed === null) return 'Must be a number';
      candidate = String(parsed);
    }
  }
  if (!/^-?[\d.]+$/.test(candidate)) return field.kind === 'INTEGER' || field.kind === 'YEAR' ? 'Must be a whole number' : 'Must be a number';
  // a negative value is refused by a business rule (Not negative), not here
  const sign = '-?';
  const places = field.kind === 'AMOUNT' ? 2 : decimalsOf(field);
  const pattern = new RegExp(`^${sign}\\d+${places ? `(\\.\\d{1,${places}})?` : ''}$`);
  if (pattern.test(candidate)) return '';
  return places ? `Must be a number with at most ${places} decimals` : 'Must be a whole number';
}
