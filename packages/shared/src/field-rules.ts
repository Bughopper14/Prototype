/**
 * Business rules of form fields (Master Data > Business Rules). A business rule is one row of crm_master_business_rules: a value type, an
 * operator and a value (e.g. NUMBER >= 100000000). A form field gets rules through crm_master_form_field_business_rules.
 *
 * The value types and the operators are listed here, with what each operator checks; CHECK constraints keep the table equal to this list.
 * A rule checks INPUT only: what the user types or changes. A value saved earlier stays valid when a rule changes later (there is no
 * frozen copy), and the stage submit does not check rules.
 *
 * FILE rules ("Is one of PDF, PNG, JPG/JPEG") say which file types an upload takes. Each document type (and OTHER for custom typed
 * documents) uses its own FILE rules from crm_master_document_type_business_rules; without one, uploads of that document type are refused.
 */
import {
  documentFileTypeLabel,
  formatDocumentFileTypes,
  parseDocumentFileTypes,
} from './document-file-types';
import {cleanPastedNumber, DIGIT_CODE_KEYS, numberField, type NumberField} from './field-types';
import {fieldKeyOfCode, splitFieldCode} from './form-field-code';
import {FORM_SECTION} from './form-rules';
import {paListColumn} from './pa-list-columns';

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
  // one of several texts (OR inside one rule), case ignored: the rule value is the list (readListValue)
  {code: 'CONTAINS_ANY', symbol: 'CONTAINS ONE OF', label: 'Contains one of', types: ['TEXT'], check: (a, b) => readListValue(b).some(x => low(a).includes(low(x)))},
  {code: 'STARTS_ANY', symbol: 'STARTS WITH ONE OF', label: 'Starts with one of', types: ['TEXT'], check: (a, b) => readListValue(b).some(x => low(a).startsWith(low(x)))},
  {code: 'ENDS_ANY', symbol: 'ENDS WITH ONE OF', label: 'Ends with one of', types: ['TEXT'], check: (a, b) => readListValue(b).some(x => low(a).endsWith(low(x)))},
  // length of a text or of a number typed as digits (RT, RW, NIB): : the rule value is a whole number of characters
  {code: 'LEN_EQ', symbol: 'LENGTH =', label: 'Length equal', types: ['TEXT', 'NUMBER'], check: (a, b) => String(a).length === Number(b)},
  {code: 'LEN_GTE', symbol: 'LENGTH >=', label: 'Length at least', types: ['TEXT', 'NUMBER'], check: (a, b) => String(a).length >= Number(b)},
  {code: 'LEN_LTE', symbol: 'LENGTH <=', label: 'Length at most', types: ['TEXT', 'NUMBER'], check: (a, b) => String(a).length <= Number(b)},
  // special characters: the characters that are not a letter, a digit or a space. The rule value is the list of characters (one after the other).
  {
    code: 'CHAR_ALLOW',
    symbol: 'SPECIAL ONLY',
    label: 'Special characters allowed',
    types: ['TEXT'],
    check: (a, b) => [...String(a)].every(c => !isSpecialChar(c) || String(b).includes(c)),
  },
  {
    code: 'CHAR_DENY',
    symbol: 'SPECIAL NOT',
    label: 'Special characters refused',
    types: ['TEXT'],
    check: (a, b) => ![...String(a)].some(c => isSpecialChar(c) && String(b).includes(c)),
  },
  {
    code: 'CHAR_NONE',
    symbol: 'NO SPECIAL',
    label: 'No special characters',
    types: ['TEXT'],
    check: a => ![...String(a)].some(isSpecialChar),
  },
  // letters and digits: a text that must hold a letter (a company name), a text without digits (a person's name)
  {code: 'HAS_LETTER', symbol: 'HAS LETTER', label: 'Contains a letter', types: ['TEXT'], check: a => /\p{L}/u.test(String(a))},
  {code: 'NO_DIGIT', symbol: 'NO DIGITS', label: 'No digits', types: ['TEXT'], check: a => !/\p{N}/u.test(String(a))},
  {code: 'DIGITS_ONLY', symbol: 'DIGITS ONLY', label: 'Digits only', types: ['TEXT'], check: a => /^\d+$/.test(String(a))},
  {code: 'NO_LETTER', symbol: 'NO LETTERS', label: 'No letters', types: ['TEXT'], check: a => !/\p{L}/u.test(String(a))},
  {code: 'NO_SPACE', symbol: 'NO SPACES', label: 'No spaces', types: ['TEXT'], check: a => !/\s/.test(String(a))},
  {code: 'TITLE_CASE', symbol: 'TITLE CASE', label: 'Title Case', types: ['TEXT'], check: a => isTitleCase(String(a))},
  // the format of a whole text: an email address, a website (a URL or a domain). The rule value says which parts are checked (FORMAT_PARTS).
  {code: 'VALID_EMAIL', symbol: 'EMAIL', label: 'Valid email', types: ['TEXT'], check: (a, b) => !formatBreak('VALID_EMAIL', b, String(a))},
  {code: 'VALID_WEBSITE', symbol: 'WEBSITE', label: 'Valid website', types: ['TEXT'], check: (a, b) => !formatBreak('VALID_WEBSITE', b, String(a))},
  // the total of a field over all its rows (the share percentages of one deed): checked on the total, never on one value
  {code: 'SUM_LTE', symbol: 'TOTAL <=', label: 'Total of all rows at most', types: ['NUMBER'], check: (a, b) => Number(a) <= Number(b) + 0.005},
  {code: 'SUM_EQ', symbol: 'TOTAL =', label: 'Total of all rows equals', types: ['NUMBER'], check: (a, b) => Math.abs(Number(a) - Number(b)) < 0.005},
  // rules on a list of rows (the fiscal years): the number of rows, and one value that may not repeat
  {code: 'ROWS_LTE', symbol: 'ROWS <=', label: 'At most this many rows', types: ['NUMBER'], check: (a, b) => Number(a) <= Number(b)},
  // at least this many rows: like SUM_EQ it says when the list is complete (stage submit and final approval), it never blocks a save
  {code: 'ROWS_GTE', symbol: 'ROWS >=', label: 'At least this many rows', types: ['NUMBER'], check: (a, b) => Number(a) >= Number(b)},
  {code: 'UNIQUE', symbol: 'UNIQUE', label: 'Different in every row', types: ['NUMBER', 'DATE', 'TEXT'], check: () => true},
  // the value equals the sum of other fields of the same row (the balance sheet totals): the fields are on the rule (sumFieldCodes)
  {code: 'IS_SUM', symbol: '= SUM', label: 'Equals the sum of', types: ['NUMBER'], check: () => true},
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
export const isLengthOperator = (code: unknown) => String(code ?? '').startsWith('LEN_');
/** Rules on the total of all rows. SUM_LTE refuses a save that goes over; SUM_EQ says when the rows are complete (progress and approval), it never blocks typing. */
export const isTotalOperator = (code: unknown) => String(code ?? '').startsWith('SUM_');
/** Rules on the rows of a list: ROWS_LTE and ROWS_GTE (how many rows) and UNIQUE (no value twice). Never judge one value. */
export const isRowsOperator = (code: unknown) => String(code ?? '').startsWith('ROWS_') || code === 'UNIQUE';
/** Rules that are checked on the whole list of rows, not on one value. */
export const isListOperator = (code: unknown) => isTotalOperator(code) || isRowsOperator(code);
/** A field label without its group prefix: "Balance Sheet (Neraca) | Equity" becomes "Equity". */
const shortLabel = (label: string) => (label.includes(' | ') ? label.slice(label.lastIndexOf(' | ') + 3) : label);

