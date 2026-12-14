import {numberField, numberKindError, numberKeysOf} from './field-types';
export function businessToday(now = new Date()) {
  return new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Bangkok',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(now);
}
const historicalDateKeys = new Set([
  'establishmentDate',
  'latestDeedDate',
  'deedDate',
  'ministerialDecreeDate',
  'dateOfBirth',
  'registrationDate',
  'applicationDate',
  'nibDate',
]);
// which keys are years, whole numbers or money comes from the one list in field-types.ts
const yearKeys = new Set(numberKeysOf('YEAR'));
const integerKeys = new Set(numberKeysOf('INTEGER'));
const moneyKeys = new Set(numberKeysOf('AMOUNT'));
const names: Record<string, string> = {
  deedDate: 'Deed Date',
  ministerialDecreeDate: 'Ministerial Decree Date',
  establishmentDate: 'Establishment Date',
  latestDeedDate: 'Latest Deed Date',
  dateOfBirth: 'Date of Birth',
  registrationDate: 'Registration Date',
  nibDate: 'NIB Established Date',
  expiredDate: 'Expiry Date',
  yearStarted: 'Year Started',
  years: 'Unit Years',
  fiscalYear: 'Fiscal Year',
  sharePercentage: 'Share Percentage',
  quantity: 'Unit Quantity',
  tenorMonths: 'Tenor',
  interestRate: 'Interest Rate',
  classTon: 'Class (ton)',
  experienceMonths: 'Experience Months',
  ageMonths: 'Age Months',
  depositedCapital: 'Deposited Capital',
  primaryCapital: 'Primary Capital',
  financingValue: 'Total Equipment Value',
  downPaymentValue: 'Down Payment',
  downPayment: 'Down Payment',
  tenor: 'Tenor',
  paidUpCapital: 'Paid up Capital',
  securityDeposit: 'Security Deposit',
  creditFacility: 'Credit Facility',
  monthlyInstallment: 'Monthly Installment',
  currentAssets: 'Current Assets',
  nonCurrentAssets: 'Non-Current Assets',
  totalAssets: 'Total Assets',
  currentLiabilities: 'Current Liabilities',
  nonCurrentLiabilities: 'Non-Current Liabilities',
  totalLiabilities: 'Total Liabilities',
  equity: 'Equity',
  totalLiabAndEquity: 'Total Liabilities & Equity',
  revenue: 'Revenue',
  grossMargin: 'Gross Margin',
  operatingMargin: 'Operating Margin',
  tax: 'Tax',
  netIncome: 'Net Income',
};
/** What an input takes by its kind (the step of a number). Limits are not here: they are the business rules of the field (Master Data). */
export function inputLimits(key: string): {step?: number | string} {
  const nf = numberField(key);
  if (!nf || nf.kind === 'DIGITS') return {};
  if (nf.kind === 'YEAR') return {step: 1};
  return {step: nf.kind === 'DECIMAL' ? '0.01' : 1};
}
function dateInputError(key: string, value: any): string {
  if (!historicalDateKeys.has(key) && key !== 'expiredDate') return '';
  if (
    value === undefined ||
    value === null ||
    String(value).trim() === '' ||
    String(value).trim() === '-' ||
    String(value).trim().toUpperCase() === 'OTHERS'
  )
    return '';
  const name = names[key] || key;
  const text =
    value instanceof Date
      ? Number.isNaN(value.getTime())
        ? 'invalid'
        : value.toISOString().slice(0, 10)
      : String(value).trim();
  const raw = text.slice(0, 10),
    match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(raw),
    date = new Date(raw + 'T00:00:00Z');
  if (
    !match ||
    Number.isNaN(date.getTime()) ||
    date.toISOString().slice(0, 10) !== raw
  )
    return `${name}: invalid date`;
  return '';
}

export function validateDateInputs(value: any): void {
  function walk(node: any, path: string) {
    if (!node || typeof node !== 'object') return;
    if (Array.isArray(node)) {
      node.forEach((x, i) => walk(x, x?.deedNumber ? `Deed ${x.deedNumber}` : `${path}[${i + 1}]`));
      return;
    }
    for (const [key, item] of Object.entries(node)) {
      if (Array.isArray(node.deeds) && ['establishment', 'amendment'].includes(key)) continue;
      const error = dateInputError(key, item);
      if (error) throw Error(`${path ? path + ': ' : ''}${error}`);
      if (item && typeof item === 'object' && !(item instanceof Date)) walk(item, path ? `${path} / ${key}` : key);
    }
  }
  walk(value, '');
}

export function validateStakeholderCapitals(value: any): void {
  if (!value || typeof value !== 'object') return;
  if (Array.isArray(value)) {
    for (const item of value) validateStakeholderCapitals(item);
    return;
  }
  if (Array.isArray(value.deeds)) {
    for (const deed of value.deeds) validateStakeholderCapitals(deed);
  }
  if (Array.isArray(value.stakeholders)) {
    for (const s of value.stakeholders) validateStakeholderCapitals(s);
  }
  for (const key of ['depositedCapital', 'primaryCapital']) {
    const err = fieldInputError(key, value[key]);
    if (err) throw Error(`${names[key] || key}: ${err}`);
  }
}

const PROPOSAL_NUMBER_KEYS: Record<string, string> = {
  securityDeposit: 'Security Deposit',
  downPayment: 'Down Payment',
  interestRate: 'Interest Rate',
  tenor: 'Tenor',
  tenorMonths: 'Tenor',
};

