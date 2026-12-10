import {cleanTextInput, numberField, numberKindError, numberKeysOf} from './field-types';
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
  email: 'Email',
  companyEmail: 'Company Email',
  picEmail: 'PIC Email',
  mobilePhone: 'Mobile Phone',
  phone: 'Phone Number',
  rt: 'RT',
  rw: 'RW',
  financingValue: 'Total Equipment Value',
  downPaymentValue: 'Down Payment',
  downPayment: 'Down Payment',
  tenor: 'Tenor',
  nib: 'NIB',
  npwp: 'NPWP',
  establishmentActNo: 'Establishment Deed Number',
  deedNumber: 'Deed Number',
  paidUpCapital: 'Paid up Capital',
  securityDeposit: 'Security Deposit',
  creditFacility: 'Credit Facility',
  monthlyInstallment: 'Monthly Installment',
  unitPrice: 'Unit Price',
  totalPrice: 'Total Price',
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
  repaymentSource: 'Source of Repayment',
  projectLocation: 'Location',
  projectOwner: 'Project Owner',
  picName: 'Contact Name',
  firstName: 'First Name',
  middleName: 'Middle Name',
  lastName: 'Last Name',
  placeOfBirth: 'Place of Birth',
};
export function inputLimits(
  key: string,
  now = new Date(),
): {min?: number | string; max?: number | string; step?: number | string} {
  const today = businessToday(now),
    year = Number(today.slice(0, 4));
  if (key === 'dateOfBirth') return {min: '1900-01-01', max: today};
  if (historicalDateKeys.has(key)) return {min: '1900-01-01', max: today};
  const nf = numberField(key);
  if (!nf || nf.kind === 'DIGITS') return {};
  if (nf.kind === 'YEAR') return {min: 1900, max: year, step: 1};
  const step = nf.kind === 'DECIMAL' ? '0.01' : 1;
  return {...(nf.min !== undefined ? {min: nf.min} : {}), ...(nf.max !== undefined ? {max: nf.max} : {}), step};
}
function dateInputError(key: string, value: any, now = new Date()): string {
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
    date.toISOString().slice(0, 10) !== raw ||
    raw < '1900-01-01'
  )
    return `${name}: invalid date (min 1900)`;
  if (historicalDateKeys.has(key) && raw > businessToday(now)) return `${name} cannot be future date`;
  return '';
}

export function validateDateInputs(value: any, now = new Date()): void {
  function walk(node: any, path: string) {
    if (!node || typeof node !== 'object') return;
    if (Array.isArray(node)) {
      node.forEach((x, i) => walk(x, x?.deedNumber ? `Deed ${x.deedNumber}` : `${path}[${i + 1}]`));
      return;
    }
    for (const [key, item] of Object.entries(node)) {
      if (Array.isArray(node.deeds) && ['establishment', 'amendment'].includes(key)) continue;
      const error = dateInputError(key, item, now);
      if (error) throw Error(`${path ? path + ': ' : ''}${error}`);
      if (item && typeof item === 'object' && !(item instanceof Date)) walk(item, path ? `${path} / ${key}` : key);
    }
  }
  walk(value, '');
}

export function stakeholderNameError(stakeholder: any): string {
  if (!stakeholder || typeof stakeholder !== 'object') return '';
  for (const key of ['name', 'firstName', 'middleName', 'lastName', 'placeOfBirth']) {
    const val = String(stakeholder[key] ?? '').trim();
    if (val && /\d/.test(val)) {
      const label = names[key] || 'Stakeholder Name';
      return `${label}: letters only (no numbers)`;
    }
  }
  return '';
}