export const isSumOfOperator = (code: unknown) => code === 'IS_SUM';
/** Operators that have no value of their own (the rule value is stored as 'none'). */
export const hasNoValue = (code: unknown) => code === 'CHAR_NONE' || code === 'UNIQUE' || code === 'IS_SUM' || isLetterOperator(code);
/**
 * Rules on letters, digits and spaces, without a value: HAS_LETTER (a letter somewhere), NO_DIGIT (no digit anywhere), DIGITS_ONLY (nothing but
 * digits), NO_LETTER (no letter anywhere), NO_SPACE (no space anywhere) and TITLE_CASE (starts with a capital and is not all capitals).
 */
export const LETTER_OPERATORS: ReadonlySet<string> = new Set(['HAS_LETTER', 'NO_DIGIT', 'DIGITS_ONLY', 'NO_LETTER', 'NO_SPACE', 'TITLE_CASE']);
export const isLetterOperator = (code: unknown) => LETTER_OPERATORS.has(String(code ?? ''));
/**
 * Rules on the format of the whole text: VALID_EMAIL (name@company.com) and VALID_WEBSITE (https://company.com, www.company.com, company.co.id).
 * The rule is made of parts (FORMAT_PARTS) that can be ticked off or on; its value is {"parts":[...],"list":[...]}. A value must pass every
 * ticked part; the list part passes when one of its values matches. 'none' or an unreadable value means the default parts (all but the list).
 */
export const FORMAT_OPERATORS: ReadonlySet<string> = new Set(['VALID_EMAIL', 'VALID_WEBSITE']);
export const isFormatOperator = (code: unknown) => FORMAT_OPERATORS.has(String(code ?? ''));
/** Rules with a list of texts, one of which must match (OR inside one rule): Contains one of, Starts with one of, Ends with one of. */
export const ANY_OF_OPERATORS: ReadonlySet<string> = new Set(['CONTAINS_ANY', 'STARTS_ANY', 'ENDS_ANY']);
export const isAnyOfOperator = (code: unknown) => ANY_OF_OPERATORS.has(String(code ?? ''));
const low = (v: unknown) => String(v ?? '').toLowerCase();

/** One part of a format rule: `label` in the rule drawer, `short` in the rule's one-line description, `message` after "Must be a valid ...: ". */
export type FormatPart = {code: string; label: string; short: string; message: string; list?: boolean};
const NO_SPACE: FormatPart = {code: 'NO_SPACE', label: 'No spaces', short: 'no spaces', message: 'spaces are not allowed'};
const DOMAIN_CHARS: FormatPart = {code: 'DOMAIN_CHARS', label: 'Domain uses only letters, digits, dots and hyphens', short: 'domain characters', message: 'the domain can only have letters, digits, dots and hyphens'};
const HAS_DOT: FormatPart = {code: 'HAS_DOT', label: 'Domain has at least one dot', short: 'a dot in the domain', message: 'the domain needs a dot (e.g. company.com)'};
const ENDING_LETTERS: FormatPart = {code: 'ENDING_LETTERS', label: 'Ending has at least 2 letters (.id, .com)', short: 'an ending of 2 or more letters', message: 'the ending needs at least 2 letters (e.g. .id or .com)'};
export const FORMAT_PARTS: Record<string, FormatPart[]> = {
  VALID_WEBSITE: [
    NO_SPACE,
    {code: 'SCHEME', label: 'Starts with http:// or https://, or with nothing', short: 'http:// or https:// only', message: 'only http:// or https:// can be at the start'},
    DOMAIN_CHARS,
    HAS_DOT,
    ENDING_LETTERS,
    {code: 'ENDING_IN', label: 'Ending is one of', short: 'ends with', message: 'the ending must be one of', list: true},
  ],
  VALID_EMAIL: [
    NO_SPACE,
    {code: 'ONE_AT', label: 'One @ with text before and after it', short: 'one @', message: 'it needs one @ with text before and after it'},
    {code: 'NAME_CHARS', label: 'Name uses only letters, digits and . _ % + -', short: 'name characters', message: 'the name before the @ can only have letters, digits and . _ % + -'},
    DOMAIN_CHARS,
    HAS_DOT,
    ENDING_LETTERS,
    {code: 'DOMAIN_IN', label: 'Domain ends with one of', short: 'domain ends with', message: 'the domain must end with one of', list: true},
  ],
};
export const formatPartsOf = (code: unknown): FormatPart[] => FORMAT_PARTS[String(code ?? '')] ?? [];
const listPartOf = (code: unknown) => formatPartsOf(code).find(p => p.list);

/** The values of a list (a JSON array, or one plain text): trimmed, empty ones dropped, each once (case ignored). `keepEmpty` keeps them as typed, for the editor. */
export function readListValue(raw: unknown, keepEmpty = false): string[] {
  let list: unknown[] = [];
  if (Array.isArray(raw)) list = raw;
  else {
    const text = String(raw ?? '').trim();
    try {
      const parsed = JSON.parse(text);
      list = Array.isArray(parsed) ? parsed : text ? [text] : [];
    } catch {
      list = text && text !== 'none' ? [text] : [];
    }
  }
  const values = list.map(v => String(v ?? ''));
  if (keepEmpty) return values;
  const seen = new Set<string>();
  return values.map(v => v.trim()).filter(v => v && !seen.has(v.toLowerCase()) && seen.add(v.toLowerCase()));
}

