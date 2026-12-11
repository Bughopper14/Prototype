/**
 * The one list of number fields (form field key -> what may be typed). It has no limits (minimum, maximum, range of years): a limit is a
 * business rule of the field (Master Data > Business Rules), never a value in the code. The inputs, the checks in input-validation.ts and
 * the server read it from here: a new number field is one line in NUMBER_FIELDS.
 *
 * DIGITS   a code made of digits (NIB, NPWP, phone, RT/RW): kept as text, so leading zeros stay
 * INTEGER  a whole number (quantity, tenor, months)
 * YEAR     a year (4 digits)
 * DECIMAL  a number with up to 2 decimals (rates, percentages, tons); a typed comma is the decimal point (11,5 = 11.5)
 * AMOUNT   money in whole units, shown with thousand separators while typing (1,500,000); `signed` lets it be negative (a loss).
 *          Whole on purpose: users type thousands with dots ("1.500.000"), so a decimal point would turn that into 1.50.
 */
export type NumberKind = 'DIGITS' | 'INTEGER' | 'YEAR' | 'DECIMAL' | 'AMOUNT';
export type NumberField = {
  kind: NumberKind;
  /** DIGITS: most digits that can be typed. */
  maxLength?: number;
  signed?: boolean;
};

const digits = (maxLength?: number): NumberField => ({kind: 'DIGITS', ...(maxLength ? {maxLength} : {})});
const integer = (): NumberField => ({kind: 'INTEGER'});
const year: NumberField = {kind: 'YEAR'};
const amount: NumberField = {kind: 'AMOUNT'};
const signedAmount: NumberField = {kind: 'AMOUNT', signed: true};

export const NUMBER_FIELDS: Record<string, NumberField> = {
  // codes made of digits
  phone: digits(),
  mobilePhone: digits(),
  phoneFax: digits(),
  // the number of digits that can be typed is what the column holds (rt, rw varchar(5), nib, npwp varchar(32)); the length a form takes is a business rule
  rt: digits(5),
  rw: digits(5),
  npwp: digits(32),
  nib: digits(32),
  establishmentActNo: digits(),
  deedNumber: digits(),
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
  unitPrice: amount,
  totalPrice: amount,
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
  equity: signedAmount,
  grossMargin: signedAmount,
  operatingMargin: signedAmount,
  tax: signedAmount,
  netIncome: signedAmount,
};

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
 * counts as the point) with at most 2 decimals, a leading minus for a signed amount, at most maxLength digits for a code
 * and 4 for a year.
 */
export function cleanNumberInput(field: NumberField, raw: unknown): string {
  const text = String(raw ?? '');
  const places = decimalsOf(field);
  const negative = !!field.signed && text.trim().startsWith('-');
  let out: string;
  if (places === 0) out = text.replace(/\D/g, '');
  else {
    const kept = text.replace(/,/g, '.').replace(/[^\d.]/g, '');
    const dot = kept.indexOf('.');
    out = dot < 0 ? kept : kept.slice(0, dot + 1) + kept.slice(dot + 1).replace(/\./g, '').slice(0, places);
  }
  if (field.kind === 'DIGITS' && field.maxLength) out = out.slice(0, field.maxLength);
  if (field.kind === 'YEAR') out = out.slice(0, 4);
  return negative ? '-' + out : out;
}

/** onKeyDown filter: blocks a key the field can never take (letters, e, +); navigation and shortcuts always pass. */
export function blocksNumberKey(field: NumberField, key: string, ctrlOrMeta: boolean): boolean {
  if (ctrlOrMeta || key.length !== 1) return false;
  if (/\d/.test(key)) return false;
  if ((key === '.' || key === ',') && decimalsOf(field) > 0) return false;
  if (key === '-' && field.signed) return false;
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
  const negative = text.startsWith('-');
  let t = text.replace(/[^\d.,]/g, '');
  const last = Math.max(t.lastIndexOf('.'), t.lastIndexOf(','));
  if (last >= 0) {
    const after = t.slice(last + 1);
    const isDecimal = after.length !== 3;
    t = isDecimal
      ? t.slice(0, last).replace(/[.,]/g, '') + (field.kind === 'DECIMAL' ? '.' + after : '')
      : t.replace(/[.,]/g, '');
  }
  return cleanNumberInput(field, (negative ? '-' : '') + t);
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
    if (!Number.isFinite(value)) return 'Invalid number';
    if (!field.signed && value < 0) return 'Cannot be negative';
    return (field.kind === 'INTEGER' || field.kind === 'YEAR') && !Number.isInteger(value) ? 'Must be a whole number' : '';
  }
  const text = String(value).trim();
  if (!text || text === '-') return '';
  if (field.kind === 'DIGITS') {
    if (['phone', 'mobilePhone', 'phoneFax'].includes(key)) return /^\+?[\d\s().-]+$/.test(text) ? '' : 'Use digits only';
    return /^\d+$/.test(text) ? '' : 'Must contain digits only';
  }
  if (!/^-?[\d.]+$/.test(text)) return field.kind === 'INTEGER' || field.kind === 'YEAR' ? 'Must be a whole number' : 'Must be a number';
  const sign = field.signed ? '-?' : '';
  const places = field.kind === 'AMOUNT' ? 2 : decimalsOf(field);
  const pattern = new RegExp(`^${sign}\\d+${places ? `(\\.\\d{1,${places}})?` : ''}$`);
  if (pattern.test(text)) return '';
  if (!field.signed && text.startsWith('-')) return 'Cannot be negative';
  return places ? `Must be a number with at most ${places} decimals` : 'Must be a whole number';
}

/**
 * Text fields that only take some characters. A character outside the set is never typed in
 * (the key is ignored and a paste drops it); nothing is rejected on save.
 * PERSON_NAME: letters, space and . ' -   COMPANY_NAME: letters, digits, space and . , & ' ( ) -
 * WORDS: letters, space and . , & ' ( ) - (no digits)
 */
export type TextKind = 'PERSON_NAME' | 'COMPANY_NAME' | 'WORDS';

const NOT_ALLOWED: Record<TextKind, RegExp> = {
  PERSON_NAME: /[^A-Za-z\s.'-]/g,
  COMPANY_NAME: /[^A-Za-z0-9\s.,&'()-]/g,
  WORDS: /[^A-Za-z\s.,&'()-]/g,
};

export const TEXT_FIELDS: Record<string, TextKind> = {
  firstName: 'PERSON_NAME',
  middleName: 'PERSON_NAME',
  lastName: 'PERSON_NAME',
  placeOfBirth: 'PERSON_NAME',
  picName: 'PERSON_NAME',
  // Pre-analysis contacts
  dealerPic: 'PERSON_NAME',
  lmiPic: 'PERSON_NAME',
  lfiPic: 'PERSON_NAME',
  customerPic: 'PERSON_NAME',
  companyName: 'COMPANY_NAME',
  projectOwner: 'COMPANY_NAME',
  repaymentSource: 'WORDS',
};

export function textField(key: string): TextKind | undefined {
  return TEXT_FIELDS[key];
}

/** The text with every character the kind does not allow taken out. */
export function cleanTextInput(kind: TextKind, raw: unknown): string {
  return String(raw ?? '').replace(NOT_ALLOWED[kind], '');
}

/** True when a typed key must be ignored; navigation keys and shortcuts always pass. */
export function blocksTextKey(kind: TextKind, key: string, ctrlOrMeta: boolean): boolean {
  if (ctrlOrMeta || key.length !== 1) return false;
  return cleanTextInput(kind, key) === '';
}
