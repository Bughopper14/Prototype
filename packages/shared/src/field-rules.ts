/**
 * Business rules of form fields (Master Data > Business Rules). A business rule is one row of crm_master_business_rules: a value type, an
 * operator and a value (e.g. NUMBER >= 100000000). A form field gets rules through crm_master_form_field_business_rules.
 *
 * The value types and the operators are listed here, with what each operator checks; CHECK constraints keep the table equal to this list.
 * A rule checks INPUT only: what the user types or changes. A value saved earlier stays valid when a rule changes later (there is no
 * frozen copy), and the stage submit does not check rules.
 */
import {cleanPastedNumber, numberField, type NumberField} from './field-types';

export type RuleValueType = 'NUMBER' | 'DATE' | 'TEXT';

export const RULE_VALUE_TYPES: {code: RuleValueType; label: string}[] = [
  {code: 'NUMBER', label: 'Number'},
  {code: 'DATE', label: 'Date'},
  {code: 'TEXT', label: 'Text'},
];

type Compared = number | string;

export type RuleOperator = {
  code: string;
  symbol: string;
  label: string;
  types: RuleValueType[];
  check: (typed: Compared, rule: Compared) => boolean;
};

/** The operators a business rule can use. LIKE means "contains" and is checked here, so % and _ are plain characters, not wildcards. */
export const RULE_OPERATORS: RuleOperator[] = [
  {
    code: 'GTE',
    symbol: '>=',
    label: 'Greater than or equal',
    types: ['NUMBER', 'DATE'],
    check: (a, b) => a >= b,
  },
  {code: 'GT', symbol: '>', label: 'Greater than', types: ['NUMBER', 'DATE'], check: (a, b) => a > b},
  {
    code: 'LTE',
    symbol: '<=',
    label: 'Less than or equal',
    types: ['NUMBER', 'DATE'],
    check: (a, b) => a <= b,
  },
  {code: 'LT', symbol: '<', label: 'Less than', types: ['NUMBER', 'DATE'], check: (a, b) => a < b},
  {code: 'EQ', symbol: '=', label: 'Equal', types: ['NUMBER', 'DATE', 'TEXT'], check: (a, b) => a === b},
  {
    code: 'NEQ',
    symbol: '!=',
    label: 'Not equal',
    types: ['NUMBER', 'DATE', 'TEXT'],
    check: (a, b) => a !== b,
  },
  {
    code: 'LIKE',
    symbol: 'LIKE',
    label: 'Contains',
    types: ['TEXT'],
    check: (a, b) => String(a).includes(String(b)),
  },
];

const OPERATOR_BY_CODE = new Map(RULE_OPERATORS.map(o => [o.code, o]));
export const ruleOperator = (code: string) => OPERATOR_BY_CODE.get(code);
export const operatorsFor = (type: RuleValueType) => RULE_OPERATORS.filter(o => o.types.includes(type));
export const isRuleValueType = (v: unknown): v is RuleValueType => RULE_VALUE_TYPES.some(t => t.code === v);

/** A row of crm_master_business_rules. */
export type BusinessRule = {
  id: string;
  code: string;
  name: string | null;
  valueType: RuleValueType;
  operatorCode: string;
  value: string;
  isActive: boolean;
};

/** A rule attached to a form field, as the application screens load it. */
export type AttachedRule = Pick<BusinessRule, 'code' | 'valueType' | 'operatorCode' | 'value'> & {
  formFieldCode: string;
  formCode: string;
  sectionCode: string;
  fieldKey: string;
  /** The field label and section name, for messages. */
  label?: string;
  sectionName?: string;
};

/** Fields whose value is a date (YYYY-MM-DD). */
export const DATE_FIELD_KEYS: ReadonlySet<string> = new Set([
  'dateOfBirth',
  'deedDate',
  'establishmentDate',
  'latestDeedDate',
  'ministerialDecreeDate',
  'nibDate',
  'preAnalysisDate',
  'deliveryDate',
  'signatureDate',
]);

/** Master field keys (crm_master_form_fields.field_key) that name an input by another key: Financing Value and the unit realization plan. */
const MASTER_KEY_INPUT: Record<string, string> = {
  financingValueProp: 'financingValue',
  propAssetLgHe: 'lgHe',
  propAssetLgTruck: 'lgTruck',
  propAssetNlgHe: 'nlgHe',
  propAssetNlgTruck: 'nlgTruck',
};
/** The terms columns of the financing proposal: fl (Financial Lease), slb (Sale and Lease Back), if (Installment Financing) + the field. */
const TERMS_INPUT: Record<string, string> = {
  Deposit: 'securityDeposit',
  Rate: 'interestRate',
  Tenor: 'tenor',
  DownPayment: 'downPayment',
};