export type FormatValue = {parts: string[]; list: string[]};
/** The ticked parts and the list of a format rule value; 'none' or unreadable: the default parts (all but the list part). */
export function readFormatValue(code: unknown, raw: unknown, keepEmpty = false): FormatValue {
  const all = formatPartsOf(code);
  try {
    const v = typeof raw === 'object' && raw ? raw : JSON.parse(String(raw ?? ''));
    if (v && Array.isArray((v as any).parts)) {
      const parts = (v as any).parts.map(String);
      return {parts: all.filter(p => parts.includes(p.code)).map(p => p.code), list: readListValue((v as any).list ?? [], keepEmpty)};
    }
  } catch {
    // not JSON: the default parts
  }
  return {parts: all.filter(p => !p.list).map(p => p.code), list: []};
}
/** The value a format rule is stored with. */
export const formatValueText = (code: unknown, v: FormatValue) =>
  JSON.stringify({parts: formatPartsOf(code).filter(p => v.parts.includes(p.code)).map(p => p.code), list: readListValue(v.list)});

/** The host of a website text: without http:// (or another scheme), path, user and port. */
function websiteHost(text: string): string {
  const host = text.replace(/^[a-z][a-z0-9+.-]*:\/\//i, '').split(/[/?#]/)[0];
  return host.slice(host.lastIndexOf('@') + 1).replace(/:\d*$/, '');
}
/** A domain is, or ends with, one of the list ("company.co.id", ".co.id" or "@company.co.id"). */
const domainEndsWith = (domain: string, list: string[]) =>
  list.some(item => {
    const end = low(item).replace(/^[.@]+/, '');
    return !!end && (low(domain) === end || low(domain).endsWith('.' + end));
  });

/** The first ticked part of a format rule the text breaks, or null when it passes. */
export function formatBreak(code: unknown, ruleValue: unknown, raw: string): FormatPart | null {
  const text = raw.trim();
  const {parts, list} = readFormatValue(code, ruleValue);
  const email = code === 'VALID_EMAIL';
  const at = text.lastIndexOf('@');
  const domain = email ? (at >= 0 ? text.slice(at + 1) : '') : websiteHost(text);
  const passes: Record<string, () => boolean> = {
    NO_SPACE: () => !/\s/.test(text),
    SCHEME: () => !/^[a-z][a-z0-9+.-]*:\/\//i.test(text) || /^https?:\/\//i.test(text),
    ONE_AT: () => /^[^@]+@[^@]+$/.test(text),
    NAME_CHARS: () => /^[a-z0-9._%+-]+$/i.test(at >= 0 ? text.slice(0, at) : ''),
    DOMAIN_CHARS: () => (email ? /^[a-z0-9.-]+$/i : /^[a-z0-9-]+(\.[a-z0-9-]+)*$/i).test(domain),
    HAS_DOT: () => domain.includes('.'),
    ENDING_LETTERS: () => /.\.[a-z]{2,}$/i.test(domain),
    ENDING_IN: () => domainEndsWith(domain, list),
    DOMAIN_IN: () => domainEndsWith(domain, list),
  };
  return formatPartsOf(code).find(p => parts.includes(p.code) && !passes[p.code]?.()) ?? null;
}
const quotedList = (list: string[]) => list.map(x => `"${x}"`).join(', ');
/** The message of a format rule the value breaks: "Must be a valid website: the domain needs a dot (e.g. company.com)". */
export function formatRuleMessage(rule: {operatorCode: string; value: string}, value: unknown): string {
  const what = rule.operatorCode === 'VALID_EMAIL' ? 'email' : 'website';
  const part = formatBreak(rule.operatorCode, rule.value, String(value ?? ''));
  if (!part) return '';
  return `Must be a valid ${what}: ${part.message}${part.list ? ` ${quotedList(readFormatValue(rule.operatorCode, rule.value).list)}` : ''}`;
}
/** Rules that judge each character on its own, so a character they refuse is kept out while typing: the special characters, NO_DIGIT, DIGITS_ONLY, NO_LETTER and NO_SPACE. */
export const blocksTyping = (code: unknown) => isSpecialOperator(code) || code === 'NO_DIGIT' || code === 'DIGITS_ONLY' || code === 'NO_LETTER' || code === 'NO_SPACE';
/** Words that may stay in capitals in a Title Case text (company forms). */
const CAPITAL_WORDS = ['PT', 'CV', 'UD'];
/** Title Case: the text does not start with a small letter, and it is not written all in capitals (PT, CV and UD alone may be). */
export function isTitleCase(raw: string): boolean {
  const text = raw.trim();
  if (/^\p{Ll}/u.test(text)) return false;
  return !(text.length > 1 && text === text.toUpperCase() && /\p{Lu}/u.test(text) && !CAPITAL_WORDS.includes(text));
}
export const isSpecialOperator = (code: unknown) => String(code ?? '').startsWith('CHAR_');
/**
 * The "at most" rules of a number field also act while typing (Master Data > Business Rules): a number above a maximum (At most, Less
 * than) is not typed in. Returns the message shown beside the input, or '' when the number fits. A length rule (Length at most, Length
 * equal) does not stop typing: a longer text is typed in, shows the rule message under the input and is refused on save. Rules with a
 * condition or a compared field are left to the message under the input.
 */
export function typingLimitBreak(code: string, rules: readonly Pick<AttachedRule, 'valueType' | 'operatorCode' | 'value' | 'compareFieldCode' | 'conditionFieldCode'>[], text: string): string {
  const isNumber = ruleValueType(code) === 'NUMBER';
  const n = isNumber ? readRuleValue('NUMBER', text) : null;
  for (const r of rules) {
    if (r.compareFieldCode || r.conditionFieldCode) continue;
    const limit = Number(r.value);
    if (!Number.isFinite(limit)) continue;
    if (isNumber && r.valueType === 'NUMBER' && typeof n === 'number') {
      if (r.operatorCode === 'LTE' && n > limit) return `Maximum ${limit}`;
      if (r.operatorCode === 'LT' && n >= limit) return `Must be less than ${limit}`;
    }
  }
  return '';
}

/** Special character operators that carry a list of characters (all but CHAR_NONE, which refuses every special character). */
export const hasCharList = (code: unknown) => isSpecialOperator(code) && code !== 'CHAR_NONE';
/** Operators that read the typed text as it is (no case change, no number conversion): the length and the special characters. */
export const isRawOperator = (code: unknown) => isLengthOperator(code) || isSpecialOperator(code) || isLetterOperator(code) || isFormatOperator(code) || isAnyOfOperator(code);
/** A special character is anything that is not a letter, a digit or a space. */
export function isSpecialChar(c: string): boolean {
  return !/[\p{L}\p{N}\s]/u.test(c);
}
/** The list of characters of a special characters rule: spaces dropped, each character once, in the order typed. */
export function normalizeSpecialChars(raw: unknown): string {
  return [...new Set([...String(raw ?? '').replace(/\s+/g, '')])].join('');
}
/** Operators that can compare a field with another field (not a fixed value): the ones that order or equal two numbers or two dates. */
export const FIELD_COMPARE_OPERATORS: ReadonlySet<string> = new Set(['GTE', 'GT', 'LTE', 'LT', 'EQ', 'NEQ']);
export const operatorsFor = (type: RuleValueType) => RULE_OPERATORS.filter(o => o.types.includes(type));
export const isRuleValueType = (v: unknown): v is RuleValueType => RULE_VALUE_TYPES.some(t => t.code === v);

/** Where a compared field is read: in the establishment deed of the application, or in its first amendment deed (the one with the earliest deed date). */
export type CompareScope = 'ESTABLISHMENT_DEED' | 'FIRST_AMENDMENT_DEED';
export const COMPARE_SCOPES: {code: CompareScope; label: string}[] = [
  {code: 'ESTABLISHMENT_DEED', label: 'in the establishment deed'},
  {code: 'FIRST_AMENDMENT_DEED', label: 'in the first amendment deed'},
];
export const isCompareScope = (v: unknown): v is CompareScope => COMPARE_SCOPES.some(s => s.code === v);
/** The key a rule reads its compared field by: the field code, or "<code>@ESTABLISHMENT_DEED" for a field of the establishment deed. */
export const compareKey = (rule: {compareFieldCode?: string | null; compareScope?: string | null}) =>
  rule.compareFieldCode ? (rule.compareScope ? `${rule.compareFieldCode}@${rule.compareScope}` : rule.compareFieldCode) : '';
/** The words added after the compared field's label, by the deed it is read in: " of the Establishment Deed". */
const SCOPE_WORDS: Record<CompareScope, string> = {ESTABLISHMENT_DEED: ' of the Establishment Deed', FIRST_AMENDMENT_DEED: ' of the First Amendment Deed'};
const scopeWords = (scope: unknown) => SCOPE_WORDS[scope as CompareScope] ?? '';
/** The deed a scope reads. An amendment deed without a date is not counted; undefined when there is no such deed, the rule then passes. */
export function deedOfScope(deeds: any[], scope: CompareScope): any {
  const ofType = (type: string) => deeds.filter(d => String(d?.type || '').toLowerCase() === type);
  if (scope === 'ESTABLISHMENT_DEED') return ofType('establishment')[0];
  const dated = ofType('amendment').flatMap(deed => {
    const date = isoDate(deed.deedDate);
    return date ? [{deed, date}] : [];
  });
  return dated.sort((a, b) => a.date.localeCompare(b.date))[0]?.deed;
}

/** A row of crm_master_business_rules. */
export type BusinessRule = {
  id: string;
  code: string;
  name: string | null;
  valueType: RuleValueType;
  operatorCode: string;
  /** '' when the rule compares with another field (compareFieldCode) instead of a fixed value. */
  value: string;
  isActive: boolean;
  /** The form field this rule compares the value with (crm_master_form_fields.code), or null for a fixed value. */
  compareFieldCode?: string | null;
  /** That field's label, for messages and lists. */
  compareLabel?: string | null;
  /** The compared field is read from another deed: the establishment deed or the first amendment deed. null: from the same row or form. */
  compareScope?: CompareScope | null;
  /** The rule applies only when this other field (of the same row) has conditionValue: for example ID Type is KTP - NPWP. null: always. */
  conditionFieldCode?: string | null;
  conditionValue?: string | null;
  conditionLabel?: string | null;
  /** IS_SUM: the fields (of the same row) the value must be the sum of, with their labels. */
  sumFieldCodes?: string[];
  sumLabels?: string[];
};

/** A rule attached to a form field, as the application screens load it. */
export type AttachedRule = Pick<BusinessRule, 'code' | 'name' | 'valueType' | 'operatorCode' | 'value' | 'compareFieldCode' | 'compareScope' | 'compareLabel' | 'conditionFieldCode' | 'conditionValue' | 'conditionLabel' | 'sumFieldCodes' | 'sumLabels'> & {
  /** With compareFieldCode: where that other field lives, so its value can be read. */
  compareFormCode?: string | null;
  compareSectionCode?: string | null;
  /** Where every other field the rule reads (the compared, condition and sum fields) lives, so its value can be read. */
  refs?: Record<string, {formCode: string; sectionCode: string; label: string}>;
  /** The form field the rule is on (crm_master_form_fields.code), with its form and section. */
  formFieldCode: string;
  formCode: string;
  sectionCode: string;
  /** The field label and section name, for messages. */
  label?: string;
  sectionName?: string;
};

/** A FILE business rule attached to a document type (crm_master_document_type_business_rules), as the application screens load it. */
export type AttachedDocumentRule = Pick<BusinessRule, 'code' | 'name' | 'valueType' | 'operatorCode' | 'value'> & {
  documentCode: string;
  documentName?: string;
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
]);

