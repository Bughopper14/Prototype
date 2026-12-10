/**
 * Business rules of form fields (Master Data > Business Rules). A business rule is one row of crm_master_business_rules: a value type, an
 * operator and a value (e.g. NUMBER >= 100000000). A form field gets rules through crm_master_form_field_business_rules.
 *
 * The value types and the operators are listed here, with what each operator checks; CHECK constraints keep the table equal to this list.
 * A rule checks INPUT only: what the user types or changes. A value saved earlier stays valid when a rule changes later (there is no
 * frozen copy), and the stage submit does not check rules.
 *
 * FILE rules ("Is one of PDF, PNG, JPG/JPEG") say which file types an upload takes. A file field uses its own FILE rules; every other
 * upload uses the one active rule switched on as "Default for all uploads" (is_upload_default), else DEFAULT_DOCUMENT_FILE_TYPES.
 */
import {
  DEFAULT_DOCUMENT_FILE_TYPES,
  documentFileTypeLabel,
  formatDocumentFileTypes,
  parseDocumentFileTypes,
} from './document-file-types';
import {cleanPastedNumber, numberField, type NumberField} from './field-types';
import {fieldKeyOfCode, splitFieldCode} from './form-field-code';
import {FORM_SECTION} from './form-rules';

export type RuleValueType = 'NUMBER' | 'DATE' | 'TEXT' | 'FILE';

export const RULE_VALUE_TYPES: {code: RuleValueType; label: string}[] = [
  {code: 'NUMBER', label: 'Number'},
  {code: 'DATE', label: 'Date'},
  {code: 'TEXT', label: 'Text'},
  {code: 'FILE', label: 'File type'},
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
  {
    code: 'IN',
    symbol: 'IN',
    label: 'Is one of',
    types: ['FILE'],
    // the file's type key (PDF) is one of the rule's list (PDF,PNG,JPEG)
    check: (a, b) => String(b).split(',').includes(String(a)),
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
  /** FILE rules only: the rule every upload without its own field rule uses (one active at a time). */
  isUploadDefault: boolean;
};

/** A rule attached to a form field, as the application screens load it. */
export type AttachedRule = Pick<BusinessRule, 'code' | 'valueType' | 'operatorCode' | 'value'> & {
  /** The form field the rule is on (crm_master_form_fields.code), with its form and section. */
  formFieldCode: string;
  formCode: string;
  sectionCode: string;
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

/** The value type of a form field (by its code): numbers (NUMBER_FIELDS; codes kept as digits such as phone or NPWP are text), dates, or text. */
export function ruleValueType(code: string): RuleValueType {
  const key = fieldKeyOfCode(code);
  if (OTHER_KINDS[key] === 'FILE') return 'FILE';
  const nf = numberField(key);
  if (nf && nf.kind !== 'DIGITS') return 'NUMBER';
  return DATE_FIELD_KEYS.has(key) ? 'DATE' : 'TEXT';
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
  FILE: {label: 'File upload'},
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
  'workingCapitalInvestment',
  'paymentMethod',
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
};
/** Fields filled in differently from other fields with the same key, by field code. */
const CODE_KINDS: Record<string, FieldKind> = {
  'PRE-ANALYSIS-FORM.PROJECT-INFORMATION.PROJECT-OWNER': 'NOTES',
  // the currency of the terms follows the currency chosen for the facility
  'FAP-FORM.TERMS-AND-CONDITIONS.CURRENCY': 'AUTO',
};
export function fieldKind(code: string): FieldKind {
  const key = fieldKeyOfCode(code);
  const kind = CODE_KINDS[code] ?? OTHER_KINDS[key];
  if (kind) return kind;
  // the documents required by the financing proposal: one tick each
  if (splitFieldCode(code).sectionCode === FORM_SECTION.FAP_DOCUMENTS) return 'TICK';
  if (CHOICE_KEYS.includes(key)) return 'CHOICE';
  const type = ruleValueType(code);
  return type === 'NUMBER' ? 'NUMBER' : type === 'DATE' ? 'DATE' : 'TEXT';
}
/** Why a field cannot take business rules, or '' when it can. */
export const noRuleReason = (code: string) => FIELD_KINDS[fieldKind(code)].noRule ?? '';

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
  if (type === 'FILE') return parseDocumentFileTypes(text).join(',');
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
    return type === 'NUMBER'
      ? 'Enter a number'
      : type === 'DATE'
        ? 'Enter a valid date'
        : type === 'FILE'
          ? 'Choose at least one file type'
          : 'Enter a value';
  if (value.length > 255) return 'The value is too long (max 255 characters)';
  return '';
}

/** The code of a rule, made from the rule itself: NUMBER_GTE_100000000, DATE_LTE_2026-12-31, TEXT_LIKE_PT, FILE_IN_PDF-PNG-JPEG. */
export const businessRuleCode = (type: RuleValueType, operatorCode: string, value: string) =>
  `${type}_${operatorCode}_${type === 'FILE' ? value.split(',').join('-') : value}`;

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
  if (type === 'FILE') return String(raw).trim().toUpperCase() || null;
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
  // FILE rules are checked when a file is uploaded (uploadFileTypes), not on the saved form value
  if (!op || rule.valueType === 'FILE') return true;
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
  if (type === 'FILE') return value.split(',').filter(Boolean).map(documentFileTypeLabel).join(', ');
  return `"${value}"`;
}

