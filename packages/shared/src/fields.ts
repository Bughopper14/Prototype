export type Field = {
  key: string;
  label: string;
  type?: string;
  options?: string[];
  optionLabels?: Record<string, string>;
  wide?: boolean;
  required?: boolean;
  unit?: string;
  /** false renders a plain input/select even when the key has a master-data list. */
  master?: boolean;
  /** Read-only for this field only (the user cannot change it). */
  locked?: boolean;
  /** Value of a new blank row; when omitted, the first option (or ''/0/null) is used. */
  defaultValue?: string;
};
const f = (key: string, label: string, type = 'text', options?: string[]): Field => ({
  key,
  label,
  type,
  options,
});

const LOWERCASE_WORDS = new Set(['at', 'in', 'or', 'of', 'dan', 'yang', 'di', 'ke', 'dari']);
const UPPERCASE_WORDS = new Set([
  'rt',
  'rw',
  'ktp',
  'nik',
  'sk',
  'npwp',
  'kitas',
  'nib',
  'pic',
  'fap',
  'cfo',
  'ceo',
  'coo',
  'los',
  'crm',
  'id',
  'idr',
  'zip',
  'pt',
  'cv',
  'ud',
  'pd',
  'po',
  'fa',
  'ksp',
  'nv',
  'tbk',
  'llc',
  'ltd',
  'inc',
  'corp',
  'bumn',
  'bumd',
  'pma',
  'pmdn',
  'blu',
  'perum',
  'koperasi',
]);

export function toTitleCase(str: string): string {
  if (!str) return '';
  return str.replace(/\b[a-zA-Z]+\b/g, (word, offset: number) => {
    const lower = word.toLowerCase();
    if (UPPERCASE_WORDS.has(lower)) {
      return lower.toUpperCase();
    }
    if (offset > 0 && LOWERCASE_WORDS.has(lower)) {
      return lower;
    }
    return lower.charAt(0).toUpperCase() + lower.slice(1);
  });
}

/**
 * Formats company name with proper legal entity casing:
 * - 2-letter / acronym prefixes (PT, CV, UD, PD, FA, KSP) are strictly UPPERCASE
 * - Subsequent words are Title Case / Camel Case
 * - Preserves dots and spacing (e.g. "PT. Semangat Bersama" or "PT Semangat Bersama")
 */
export function formatCompanyName(str: string): string {
  if (!str) return '';
  const legalUpper = new Set(['pt', 'cv', 'ud', 'pd', 'po', 'fa', 'ksp', 'nv']);
  const legalTitle = new Set(['koperasi', 'yayasan', 'perum', 'perusda', 'firma']);
  const keepAcronyms = /[a-z]/.test(str);
  const acronyms = keepAcronyms
    ? new Set((str.match(/\b[A-Z]{2,}\b/g) || []).filter(w => !legalTitle.has(w.toLowerCase()) && w !== 'TBK'))
    : new Set<string>();

  let formatted = toTitleCase(str);

  const m = formatted.match(/^([a-zA-Z]+)(\.?)([\s]*)(.*)$/);
  if (m) {
    const rawWord = m[1].toLowerCase();
    if (legalUpper.has(rawWord)) {
      const prefix = m[1].toUpperCase();
      const dot = m[2] ? '.' : '';
      const space = m[3];
      const rest = m[4] ? toTitleCase(m[4]) : '';
      formatted = prefix + dot + space + rest;
    } else if (legalTitle.has(rawWord)) {
      const prefix = rawWord.charAt(0).toUpperCase() + rawWord.slice(1);
      const dot = m[2] ? '.' : '';
      const space = m[3];
      const rest = m[4] ? toTitleCase(m[4]) : '';
      formatted = prefix + dot + space + rest;
    }
  }

  if (acronyms.size) {
    formatted = formatted.replace(/\b[a-zA-Z]{2,}\b/g, w => (acronyms.has(w.toUpperCase()) ? w.toUpperCase() : w));
  }

  formatted = formatted.replace(/\bTBK\b/g, 'Tbk');
  formatted = formatted.replace(/\bKOPERASI\b/g, 'Koperasi');
  formatted = formatted.replace(/\bPERUM\b/g, 'Perum');

  return formatted;
}