/** The value type of a form field (by its code): numbers (NUMBER_FIELDS; codes kept as digits such as phone or NPWP are text), dates, or text. */
export function ruleValueType(code: string): RuleValueType {
  // a column of a Pre-analysis list has its own type (UBO date of birth, unit qty)
  const col = paListColumn(code);
  if (col) return col.kind === 'NUMBER' ? 'NUMBER' : col.kind === 'DATE' ? 'DATE' : 'TEXT';
  const key = fieldKeyOfCode(code);
  if (OTHER_KINDS[key] === 'FILE') return 'FILE';
  const nf = numberField(key);
  if (nf && nf.kind !== 'DIGITS') return 'NUMBER';
  return DATE_FIELD_KEYS.has(key) ? 'DATE' : 'TEXT';
}

/** The rule value types a field takes: a code kept as digits (RT, RW, NIB, NPWP, phone) takes text and number rules, any other field its own type. */
export function ruleValueTypesOf(code: string): RuleValueType[] {
  const key = fieldKeyOfCode(code);
  const nf = numberField(key);
  return (nf && nf.kind === 'DIGITS') || DIGIT_CODE_KEYS.has(key) ? ['TEXT', 'NUMBER'] : [ruleValueType(code)];
}

/**
 * How a form field is filled in on screen. Text, number and date inputs hold one value, so they can
 * take business rules; the other kinds (a dropdown or choice too: only the listed options can be saved) cannot, and FIELD_KINDS[kind].noRule says why (shown in Master Data > Form Field Rules).
 */