/** The rule in one line, for lists and dropdowns: ">= 100,000,000", "Contains "PT"". */
export function describeRule(rule: Pick<BusinessRule, 'valueType' | 'operatorCode' | 'value'>): string {
  const op = ruleOperator(rule.operatorCode);
  const v = shownRuleValue(rule.valueType, rule.value);
  if (!op) return `${rule.operatorCode} ${v}`;
  if (op.code === 'IN') return `Is one of ${v}`;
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
    case 'IN':
      return `Accepted files: ${formatDocumentFileTypes(rule.value)}`;
    default:
      return 'Does not meet the business rule';
  }
}

/**
 * The message of the first rule the value breaks, '' when it passes all of them. `rules` are the rules of this one field; a rule whose
 * value type does not match the field is skipped (the link screen never allows it).
 */
export function fieldRuleError(
  code: string,
  rules: Pick<BusinessRule, 'valueType' | 'operatorCode' | 'value'>[],
  value: unknown,
): string {
  if (!rules.length) return '';
  const type = ruleValueType(code);
  for (const r of rules) {
    if (r.valueType !== type) continue;
    if (!passesRule(r, value)) return ruleMessage(r);
  }
  return '';
}

/**
 * The file types an upload takes. `fieldRules` are the active FILE rules of the upload's form field (none for an upload that is not a
 * form field); with several, a file must pass all of them. Without field rules: the default list (the active "Default for all uploads"
 * rule, sent by the server), else DEFAULT_DOCUMENT_FILE_TYPES.
 */
export function uploadFileTypes(
  fieldRules: Pick<BusinessRule, 'valueType' | 'operatorCode' | 'value'>[],
  defaultTypes?: readonly string[] | null,
): string[] {
  const lists = fieldRules
    .filter(r => r.valueType === 'FILE' && r.operatorCode === 'IN')
    .map(r => parseDocumentFileTypes(r.value));
  if (lists.length) {
    const both = lists.reduce((a, b) => a.filter(t => b.includes(t)));
    if (both.length) return both;
  }
  const fallback = parseDocumentFileTypes(defaultTypes ?? []);
  return fallback.length ? fallback : [...DEFAULT_DOCUMENT_FILE_TYPES];
}

/** The form fields that are a file upload: each can have its own FILE rules (Form Field Rules); other uploads use the default. */
export const UPLOAD_FIELD = {
  SIGNED_FAP: 'FAP-FORM.DOCUMENT-COMPARISON.SIGNED-FAP-DOCUMENT',
  SIGNED_PRE_ANALYSIS: 'PRE-ANALYSIS-FORM.PA-DOCUMENT-COMPARISON.SIGNED-PRE-ANALYSIS-DOCUMENT',
  QA_DOCUMENT: 'PRE-ANALYSIS-FORM.UNIT-DELIVERY-STATUS-QA-CHECK.QA-ILINK-COMMENT',
} as const;