/** The input key a master field key stands for (flRate is the interest rate of the Financial Lease terms); most keys are the same. */
export function inputKeyOf(fieldKey: string): string {
  if (MASTER_KEY_INPUT[fieldKey]) return MASTER_KEY_INPUT[fieldKey];
  const m = /^(fl|slb|if)([A-Z]\w*)$/.exec(fieldKey);
  return m && TERMS_INPUT[m[2]] ? TERMS_INPUT[m[2]] : fieldKey;
}

/** The value type of a form field: numbers (NUMBER_FIELDS; codes kept as digits such as phone or NPWP are text), dates, or text. */
export function ruleValueType(fieldKey: string): RuleValueType {
  fieldKey = inputKeyOf(fieldKey);
  const nf = numberField(fieldKey);
  if (nf && nf.kind !== 'DIGITS') return 'NUMBER';
  return DATE_FIELD_KEYS.has(fieldKey) ? 'DATE' : 'TEXT';
}

/**
 * How a form field is filled in on screen. Text, number and date inputs, dropdowns and single-choice buttons hold one value, so they can
 * take business rules; the other kinds cannot, and FIELD_KINDS[kind].noRule says why (shown in Master Data > Form Field Rules).
 */
export type FieldKind = 'TEXT' | 'NUMBER' | 'DATE' | 'CHOICE' | 'TICK' | 'LIST' | 'NOTES' | 'FILE' | 'AUTO';
export const FIELD_KINDS: Record<FieldKind, {label: string; noRule?: string}> = {
  TEXT: {label: 'Text input'},
  NUMBER: {label: 'Number input'},
  DATE: {label: 'Date'},
  CHOICE: {label: 'Dropdown or choice'},
  TICK: {label: 'Tick boxes', noRule: 'Ticks are on or off: there is no value to compare.'},
  LIST: {label: 'List of rows', noRule: 'A list holds many rows: one value cannot be compared.'},
  NOTES: {
    label: 'Rich text notes',
    noRule: 'Formatted notes are free writing: they are not checked by rules.',
  },
  FILE: {label: 'File upload', noRule: 'A file has no typed value to compare.'},
  AUTO: {label: 'Filled in by the system', noRule: 'Users do not type this value: the system fills it in.'},
};

const CHOICE_KEYS = [
  'customerCategory',
  'companyType',
  'branchCode',
  'locationStatus',
  'province',
  'city',
  'cityRegency',
  'district',
  'village',
  'postalCode',
  'country',
  'position',
  'industrySegment',
  'businessRole',
  'projectRole',
  'contractStatus',
  'bankOrFinInstitution',
  'currency',
  'facilityStatus',
  'financingMethod',
  'currencyChoice',
  'applicationSource',
  'flInvestment',
  'slbPurpose',
  'ifPurpose',
  'flPayment',
  'slbPayment',
  'ifPayment',
  'type',
  'representativeType',
  'stakeholderType',
  'idType',
  'title',
  'maritalStatus',
  'designation',
  'occupation',
  'gender',
  'citizenship',
  'leadSource',
  'customerArea',
  'projectStatus',
  'recommendation',
];
const OTHER_KINDS: Record<string, FieldKind> = {
  financialAudited: 'TICK',
  remarkCategoryIds: 'TICK',
  positions: 'TICK',
  signatory: 'TICK',
  investmentPlan: 'TICK',
  goodProject: 'TICK',
  goodCustomer: 'TICK',
  financingPurposeDetail: 'LIST',
  currentProjects: 'LIST',
  historyProjects: 'LIST',
  investmentProjectPlans: 'LIST',
  uboInfo: 'LIST',
  milestones: 'LIST',
  unitComposition: 'LIST',
  suggestions: 'LIST',
  signatories: 'LIST',
  competitionTable: 'LIST',
  applicantPefindoCheck: 'LIST',
  companyBackground: 'NOTES',
  uboInformation: 'NOTES',
  briefNote: 'NOTES',
  bowheerInfo: 'NOTES',
  signedFapDocument: 'FILE',
  signedPreAnalysisDocument: 'FILE',
  qaIlinkComment: 'FILE',
  preAnalysisNo: 'AUTO',
  fapNumber: 'AUTO',
  ageYears: 'AUTO',
  ageMonths: 'AUTO',
  experienceYears: 'AUTO',
  experienceMonths: 'AUTO',
  flCurrency: 'AUTO',
  slbCurrency: 'AUTO',
  ifCurrency: 'AUTO',
};
/** The same key in another section is filled in differently (section code + '.' + field key). */
const SECTION_KINDS: Record<string, FieldKind> = {
  'PROJECT-INFORMATION.projectOwner': 'NOTES',
};
/** The documents required by the financing proposal: one tick each (their field key is the document code, e.g. COMPANY-PROFILE). */
const isDocumentTick = (sectionCode: string, fieldKey: string) =>
  sectionCode === 'FINANCING-PROPOSAL' && /^[A-Z][A-Z-]+$/.test(fieldKey);