export type FieldKind = 'TEXT' | 'NUMBER' | 'DATE' | 'CHOICE' | 'TICK' | 'LIST' | 'NOTES' | 'FILE' | 'AUTO';
export const FIELD_KINDS: Record<FieldKind, {label: string; noRule?: string}> = {
  TEXT: {label: 'Text'},
  NUMBER: {label: 'Number'},
  DATE: {label: 'Date'},
  CHOICE: {label: 'Dropdown or choice', noRule: 'The value is picked from a list: only the listed options can be saved.'},
  TICK: {label: 'Tick boxes', noRule: 'Ticks are on or off: there is no value to compare.'},
  LIST: {label: 'List of rows', noRule: 'A list holds many rows: one value cannot be compared.'},
  NOTES: {
    label: 'Rich text notes',
    noRule: 'Formatted notes are free writing: they are not checked by rules.',
  },
  FILE: {label: 'File', noRule: 'File type rules are set on Document Types and Document Rules.'},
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
  deedFile: 'FILE',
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
  const col = paListColumn(code);
  if (col) return col.kind;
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
const RULE_NUMBER: NumberField = {kind: 'DECIMAL'};

const isoDate = (raw: unknown): string | null => {
  if (raw instanceof Date) {
    if (Number.isNaN(raw.getTime())) return null;
    const y = raw.getFullYear();
    const m = String(raw.getMonth() + 1).padStart(2, '0');
    const d = String(raw.getDate()).padStart(2, '0');
    return `${y}-${m}-${d}`;
  }
  const m = String(raw ?? '')
    .trim()
    .match(/^(\d{4})-(\d{2})-(\d{2})/);
  if (!m) return null;
  const d = new Date(Date.UTC(+m[1], +m[2] - 1, +m[3]));
  return d.getUTCFullYear() === +m[1] && d.getUTCMonth() === +m[2] - 1 && d.getUTCDate() === +m[3]
    ? `${m[1]}-${m[2]}-${m[3]}`
    : null;
};

/** The DATE rule value that means the day the value is checked (stored as 'TODAY'): "<= TODAY" refuses a date in the future. */
export const TODAY = 'TODAY';
export const isTodayValue = (value: unknown) => String(value ?? '').trim().toUpperCase() === TODAY;
/** Today as YYYY-MM-DD, in the local time of the machine that checks (the browser, or the server). */
export function todayIso(now = new Date()): string {
  const p = (n: number) => String(n).padStart(2, '0');
  return `${now.getFullYear()}-${p(now.getMonth() + 1)}-${p(now.getDate())}`;
}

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
  if (type === 'DATE') return isTodayValue(text) ? TODAY : (isoDate(text) ?? '');
  if (type === 'FILE') return parseDocumentFileTypes(text).join(',');
  for (const [open, close] of QUOTES) {
    if (text.length >= 2 && text.startsWith(open) && text.endsWith(close)) return text.slice(1, -1).trim();
  }
  return text;
}