export function validateStakeholderNames(value: any): void {
  if (!value || typeof value !== 'object') return;
  if (Array.isArray(value)) {
    for (const item of value) validateStakeholderNames(item);
    return;
  }
  if (Array.isArray(value.deeds)) {
    for (const deed of value.deeds) validateStakeholderNames(deed);
  }
  if (Array.isArray(value.stakeholders)) {
    for (const s of value.stakeholders) {
      const err = stakeholderNameError(s);
      if (err) throw Error(err);
    }
  }
  if ('stakeholderType' in value || 'representativeType' in value || 'firstName' in value || 'lastName' in value) {
    const err = stakeholderNameError(value);
    if (err) throw Error(err);
  }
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

export function stakeholderIdError(stakeholder: any): Record<string, string> {
  const errors: Record<string, string> = {};
  if (!stakeholder || typeof stakeholder !== 'object') return errors;
  const rawType = String(
    stakeholder.idType || (stakeholder.citizenship === 'FOREIGN' ? 'PASSPORT_KITAS' : 'KTP_NPWP'),
  ).toUpperCase();
  const isKtpNpwp = rawType === 'KTP_NPWP' || rawType === 'KTP' || rawType === 'NPWP';
  if (!isKtpNpwp) return errors;

  const id = String(stakeholder.idNumber ?? '').trim();
  if (id) {
    if (rawType === 'NPWP') {
      if (!/^\d{15,16}$/.test(id)) errors.idNumber = 'NPWP number must be 15 or 16 digits (numbers only).';
    } else if (!/^\d{16}$/.test(id)) {
      errors.idNumber = 'KTP number (NIK) must be exactly 16 digits (numbers only).';
    }
  }

  const secId = String(stakeholder.idNumberSecondary ?? '').trim();
  if (secId && !/^\d{15,16}$/.test(secId)) {
    errors.idNumberSecondary = 'NPWP number must be 15 or 16 digits (numbers only).';
  }
  return errors;
}

export function validateStakeholderIds(value: any): void {
  if (!value || typeof value !== 'object') return;
  if (Array.isArray(value)) {
    for (const item of value) validateStakeholderIds(item);
    return;
  }
  if (Array.isArray(value.deeds)) {
    for (const deed of value.deeds) validateStakeholderIds(deed);
  }
  if (Array.isArray(value.stakeholders)) {
    for (const s of value.stakeholders) validateStakeholderIds(s);
  }
  const errs = stakeholderIdError(value);
  const first = errs.idNumber || errs.idNumberSecondary;
  if (first) throw Error(first);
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

export function bankYearStartedError(yearStarted: unknown, nibDate?: unknown, now = new Date()): string {
  if (yearStarted === undefined || yearStarted === null) return '';
  const text = String(yearStarted).trim();
  if (!text || text === '-') return '';
  const n = Number(text);
  if (!Number.isFinite(n)) return 'Invalid number';
  if (!Number.isInteger(n)) return 'Must be a whole number';
  const currentYear = Number(businessToday(now).slice(0, 4));
  let nibYear: number | null = null;
  if (nibDate !== undefined && nibDate !== null) {
    const nibStr =
      nibDate instanceof Date
        ? Number.isNaN(nibDate.getTime())
          ? ''
          : nibDate.toISOString().slice(0, 10)
        : String(nibDate).trim();
    const m = /^(\d{4})/.exec(nibStr);
    if (m) {
      const y = Number(m[1]);
      if (y >= 1900 && y <= currentYear) nibYear = y;
    }
  }
  const minYear = nibYear ?? 1900;
  if (n < minYear) {
    return nibYear
      ? `Cannot be earlier than company NIB year (${nibYear})`
      : 'Min: 1900';
  }
  if (n > currentYear) return `Max: ${currentYear}`;
  return '';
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

export function sanitizeCompanyName(raw: string): string {
  return cleanTextInput('COMPANY_NAME', raw);
}

export function companyNameError(raw: unknown): string {
  if (raw === undefined || raw === null) return '';
  const text = String(raw).trim();
  if (!text || text === '-') return '';
  if (/[^A-Za-z0-9\s.,&'()-]/.test(text)) return 'Company name cannot contain special characters.';
  if (!/[A-Za-z]/.test(text)) return 'Company name must contain at least one letter.';
  return '';
}

export function validateCompanyNameInputs(value: any): void {
  if (!value || typeof value !== 'object') return;
  for (const container of [value, value.profile, value.customer]) {
    if (!container || typeof container !== 'object') continue;
    const err = companyNameError(container.companyName);
    if (err) throw Error(err);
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

export function fieldInputError(key: string, value: any, now = new Date()): string {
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
  if (key === 'repaymentSource' && /\d/.test(text)) return 'Letters only (no numbers)';
  if (['firstName', 'middleName', 'lastName', 'placeOfBirth'].includes(key) && /\d/.test(text))
    return 'Letters only (no numbers)';
  if (['projectLocation', 'projectOwner', 'picName'].includes(key)) {
    const example =
      key === 'picName' ? 'Budi Santoso' : key === 'projectOwner' ? 'PT Freeport Indonesia' : 'Jakarta';
    if (
      text.length > 1 &&
      text === text.toUpperCase() &&
      /[A-Z]/.test(text) &&
      !['PT', 'CV', 'UD'].includes(text)
    )
      return `Must be Title Case (e.g. "${example}")`;
    if (/^[a-z]/.test(text)) return `Must start with a capital letter (e.g. "${example}")`;
  }
  const dateError = dateInputError(key, value, now);
  if (dateError) return dateError;
  const nf = numberField(key);
  if (nf && nf.kind !== 'DIGITS') {
    const number = Number(text),
      limits = inputLimits(key, now);
    if (!Number.isFinite(number) || Math.abs(number) >= 1e16) return 'Invalid number';
    if ((yearKeys.has(key) || integerKeys.has(key)) && !Number.isInteger(number))
      return 'Must be a whole number';
    if (limits.min !== undefined && number < Number(limits.min)) return `Min: ${limits.min}`;
    if (limits.max !== undefined && number > Number(limits.max)) return `Max: ${limits.max}`;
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
  if (key === 'companyName') return companyNameError(text);
  if (
    ['phone', 'mobilePhone', 'phoneFax'].includes(key) &&
    (!/^\+?[\d\s().-]+$/.test(text) ||
      text.replace(/\D/g, '').length < 7 ||
      text.replace(/\D/g, '').length > 15)
  )
    return 'Use 7-15 digits';
  if (['rt', 'rw'].includes(key) && !/^\d{1,3}$/.test(text)) return 'Must be 1–3 digits';
  if (key === 'nib' && !/^\d{13}$/.test(text)) return 'Must be 13 digits';
  if (key === 'npwp' && !/^\d{15,16}$/.test(text)) return 'Must be 15 or 16 digits';
  if (nf?.kind === 'DIGITS' && !['phone', 'mobilePhone', 'phoneFax'].includes(key) && !/^\d+$/.test(text))
    return 'Must contain digits only';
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
 * and "-" pass; min/max limits are shown under the field and do not stop a draft from saving.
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
export function validateInput(value: any, now = new Date(), requireCompleteOwnership = false): void {
  function walk(node: any, path: string) {
    if (!node || typeof node !== 'object') return;
    if (Array.isArray(node)) {
      node.forEach((x, i) => walk(x, x?.deedNumber ? `Deed ${x.deedNumber}` : `${path}[${i + 1}]`));
      return;
    }
    for (const [key, item] of Object.entries(node)) {
      if (Array.isArray(node.deeds) && ['establishment', 'amendment'].includes(key)) continue;

      const error = fieldInputError(key, item, now);
      if (error) throw Error(`${path ? path + ': ' : ''}${error}`);
      if (item && typeof item === 'object') walk(item, path ? `${path} / ${key}` : key);
    }
    const required = (record: any, keys: string[], context: string) => {
      for (const key of keys)
        if (record[key] === undefined || record[key] === null || String(record[key]).trim() === '')
          throw Error(`${context}: ${names[key] || key} is required.`);
    };
    if (node.pic && typeof node.pic === 'object' && requireCompleteOwnership)
      required(
        node.pic,
        ['picName', 'position', 'phone', 'email', 'currentAddress', 'city', 'province', 'postalCode'],
        'Primary contact (PIC)',
      );
    if (Array.isArray(node.projects))
      node.projects.forEach((r: any) =>
        required(r, ['projectOwner', 'projectLocation', 'projectRole', 'contractStatus'], 'Project contract'),
      );
    if (Array.isArray(node.bankReferences))
      node.bankReferences.forEach((r: any) =>
        required(
          r,
          [
            'bankOrFinInstitution',
            'currency',
            'creditFacility',
            'monthlyInstallment',
            'yearStarted',
            'interestRate',
            'paymentRecord',
            'facilityStatus',
          ],
          'Bank facility',
        ),
      );
    if (Array.isArray(node.units))
      node.units.forEach((r: any) =>
        required(r, ['quantity', 'unitCategory', 'brand', 'modelName'], 'Equipment unit'),
      );
    if (node.idNumber) {
      const id = String(node.idNumber).trim();
      const rawType = String(node.idType || '').toUpperCase();
      const idType = rawType === 'PASSPORT_KITAS' ? 'PASSPORT' : rawType === 'KTP_NPWP' ? 'KTP' : rawType;
      if (idType === 'NPWP') {
        if (!/^\d{15,16}$/.test(id))
          throw Error('NPWP stakeholder must be 15 or 16 digits.');
      } else if (idType === 'PASSPORT') {
        if (!/^[A-Za-z0-9]{5,20}$/.test(id))
          throw Error('Passport number must be 5–20 alphanumeric characters.');
      } else if (idType === 'KITAS') {
        if (!/^[A-Za-z0-9]{5,25}$/.test(id.replace(/\s/g, '')))
          throw Error('KITAS number must be 5–25 alphanumeric characters.');
      } else if (idType === 'KTP') {
        if (!/^\d{16}$/.test(id))
          throw Error('KTP stakeholder must be exactly 16 digits.');
      }
    }
    if (node.idNumberSecondary) {
      const secId = String(node.idNumberSecondary).trim();
      const rawType = String(node.idType || '').toUpperCase();
      if (rawType === 'KTP_NPWP' || rawType === 'NPWP') {
        if (!/^\d{15,16}$/.test(secId))
          throw Error('NPWP stakeholder must be 15 or 16 digits.');
      }
    }
    if (
      node.deedDate &&
      node.ministerialDecreeDate &&
      String(node.ministerialDecreeDate).slice(0, 10) < String(node.deedDate).slice(0, 10)
    )
      throw Error('Ministerial Decree date cannot be earlier than the deed date.');
    if (
      node.registrationDate &&
      node.expiredDate &&
      String(node.expiredDate).slice(0, 10) < String(node.registrationDate).slice(0, 10)
    )
      throw Error('Expiry date cannot be earlier than the registration date.');
    if (
      node.financingValue !== undefined &&
      node.downPaymentValue !== undefined &&
      Number(node.financingValue) > 0 &&
      Number(node.downPaymentValue) >= Number(node.financingValue)
    )
      throw Error('Down payment must be less than the financing value.');
    if (Array.isArray(node.financialStatements)) {
      const years = node.financialStatements.map((r: any) => Number(r.fiscalYear));
      if (new Set(years).size !== years.length) throw Error('Fiscal years must not contain duplicates.');
      if (years.length > 3) throw Error('Maximum 3 fiscal years allowed.');
      const cents = (v: any) => {
        const text = String(v ?? 0),
          negative = text.startsWith('-'),
          [whole, part = ''] = text.replace(/^-/, '').split('.');
        return (negative ? -1n : 1n) * (BigInt(whole || '0') * 100n + BigInt(part.padEnd(2, '0')));
      };
      for (const r of node.financialStatements) {
        const assets = cents(r.currentAssets) + cents(r.nonCurrentAssets),
          liabilities = cents(r.currentLiabilities) + cents(r.nonCurrentLiabilities);
        if (
          assets !== cents(r.totalAssets) ||
          liabilities !== cents(r.totalLiabilities) ||
          assets !== liabilities + cents(r.equity) ||
          assets !== cents(r.totalLiabAndEquity)
        )
          throw Error(`Financial statement ${r.fiscalYear}: balance sheet does not balance.`);
      }
    }
    if (Array.isArray(node.stakeholders) && node.stakeholders.length) {
      const total = node.stakeholders.reduce(
        (sum: number, r: any) => sum + Number(r.sharePercentage || 0),
        0,
      );
      if (total > 100.01)
        throw Error(`Total share ownership cannot exceed 100%. Currently ${total.toFixed(2)}%.`);
      if (requireCompleteOwnership && Math.abs(total - 100) > 0.01)
        throw Error(`Total share ownership must equal 100%. Currently ${total.toFixed(2)}%.`);
    }
  }
  walk(value, '');
}