export function fieldKind(sectionCode: string, fieldKey: string): FieldKind {
  const kind = SECTION_KINDS[`${sectionCode}.${fieldKey}`] ?? OTHER_KINDS[fieldKey];
  if (kind) return kind;
  if (isDocumentTick(sectionCode, fieldKey)) return 'TICK';
  if (CHOICE_KEYS.includes(fieldKey)) return 'CHOICE';
  const type = ruleValueType(fieldKey);
  return type === 'NUMBER' ? 'NUMBER' : type === 'DATE' ? 'DATE' : 'TEXT';
}
/** Why a field cannot take business rules, or '' when it can. */
export const noRuleReason = (sectionCode: string, fieldKey: string) =>
  FIELD_KINDS[fieldKind(sectionCode, fieldKey)].noRule ?? '';

/** A rule value may be negative and have decimals (e.g. Net Income > -100,5). */
const RULE_NUMBER: NumberField = {kind: 'DECIMAL', signed: true};

const isoDate = (raw: unknown): string | null => {
  const m = String(raw ?? '')
    .trim()
    .match(/^(\d{4})-(\d{2})-(\d{2})/);
  if (!m) return null;
  const d = new Date(Date.UTC(+m[1], +m[2] - 1, +m[3]));
  return d.getUTCFullYear() === +m[1] && d.getUTCMonth() === +m[2] - 1 && d.getUTCDate() === +m[3]
    ? `${m[1]}-${m[2]}-${m[3]}`
    : null;
};

const QUOTES: [string, string][] = [
  ['"', '"'],
  ["'", "'"],
  ['“', '”'],
  ['‘', '’'],
];

/**
 * The value a rule is stored with, '' when it cannot be read as its type:
 * NUMBER: 1.500.000, 1,500,000 and 1500000 all become 1500000 (Indonesian or English separators, like a pasted number field).
 * DATE: YYYY-MM-DD, a real date.
 * TEXT: outer spaces trimmed and one pair of surrounding quotes removed ("PT" becomes PT; quotes inside stay).
 */
export function normalizeRuleValue(type: RuleValueType, raw: unknown): string {
  const text = String(raw ?? '').trim();
  if (type === 'NUMBER') {
    if (/[a-z]/i.test(text)) return '';
    const cleaned = cleanPastedNumber(RULE_NUMBER, text);
    return cleaned && cleaned !== '-' && Number.isFinite(Number(cleaned)) ? String(Number(cleaned)) : '';
  }
  if (type === 'DATE') return isoDate(text) ?? '';
  for (const [open, close] of QUOTES) {
    if (text.length >= 2 && text.startsWith(open) && text.endsWith(close)) return text.slice(1, -1).trim();
  }
  return text;
}

/** Why a rule cannot be saved ('' when it can). */
export function businessRuleError(type: unknown, operatorCode: unknown, raw: unknown): string {
  if (!isRuleValueType(type)) return 'Choose a value type';
  const op = ruleOperator(String(operatorCode ?? ''));
  if (!op) return 'Choose an operator';
  if (!op.types.includes(type)) return `${op.label} cannot be used on ${type.toLowerCase()} values`;
  if (String(raw ?? '').trim() === '') return 'Enter a value';
  const value = normalizeRuleValue(type, raw);
  if (!value)
    return type === 'NUMBER' ? 'Enter a number' : type === 'DATE' ? 'Enter a valid date' : 'Enter a value';
  if (value.length > 255) return 'The value is too long (max 255 characters)';
  return '';
}