/** Why a rule cannot be saved ('' when it can). `compareFieldCode`: the rule compares with another field, so there is no fixed value. */
export function businessRuleError(type: unknown, operatorCode: unknown, raw: unknown, compareFieldCode?: unknown, sumFieldCount = 1, compareScope?: unknown): string {
  if (!isRuleValueType(type)) return 'Choose a type';
  const op = ruleOperator(String(operatorCode ?? ''));
  if (!op) return 'Choose an operator';
  if (!op.types.includes(type)) return `${op.label} cannot be used on ${type.toLowerCase()} values`;
  if (compareScope && !String(compareFieldCode ?? '').trim()) return 'Choose the field to compare with';
  if (compareScope && !isCompareScope(compareScope)) return 'Choose where the compared field is read';
  if (String(compareFieldCode ?? '').trim()) {
    if (type !== 'NUMBER' && type !== 'DATE') return 'Only a number or a date can be compared with another field';
    if (!FIELD_COMPARE_OPERATORS.has(op.code)) return `${op.label} cannot compare two fields`;
    return '';
  }
  if (op.code === 'IS_SUM') return sumFieldCount >= 1 ? '' : 'Choose the fields to add up';
  if (op.code === 'CHAR_NONE' || op.code === 'UNIQUE' || isLetterOperator(op.code)) return '';
  if (isFormatOperator(op.code)) {
    const v = readFormatValue(op.code, raw);
    if (!v.parts.length) return 'Tick at least one part';
    if (listPartOf(op.code) && v.parts.includes(listPartOf(op.code)!.code) && !v.list.length) return 'Add at least one value to the list';
    return formatValueText(op.code, v).length > 255 ? 'The values are too long (max 255 characters together)' : '';
  }
  if (isAnyOfOperator(op.code)) {
    const list = readListValue(raw);
    if (!list.length) return 'Add at least one value';
    return JSON.stringify(list).length > 255 ? 'The values are too long (max 255 characters together)' : '';
  }
  if (op.code === 'ROWS_LTE' || op.code === 'ROWS_GTE') return /^\d{1,3}$/.test(String(raw ?? '').trim()) && Number(String(raw).trim()) >= 1 ? '' : 'Enter a whole number of rows';
  if (String(raw ?? '').trim() === '') return 'Enter a value';
  if (isSpecialOperator(op.code)) {
    const list = normalizeSpecialChars(raw);
    if (!list) return 'Enter at least one character';
    if ([...list].some(c => !isSpecialChar(c))) return 'Only special characters can be listed: letters and digits are not special characters';
    return '';
  }
  if (isLengthOperator(op.code)) {
    const n = String(raw).trim();
    return /^\d{1,4}$/.test(n) ? '' : 'Enter a whole number of characters';
  }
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

/**
 * A value read for its type: a number, a YYYY-MM-DD date, or text without HTML tags, trimmed and in lower case (text compares ignore case).
 * null when there is nothing to compare (empty, a list, or not readable as the type).
 */
export function readRuleValue(type: RuleValueType, raw: unknown): Compared | null {
  if (raw === undefined || raw === null || typeof raw === 'boolean' || (typeof raw === 'object' && !(raw instanceof Date))) return null;
  if (type === 'NUMBER') {
    if (typeof raw === 'number') return Number.isFinite(raw) ? raw : null;
    if (raw instanceof Date) return null;
    const trimmed = String(raw).trim();
    if (!trimmed) return null;
    const text = /^-?\d+(\.\d+)?$/.test(trimmed) ? trimmed : cleanPastedNumber(RULE_NUMBER, trimmed);
    if (!text || text === '-') return null;
    const n = Number(text);
    return Number.isFinite(n) ? n : null;
  }
  if (type === 'DATE') return isoDate(raw);
  if (raw instanceof Date) return null;
  if (type === 'FILE') return String(raw).trim().toUpperCase() || null;
  const text = String(raw)
    .replace(/<[^>]*>/g, ' ')
    .replace(/&nbsp;/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .toLowerCase();
  return text || null;
}

type RuleLike = Pick<BusinessRule, 'valueType' | 'operatorCode' | 'value'> &
  Partial<Pick<BusinessRule, 'conditionFieldCode' | 'conditionValue' | 'conditionLabel' | 'sumFieldCodes' | 'sumLabels'>> & {compareFieldCode?: string | null; compareScope?: string | null; compareLabel?: string | null};

/**
 * What a rule compares with when it compares two fields: the other field's value read for the rule's type. A number against a date is
 * compared with the YEAR of that date (bank "year started" against the NIB date). null when it cannot be read: the rule then passes.
 */
export function readAgainst(rule: RuleLike, other: unknown): Compared | null {
  if (!rule.compareFieldCode) return null;
  const otherType = ruleValueType(rule.compareFieldCode);
  if (rule.valueType === 'NUMBER' && otherType === 'DATE') {
    const d = isoDate(other);
    return d ? Number(d.slice(0, 4)) : null;
  }
  return otherType === rule.valueType ? readRuleValue(rule.valueType, other) : null;
}

/**
 * True when the value passes the rule. An empty value always passes (whether it is required is the mandatory rules' job).
 * `other` is the value of the rule's other field, when the rule compares two fields.
 */
export function passesRule(rule: RuleLike, value: unknown, other?: unknown): boolean {
  const op = ruleOperator(rule.operatorCode);
  // FILE rules are checked when a file is uploaded (uploadFileTypes), not on the saved form value
  if (!op || rule.valueType === 'FILE' || isListOperator(rule.operatorCode) || isSumOfOperator(rule.operatorCode)) return true;
  if (isRawOperator(rule.operatorCode)) {
    // No spaces also judges a space at the start or the end, which every other rule ignores
    const text = rule.operatorCode === 'NO_SPACE' ? String(value ?? '') : String(value ?? '').trim();
    return !text || op.check(text, String(rule.value));
  }
  const a = readRuleValue(rule.valueType, value);
  const b = rule.compareFieldCode ? readAgainst(rule, other) : rule.valueType === 'DATE' && isTodayValue(rule.value) ? todayIso() : readRuleValue(rule.valueType, rule.value);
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
    if (isTodayValue(value)) return 'today';
    const d = isoDate(value);
    if (!d) return value;
    const [y, m, day] = d.split('-').map(Number);
    return `${day} ${MONTHS[m - 1]} ${y}`;
  }
  if (type === 'FILE') return value.split(',').filter(Boolean).map(documentFileTypeLabel).join(', ');
  return `"${value}"`;
}

/** The rule in one line, for lists and dropdowns: ">= 100,000,000", "Contains "PT"", "LENGTH = 13", ">= NIB Established Date". */
export function describeRule(rule: RuleLike): string {
  const op = ruleOperator(rule.operatorCode);
  const when = rule.conditionFieldCode ? ` (when ${rule.conditionLabel || rule.conditionFieldCode} is ${conditionValueLabel(rule.conditionFieldCode, rule.conditionValue)})` : '';
  return describeCore(rule, op) + when;
}

function describeCore(rule: RuleLike, op: ReturnType<typeof ruleOperator>): string {
  if (rule.operatorCode === 'UNIQUE') return 'Different in every row';
  if (rule.operatorCode === 'ROWS_LTE') return `At most ${rule.value} ${Number(rule.value) === 1 ? 'row' : 'rows'}`;
  if (rule.operatorCode === 'ROWS_GTE') return `At least ${rule.value} ${Number(rule.value) === 1 ? 'row' : 'rows'}`;
  if (isSumOfOperator(rule.operatorCode)) return `= SUM of ${(rule.sumLabels?.length ? rule.sumLabels : rule.sumFieldCodes || []).join(' + ')}`;
  if (rule.compareFieldCode) return `${op?.symbol ?? rule.operatorCode} ${rule.compareLabel || rule.compareFieldCode}${scopeWords(rule.compareScope)}`;
  if (rule.operatorCode === 'CHAR_NONE') return 'No special characters';
  if (isLetterOperator(rule.operatorCode)) return op?.label ?? rule.operatorCode;
  if (isFormatOperator(rule.operatorCode)) {
    const v = readFormatValue(rule.operatorCode, rule.value);
    const parts = formatPartsOf(rule.operatorCode).filter(p => v.parts.includes(p.code)).map(p => (p.list ? `${p.short} ${v.list.map(x => `"${x}"`).join(' or ')}` : p.short));
    return `${op?.label ?? rule.operatorCode}: ${parts.join(', ')}`;
  }
  if (isAnyOfOperator(rule.operatorCode)) return `${op?.label ?? rule.operatorCode} ${quotedList(readListValue(rule.value))}`;
  if (isTotalOperator(rule.operatorCode)) return `${op?.label ?? rule.operatorCode} ${shownRuleValue('NUMBER', rule.value)}`;
  if (isSpecialOperator(rule.operatorCode)) return `${op?.label ?? rule.operatorCode}: ${rule.value}`;
  if (isLengthOperator(rule.operatorCode)) return `${op?.symbol ?? rule.operatorCode} ${rule.value}`;
  const v = shownRuleValue(rule.valueType, rule.value);
  if (!op) return `${rule.operatorCode} ${v}`;
  if (op.code === 'IN') return `Is one of ${v}`;
  return op.code === 'LIKE' ? `Contains ${v}` : `${op.symbol} ${v}`;
}

/** The rule on a chip: a format rule says how many parts it checks ("Valid website (5 parts)", the tooltip lists them), any other rule its one line. */
export function shortRule(rule: RuleLike): string {
  if (!isFormatOperator(rule.operatorCode)) return describeRule(rule);
  const n = readFormatValue(rule.operatorCode, rule.value).parts.length;
  const when = describeRule(rule).slice(describeCore(rule, ruleOperator(rule.operatorCode)).length);
  return `${ruleOperator(rule.operatorCode)!.label} (${n} ${n === 1 ? 'part' : 'parts'})${when}`;
}

/** The message under a field that breaks the rule, e.g. "Must be at least 100,000,000", "Must be exactly 13 characters". */
export function ruleMessage(rule: RuleLike, comparedValue?: unknown): string {
  if (rule.operatorCode === 'UNIQUE') return 'The same value cannot be used twice';
  if (rule.operatorCode === 'ROWS_LTE') {
    const n = Number(rule.value);
    return `At most ${n} ${n === 1 ? 'row' : 'rows'} allowed`;
  }
  if (rule.operatorCode === 'ROWS_GTE') {
    const n = Number(rule.value);
    return `At least ${n} ${n === 1 ? 'row is' : 'rows are'} required`;
  }
  if (isSumOfOperator(rule.operatorCode)) return `Must equal the sum of ${(rule.sumLabels?.length ? rule.sumLabels.map(shortLabel) : rule.sumFieldCodes || []).join(' and ')}`;
  if (isTotalOperator(rule.operatorCode)) return `${rule.operatorCode === 'SUM_EQ' ? 'The total of all rows must be' : 'The total of all rows must be at most'} ${shownRuleValue('NUMBER', rule.value)}`;
  if (rule.operatorCode === 'CHAR_NONE') return 'Special characters are not allowed (only letters, digits and spaces)';
  if (rule.operatorCode === 'HAS_LETTER') return 'Must contain at least one letter';
  if (rule.operatorCode === 'NO_DIGIT') return 'Digits are not allowed';
  if (rule.operatorCode === 'DIGITS_ONLY') return 'Use digits only';
  if (rule.operatorCode === 'NO_LETTER') return 'Letters are not allowed';
  if (rule.operatorCode === 'NO_SPACE') return 'Spaces are not allowed';
  if (rule.operatorCode === 'TITLE_CASE') return 'Must be in Title Case (e.g. "Budi Santoso")';
  if (rule.operatorCode === 'VALID_EMAIL') return 'Must be a valid email (e.g. name@company.com)';
  if (rule.operatorCode === 'VALID_WEBSITE') return 'Must be a valid website (e.g. https://company.com or www.company.com)';
  if (isAnyOfOperator(rule.operatorCode)) {
    const verb = rule.operatorCode === 'CONTAINS_ANY' ? 'contain' : rule.operatorCode === 'STARTS_ANY' ? 'start with' : 'end with';
    return `Must ${verb} one of ${quotedList(readListValue(rule.value))}`;
  }
  if (isSpecialOperator(rule.operatorCode)) {
    const list = [...String(rule.value)].join(' ');
    return rule.operatorCode === 'CHAR_ALLOW' ? `Only these special characters are allowed: ${list}` : `These characters are not allowed: ${list}`;
  }
  if (isLengthOperator(rule.operatorCode)) {
    const n = Number(rule.value);
    const chars = `${n} ${n === 1 ? 'character' : 'characters'}`;
    return rule.operatorCode === 'LEN_EQ' ? `Must be exactly ${chars}` : rule.operatorCode === 'LEN_GTE' ? `Must be at least ${chars}` : `Must be at most ${chars}`;
  }
  if (rule.compareFieldCode) {
    const rawLabel = rule.compareLabel || rule.compareFieldCode;
    const scoped = !!scopeWords(rule.compareScope);
    const label = `${scoped ? `the ${rawLabel}` : rawLabel}${scopeWords(rule.compareScope)}`;
    const date = rule.valueType === 'DATE';
    const year = rule.valueType === 'NUMBER' && ruleValueType(rule.compareFieldCode) === 'DATE';
    // a field read in another deed is not on the screen: the message says its date
    const comparedIso = scoped && date ? isoDate(comparedValue) : null;
    const dateSuffix = comparedIso ? ` (${shownRuleValue('DATE', comparedIso)})` : '';
    const what = `${year ? `the year of ${label}` : label}${dateSuffix}`;
    switch (rule.operatorCode) {
      case 'GTE':
        return date ? `Must be on or after ${what}` : year ? `Must be ${what} or later` : `Must be at least ${what}`;
      case 'GT':
        return date ? `Must be after ${what}` : year ? `Must be later than ${what}` : `Must be more than ${what}`;
      case 'LTE':
        return date ? `Must be on or before ${what}` : year ? `Must be ${what} or earlier` : `Must be at most ${what}`;
      case 'LT':
        return date ? `Must be before ${what}` : year ? `Must be earlier than ${what}` : `Must be less than ${what}`;
      case 'EQ':
        return `Must be the same as ${what}`;
      case 'NEQ':
        return `Cannot be the same as ${what}`;
      default:
        return 'Does not meet the business rule';
    }
  }
  const v = shownRuleValue(rule.valueType, rule.value);
  const date = rule.valueType === 'DATE';
  switch (rule.operatorCode) {
    case 'GTE':
      return date ? `Must be on or after ${v}` : `Must be at least ${v}`;
    case 'GT':
      return date ? `Must be after ${v}` : `Must be more than ${v}`;
    case 'LTE':
      return date
        ? isTodayValue(rule.value)
          ? "Must be today's date or the past"
          : `Must be on or before ${v}`
        : `Must be at most ${v}`;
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
 * value type does not match the field is skipped (the link screen never allows it). `valueOf` gives the current value of another form
 * field by its code, for the rules that compare two fields (without it those rules are skipped).
 */
export function fieldRuleError(code: string, rules: RuleLike[], value: unknown, valueOf?: (fieldCode: string) => unknown): string {
  if (!rules.length) return '';
  const allowed = ruleValueTypesOf(code);
  for (const r of rules) {
    // row counts and totals judge the whole list, never one value: the stage check reports them
    if (!allowed.includes(r.valueType) || isListOperator(r.operatorCode)) continue;
    if (r.conditionFieldCode) {
      // the rule applies only while the other field of the row has the value
      if (!valueOf) continue;
      if (String(valueOf(r.conditionFieldCode) ?? '').trim().toUpperCase() !== String(r.conditionValue ?? '').trim().toUpperCase()) continue;
    }
    if (isSumOfOperator(r.operatorCode)) {
      if (!valueOf || !r.sumFieldCodes?.length) continue;
      const own = readRuleValue('NUMBER', value);
      const parts = r.sumFieldCodes.map(c => readRuleValue('NUMBER', valueOf(c)));
      // nothing to check until this value and every part are filled in
      if (own === null || parts.some(n => n === null)) continue;
      const sum = parts.reduce<number>((a, n) => a + (typeof n === 'number' ? n : 0), 0);
      if (Math.abs(Number(own) - sum) >= 0.005) return ruleMessage(r);
      continue;
    }
    if (r.compareFieldCode && !valueOf) continue;
    const other = r.compareFieldCode ? valueOf!(compareKey(r)) : undefined;
    if (!passesRule(r, value, other)) return isFormatOperator(r.operatorCode) ? formatRuleMessage(r, value) || ruleMessage(r) : ruleMessage(r, other);
  }
  return '';
}

/**
 * The file types an upload takes. `docRules` are the active FILE rules of the upload's document type (or OTHER for custom typed documents);
 * with several, a file must pass all of them. Without rules: [] (no file types allowed until a FILE rule is attached).
 */
export function uploadFileTypes(
  docRules: Pick<BusinessRule, 'valueType' | 'operatorCode' | 'value'>[],
): string[] {
  const lists = docRules
    .filter(r => r.valueType === 'FILE' && r.operatorCode === 'IN')
    .map(r => parseDocumentFileTypes(r.value));
  if (!lists.length) return [];
  return lists.reduce((a, b) => a.filter(t => b.includes(t)));
}

/** Resolves a checklist/upload document code to its master document rule code (`CUSTOM_*` or unknown custom rows map to `OTHER`). */
export function normalizeUploadDocumentCode(code?: string | null, knownDocumentCodes?: ReadonlySet<string>): string | undefined {
  const clean = String(code ?? '').trim().toUpperCase();
  if (!clean) return undefined;
  if (clean === 'OTHER' || clean.startsWith('CUSTOM_')) return 'OTHER';
  if (knownDocumentCodes && !knownDocumentCodes.has(clean)) return 'OTHER';
  return clean;
}

/** Standard master document codes for form & OCR file uploads. */
export const UPLOAD_DOCUMENT = {
  SIGNED_FAP: 'FAP',
  SIGNED_PRE_ANALYSIS: 'PREANALYSIS',
  QA_DOCUMENT: 'PREANALYSIS-QA',
  NIB: 'NIB',
  COMPANY_NPWP: 'NPWP',
  DEED: 'DEED',
  KTP_PASSPORT: 'KTP-PASSPORT',
  NPWP_EKITAS: 'NPWP-EKITAS',
  OTHER: 'OTHER',
} as const;

/** Kept for form field type tests; FILE rules themselves are attached to UPLOAD_DOCUMENT codes. */
export const UPLOAD_FIELD = {
  SIGNED_FAP: 'FAP-FORM.DOCUMENT-COMPARISON.SIGNED-FAP-DOCUMENT',
  SIGNED_PRE_ANALYSIS: 'PRE-ANALYSIS-FORM.PA-DOCUMENT-COMPARISON.SIGNED-PRE-ANALYSIS-DOCUMENT',
  QA_DOCUMENT: 'PRE-ANALYSIS-FORM.UNIT-DELIVERY-STATUS-QA-CHECK.QA-ILINK-COMMENT',
} as const;

/** The total rules of a field (SUM_LTE: the most the rows may add up to; SUM_EQ: what they must add up to when complete). null: no such rule. */
export function totalLimits(rules: Pick<BusinessRule, 'operatorCode' | 'value' | 'isActive'>[] | Pick<AttachedRule, 'operatorCode' | 'value'>[]): {max: number | null; exact: number | null} {
  const read = (op: string) => {
    const values = (rules as {operatorCode: string; value: string}[]).filter(r => r.operatorCode === op).map(r => Number(r.value)).filter(Number.isFinite);
    return values.length ? Math.min(...values) : null;
  };
  return {max: read('SUM_LTE'), exact: read('SUM_EQ')};
}

/** True when the total passes every total rule; `complete` also applies SUM_EQ (the rows are said to be finished). */
export function passesTotal(rules: {operatorCode: string; value: string}[], total: number, complete = false): boolean {
  const {max, exact} = totalLimits(rules as any);
  return (max === null || total <= max + 0.005) && (!complete || exact === null || Math.abs(total - exact) < 0.005);
}

/** The Share percentage field of a stakeholder: its total rules decide how much the shares of one deed may and must add up to. */
export const SHARE_FIELD = 'FAP-FORM.SHAREHOLDERS-MANAGEMENT.SHARE-PERCENTAGE';
/** The company name of the debtor: its rules are also checked where a new application starts (before there is a form). */
export const COMPANY_NAME_FIELD = 'FAP-FORM.DEBTOR-IDENTITY-CLASSIFICATION.COMPANY-NAME';
/**
 * Fields an application can never be saved without (the New Application screen, the backend and a NOT NULL column refuse an empty one):
 * every workflow keeps them required and the workflow editor shows their box ticked and locked.
 */
export const ALWAYS_REQUIRED_FIELDS: ReadonlySet<string> = new Set([COMPANY_NAME_FIELD]);
export const ALWAYS_REQUIRED_TIP = 'Always required: an application cannot be saved without it';
/** The NIB and NPWP of the debtor: their rules are also checked where a new customer is made, and in the NIB scan dialog. */
export const NIB_FIELD = 'FAP-FORM.DEBTOR-IDENTITY-CLASSIFICATION.NIB';
export const NPWP_FIELD = 'FAP-FORM.DEBTOR-IDENTITY-CLASSIFICATION.NPWP';
/** The website and the email of the company: their rules are also checked where a new customer is made. */
export const WEBSITE_FIELD = 'FAP-FORM.REGISTRATION-OFFICE-COMPANY-DOMICILE.WEBSITE';
export const COMPANY_EMAIL_FIELD = 'FAP-FORM.REGISTRATION-OFFICE-COMPANY-DOMICILE.EMAIL';

/** Fields a rule condition can be set on, with the values to pick from (the field key of the form field code). */
export const CONDITION_OPTIONS: Record<string, {value: string; label: string}[]> = {
  idType: [
    {value: 'KTP_NPWP', label: 'KTP - NPWP'},
    {value: 'PASSPORT_KITAS', label: 'PASSPORT - KITAS'},
  ],
  // the citizenship of a stakeholder: a foreign stakeholder's address fields are "Others"
  citizenship: [
    {value: 'INDONESIAN', label: 'Indonesian'},
    {value: 'FOREIGN', label: 'Foreign'},
  ],
  // the type of a deed (Legal): the deed's own rows, and the stakeholders of that deed
  type: [
    {value: 'ESTABLISHMENT', label: 'Establishment'},
    {value: 'AMENDMENT', label: 'Amendment'},
  ],
};
export const conditionOptionsOf = (fieldCode: string) => CONDITION_OPTIONS[fieldKeyOfCode(fieldCode)] || null;
export function conditionValueLabel(fieldCode: string, value: unknown): string {
  const v = String(value ?? '');
  return conditionOptionsOf(fieldCode)?.find(o => o.value === v)?.label ?? v;
}