/** A company name as compared for "already registered": case, spaces, dots, commas and a trailing Tbk or Persero do not count (user, 21/12). */
export function companyNameKey(name: unknown): string {
  return String(name ?? '')
    .toLowerCase()
    .replace(/[.,]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .replace(/\s+(tbk|persero)$/, '');
}

export const profileFields = [
  f('branchCode', 'Branch', 'select'),
  f('customerStatus', 'Customer Relationship', 'select', ['NEW', 'EXISTING']),
  f('companyFullAddress', 'Company Full Address', 'textarea'),
  f('companyAddress', 'Company Address / Domicile', 'textarea'),
  f('province', 'Province'),
  f('city', 'City'),
  f('district', 'District'),
  f('village', 'Village / Sub-district'),
  f('rt', 'RT'),
  f('rw', 'RW'),
  f('postalCode', 'Postal Code'),
  f('phoneFax', 'Phone / Fax'),
  f('email', 'Company Email', 'email'),
  f('website', 'Website'),
  f('mainBusiness', 'Main Business'),
  f('experienceYears', 'Experience (Years)', 'number'),
  f('experienceMonths', 'Experience (Months)', 'number'),
  f('locationStatus', 'Business Premises', 'select'),
  f('repaymentSource', 'Source of Repayment'),
  f('latestDeedNo', 'Latest Deed Number'),
  f('latestDeedDate', 'Latest Deed Date', 'date'),
  f('industrySegment', 'Industry', 'select'),
  f('businessRole', 'Business Role', 'select'),
  f('assetSummaryHeLiuGong', 'Asset Summary HE LiuGong', 'number'),
  f('assetSummaryTruckLiuGong', 'Asset Summary Truck LiuGong', 'number'),
  f('assetSummaryHeNonLiuGong', 'Asset Summary HE Non-LiuGong', 'number'),
  f('assetSummaryTruckNonLiuGong', 'Asset Summary Truck Non-LiuGong', 'number'),
  f('financingPurposeDetail', 'Financing Purpose Detail'),
  f('referenceComments', 'Bank Reference Comments'),
  f('financingProposalJson', 'Financing Proposal JSON'),
];

export const customerFields = [
  f('companyName', 'Company Name'),
  f('companyType', 'Business Category', 'select'),
  f('nib', 'NIB'),
  f('nibDate', 'NIB Established Date', 'date'),
  f('npwp', 'NPWP'),
  f('establishmentActNo', 'Establishment Deed Number'),
  f('establishmentDate', 'Establishment Deed Date', 'date'),
];

export const picFields = [
  f('picName', 'Contact Name'),
  f('position', 'Position'),
  f('phone', 'Phone Number'),
  f('email', 'Email', 'email'),
  f('country', 'Country'),
  f('province', 'Province'),
  f('city', 'City / Regency'),
  f('district', 'District'),
  f('village', 'Village / Sub-District'),
  f('rt', 'RT'),
  f('rw', 'RW'),
  f('postalCode', 'Postal Code'),
  {...f('currentAddress', 'Full Address', 'textarea'), wide: true},
];

/**
 * Stakeholder fields (crm_fap_legal_stakeholders). Representative type, position and designation are Master Data
 * selects; the other selects are the ENUM values of the table, and an empty choice is stored as NULL.
 */
export const stakeholderFields = [
  f('representativeType', 'Representative Type', 'select'),
  {...f('positions', 'Positions', 'select'), defaultValue: ''},
  f('stakeholderType', 'Type', 'select', ['INDIVIDUAL', 'CORPORATE']),
  {...f('signatory', 'Signatory', 'select', ['YES', 'NO']), defaultValue: ''},
  {
    ...f('idType', 'ID Type', 'select', ['KTP_NPWP', 'PASSPORT_KITAS']),
    optionLabels: {KTP_NPWP: 'KTP - NPWP', PASSPORT_KITAS: 'PASSPORT - KITAS'},
    defaultValue: '',
  },
  f('idNumber', 'ID Number - [KTP or PASSPORT]'),
  f('idNumberSecondary', 'ID Number - [NPWP or KITAS]'),
  {...f('title', 'Title', 'select', ['MR', 'MRS', 'MS', 'DR', 'OTHER']), defaultValue: ''},
  f('firstName', 'First Name'),
  f('middleName', 'Middle Name'),
  f('lastName', 'Last Name'),
  f('placeOfBirth', 'Place of Birth'),
  f('dateOfBirth', 'Date of Birth', 'date'),
  f('ageYears', 'Age (Years)', 'number'),
  f('ageMonths', 'Age (Months)', 'number'),
  {
    ...f('maritalStatus', 'Marital Status', 'select', [
      'SINGLE',
      'MARRIED',
      'DIVORCED',
      'WIDOWED',
      'OTHER',
    ]),
    defaultValue: '',
  },
  {...f('designation', 'Designation', 'select'), defaultValue: ''},
  f('occupation', 'Occupation'),
  f('email', 'Email', 'email'),
  f('mobilePhone', 'Mobile Phone', 'tel'),
  {...f('gender', 'Gender', 'select', ['MALE', 'FEMALE', 'OTHER']), defaultValue: ''},
  f('sharePercentage', 'Percentage Share', 'number'),
  {...f('depositedCapital', 'Deposited Capital (IDR)', 'number'), defaultValue: ''},
  {...f('primaryCapital', 'Primary Capital (IDR)', 'number'), defaultValue: ''},
  f('citizenship', 'Citizenship', 'select', ['INDONESIAN', 'FOREIGN']),
  f('country', 'Country'),
  f('province', 'Province'),
  f('cityRegency', 'City / Regency'),
  f('district', 'District'),
  f('village', 'Village / Sub-District'),
  f('address', 'Address'),
  f('postalCode', 'Postal / ZIP Code'),
  f('rt', 'RT'),
  f('rw', 'RW'),
];

/** Value of every address field of a foreign stakeholder (citizenship FOREIGN, identified by PASSPORT - KITAS): the Indonesian region lists do not apply. */
export const FOREIGN_REGION_VALUE = 'Others';
/** The address fields of a foreign stakeholder, all "Others": Country, the regions, RT, RW, the street address and the postal code. */
export const FOREIGN_REGION_KEYS: readonly string[] = ['country', 'province', 'cityRegency', 'district', 'village', 'rt', 'rw', 'address', 'postalCode'];

export const projectFields = [
  f('projectOwner', 'Project Owner'),
  f('projectLocation', 'Location'),
  f('projectRole', 'Role in Project'),
  {...f('contractStatus', 'Contract Status', 'select', ['EXISTING', 'NEW']), defaultValue: ''},
];

export const bankFields = [
  f('bankOrFinInstitution', 'Bank / Financial Institution'),
  f('currency', 'Currency', 'select'),
  {...f('creditFacility', 'Credit Facility (IDR)', 'number'), defaultValue: ''},
  {...f('monthlyInstallment', 'Monthly Installment (IDR)', 'number'), defaultValue: ''},
  {...f('yearStarted', 'Year Started', 'number'), defaultValue: ''},
  {...f('interestRate', 'Interest Rate (%)', 'number'), defaultValue: ''},
  f('paymentRecord', 'Payment Record'),
  {...f('facilityStatus', 'Facility Status', 'select', ['ACTIVE', 'SETTLED']), defaultValue: ''},
];

export const proposalFields = [
  f('facilityPurpose', 'Facility Purpose', 'select'),
  f('purposeDetail', 'Purpose Details'),
  f('financingMethod', 'Financing Method', 'select'),
  f('currency', 'Currency', 'select'),
  f('financingValue', 'Total Equipment Value (IDR)', 'number'),
  f('downPaymentValue', 'Down Payment (IDR)', 'number'),
  f('securityDeposit', 'Security Deposit (IDR)', 'number'),
  f('interestRate', 'Annual Interest Rate (%)', 'number'),
  f('tenorMonths', 'Tenor (Months)', 'number'),
  f('paymentMethod', 'Payment Timing', 'select'),
  f('applicationSource', 'Application Source'),
  f('termsNotes', 'Terms and Notes'),
];

export const financialFields = [
  f('currentAssets', 'Current Assets', 'number'),
  f('nonCurrentAssets', 'Non-Current Assets', 'number'),
  f('totalAssets', 'Total Assets', 'number'),
  f('currentLiabilities', 'Current Liabilities', 'number'),
  f('nonCurrentLiabilities', 'Non-Current Liabilities', 'number'),
  f('totalLiabilities', 'Total Liabilities', 'number'),
  f('equity', 'Equity', 'number'),
  f('totalLiabAndEquity', 'Total Liabilities & Equity', 'number'),
  f('revenue', 'Revenue', 'number'),
  f('grossMargin', 'Gross Profit', 'number'),
  f('operatingMargin', 'Operating Profit (EBIT)', 'number'),
  f('tax', 'Tax', 'number'),
  f('netIncome', 'Net Income', 'number'),
];

export const blank = (fields: Field[]) =>
  Object.fromEntries(
    fields.map(f => [
      f.key,
      f.defaultValue ?? f.options?.[0] ?? (f.type === 'number' ? 0 : f.type === 'date' ? null : ''),
    ]),
  );
/** Shows a code or key as words: underscores, and hyphens in a code written in capitals (SUBMITTED-TO-BS), become spaces. */
export const label = (s: string) =>
  s ? toTitleCase((/^[A-Z0-9]+(-[A-Z0-9]+)+$/.test(s) ? s.replaceAll('-', ' ') : s).replaceAll('_', ' ')) : '—';
export const legalDeedFields = [
  f('deedNumber', 'Deed Number'),
  f('deedDate', 'Deed Date', 'date'),
  f('ministerialDecreeNumber', 'Ministerial Decree Number'),
  f('ministerialDecreeDate', 'Ministerial Decree Date', 'date'),
];