/** The code of a rule, made from the rule itself: NUMBER_GTE_100000000, DATE_LTE_2026-12-31, TEXT_LIKE_PT. */
export const businessRuleCode = (type: RuleValueType, operatorCode: string, value: string) =>
  `${type}_${operatorCode}_${value}`;

/**
 * A value read for its type: a number, a YYYY-MM-DD date, or text without HTML tags, trimmed and in lower case (text compares ignore case).
 * null when there is nothing to compare (empty, a list, or not readable as the type).
 */
export function readRuleValue(type: RuleValueType, raw: unknown): Compared | null {
  if (raw === undefined || raw === null || typeof raw === 'boolean' || typeof raw === 'object') return null;
  if (type === 'NUMBER') {
    const text = String(raw).trim().replace(/,/g, '');
    if (!text) return null;
    const n = Number(text);
    return Number.isFinite(n) ? n : null;
  }
  if (type === 'DATE') return isoDate(raw);
  const text = String(raw)
    .replace(/<[^>]*>/g, ' ')
    .replace(/&nbsp;/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .toLowerCase();
  return text || null;
}

/** True when the value passes the rule. An empty value always passes (whether it is required is the mandatory rules' job). */
export function passesRule(
  rule: Pick<BusinessRule, 'valueType' | 'operatorCode' | 'value'>,
  value: unknown,
): boolean {
  const op = ruleOperator(rule.operatorCode);
  if (!op) return true;
  const a = readRuleValue(rule.valueType, value);
  const b = readRuleValue(rule.valueType, rule.value);
  if (a === null || b === null) return true;
  return op.check(a, b);
}

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

/** The rule value as people read it: 100,000,000 / 12 Apr 2016 / "PT". */
export function shownRuleValue(type: RuleValueType, value: string): string {
  if (type === 'NUMBER') {
    const n = readRuleValue('NUMBER', value);
    return n === null ? value : Number(n).toLocaleString('en-US', {maximumFractionDigits: 2});
  }
  if (type === 'DATE') {
    const d = isoDate(value);
    if (!d) return value;
    const [y, m, day] = d.split('-').map(Number);
    return `${day} ${MONTHS[m - 1]} ${y}`;
  }
  return `"${value}"`;
}

/** The rule in one line, for lists and dropdowns: ">= 100,000,000", "Contains "PT"". */
export function describeRule(rule: Pick<BusinessRule, 'valueType' | 'operatorCode' | 'value'>): string {
  const op = ruleOperator(rule.operatorCode);
  const v = shownRuleValue(rule.valueType, rule.value);
  if (!op) return `${rule.operatorCode} ${v}`;
  return op.code === 'LIKE' ? `Contains ${v}` : `${op.symbol} ${v}`;
}

/** The message under a field that breaks the rule, e.g. "Must be at least 100,000,000" or "Must be on or before 10 Dec 2026". */
export function ruleMessage(rule: Pick<BusinessRule, 'valueType' | 'operatorCode' | 'value'>): string {
  const v = shownRuleValue(rule.valueType, rule.value);
  const date = rule.valueType === 'DATE';
  switch (rule.operatorCode) {
    case 'GTE':
      return date ? `Must be on or after ${v}` : `Must be at least ${v}`;
    case 'GT':
      return date ? `Must be after ${v}` : `Must be more than ${v}`;
    case 'LTE':
      return date ? `Must be on or before ${v}` : `Must be at most ${v}`;
    case 'LT':
      return date ? `Must be before ${v}` : `Must be less than ${v}`;
    case 'EQ':
      return `Must be ${v}`;
    case 'NEQ':
      return `Cannot be ${v}`;
    case 'LIKE':
      return `Must contain ${v}`;
    default:
      return 'Does not meet the business rule';
  }
}

/**
 * The message of the first rule the value breaks, '' when it passes all of them. `rules` are the rules of this one field; a rule whose
 * value type does not match the field is skipped (the link screen never allows it).
 */
export function fieldRuleError(
  fieldKey: string,
  rules: Pick<BusinessRule, 'valueType' | 'operatorCode' | 'value'>[],
  value: unknown,
): string {
  if (!rules.length) return '';
  const type = ruleValueType(fieldKey);
  for (const r of rules) {
    if (r.valueType !== type) continue;
    if (!passesRule(r, value)) return ruleMessage(r);
  }
  return '';
}