/** The numbers of the financing terms (deposit, down payment, rate, tenor), checked against their kind in field-types.ts. */
export function validateProposalTermsDigits(value: any): void {
  if (!value || typeof value !== 'object') return;
  const checkRecord = (rec: any) => {
    if (!rec || typeof rec !== 'object') return;
    for (const [key, label] of Object.entries(PROPOSAL_NUMBER_KEYS)) {
      const err = fieldInputError(key, rec[key]);
      if (err) throw Error(`${label}: ${err}`);
    }
  };

  if (value.proposal) checkRecord(value.proposal);
  if (value.financingProposal && typeof value.financingProposal === 'object') {
    checkRecord(value.financingProposal);
    for (const groupKey of [
      'termsFinancialLease',
      'termsSaleAndLeaseBack',
      'termsInstallmentFinancing',
      'termsUnassigned',
    ]) {
      checkRecord(value.financingProposal[groupKey]);
    }
  }
  checkRecord(value);
}

export function isValidWebsite(raw: string): boolean {
  const text = raw.trim();
  if (!text || /\s/.test(text)) return false;
  const withScheme = /^https?:\/\//i.test(text)
    ? text
    : /^[a-zA-Z][a-zA-Z0-9+.-]*:\/\//.test(text)
      ? ''
      : `https://${text}`;
  if (!withScheme) return false;
  try {
    const url = new URL(withScheme);
    if (!['http:', 'https:'].includes(url.protocol)) return false;
    const host = url.hostname;
    return /^[a-zA-Z0-9-]+(\.[a-zA-Z0-9-]+)+$/.test(host) && /\.[a-zA-Z]{2,}$/.test(host);
  } catch {
    return false;
  }
}

export function validateWebsiteInputs(value: any): void {
  if (!value || typeof value !== 'object') return;
  for (const container of [value, value.profile, value.customer]) {
    if (!container || typeof container !== 'object') continue;
    const err = fieldInputError('website', container.website);
    if (err) throw Error(err);
  }
}

export function fieldInputError(key: string, value: any): string {
  if (
    value === undefined ||
    value === null ||
    String(value).trim() === '' ||
    String(value).trim() === '-' ||
    (key === 'postalCode' && String(value).trim() === '00000') ||
    String(value).trim().toUpperCase() === 'OTHERS'
  )
    return '';
  const text = String(value).trim();
  // which characters a text takes, Title Case, no digits: business rules of the field (Master Data), not checked here
  const dateError = dateInputError(key, value);
  if (dateError) return dateError;
  const nf = numberField(key);
  if (nf && nf.kind !== 'DIGITS') {
    const number = Number(text);
    if (!Number.isFinite(number) || Math.abs(number) >= 1e16) return 'Invalid number';
    if ((yearKeys.has(key) || integerKeys.has(key)) && !Number.isInteger(number))
      return 'Must be a whole number';
    if (moneyKeys.has(key) && !/^[-]?\d{1,16}(\.\d{1,2})?$/.test(text)) return 'Max 2 decimal places';
    if (!Number.isInteger(number) && Math.abs(number * 100 - Math.round(number * 100)) > 0.0001)
      return 'Max 2 decimal places';
  }
  if (
    ['email', 'companyEmail', 'picEmail'].includes(key) &&
    !/^[a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,}$/.test(text)
  )
    return 'Email must be a valid company email';
  if (key === 'website' && !isValidWebsite(text))
    return 'Website must be a valid URL or domain (e.g. https://company.com or www.company.com).';
  // digits only (NIB, RT, deed number), a phone's digits and characters, a value that may not be negative: business rules (Master Data)
  return '';
}
const PART_NAMES: Record<string, string> = {
  termsFinancialLease: 'Financial Lease',
  termsSaleAndLeaseBack: 'Sale and Lease Back',
  termsInstallmentFinancing: 'Installment Financing',
  termsUnassigned: 'Terms',
  facilityProposed: 'Facility Proposed',
  realizationPlan: 'Unit Realization Plan',
  units: 'Equipment units',
};
/**
 * Server check of every number field (the keys of field-types.ts) anywhere in a saved body: throws "<where>: <Field>: <problem>"
 * for the first value that is not a number of its kind (letters, too many decimals, a minus where none is allowed). Empty values
 * and "-" pass; limits come from business rules.
 */
export function validateNumberInputs(value: any): void {
  function walk(node: any, path: string) {
    if (!node || typeof node !== 'object' || node instanceof Date) return;
    if (Array.isArray(node)) {
      node.forEach((x, i) => walk(x, `${path} row ${i + 1}`));
      return;
    }
    for (const [key, item] of Object.entries(node)) {
      if (item && typeof item === 'object') {
        // the screen's words for the parts of the financing proposal, not the API keys
        const part = PART_NAMES[key] ?? key;
        walk(item, path ? `${path} / ${part}` : part);
        continue;
      }
      const error = numberKindError(key, item);
      if (error) throw Error(`${path ? path + ': ' : ''}${names[key] || key}: ${error}`);
    }
  }
  walk(value, '');
}
export function validateInput(value: any): void {
  function walk(node: any, path: string) {
    if (!node || typeof node !== 'object') return;
    if (Array.isArray(node)) {
      node.forEach((x, i) => walk(x, x?.deedNumber ? `Deed ${x.deedNumber}` : `${path}[${i + 1}]`));
      return;
    }
    for (const [key, item] of Object.entries(node)) {
      if (Array.isArray(node.deeds) && ['establishment', 'amendment'].includes(key)) continue;

      const error = fieldInputError(key, item);
      if (error) throw Error(`${path ? path + ': ' : ''}${error}`);
      if (item && typeof item === 'object') walk(item, path ? `${path} / ${key}` : key);
    }
    // required fields are the Workflow's mandatory fields; ID numbers (digits only, letters and digits) are business rules of the field
  }
  walk(value, '');
}
