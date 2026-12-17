/**
 * Business rules on one field (or one document type) that do not go together (Master Data > Form Field Rules and Document Rules).
 * A value has to pass every rule, so rules have no order. CONTRADICTION: no value can pass, the rules cannot be saved together.
 * NARROWS: values are left, but fewer than one of the rules says by itself; a warning only.
 *
 * Rules with a condition count together only when they can apply at the same time: two values of one condition field never do. Rules with
 * conditions on two different fields may, so their contradiction is a warning. Only what is certain from the rules is reported: rules
 * that compare with different fields, for example, are not.
 */
import {parseDocumentFileTypes, documentFileTypeLabel} from './document-file-types';
import {
  compareKey,
  conditionValueLabel,
  describeRule,
  FIELD_COMPARE_OPERATORS,
  isAnyOfOperator,
  isFormatOperator,
  isLengthOperator,
  isSpecialOperator,
  isTodayValue,
  passesRule,
  readFormatValue,
  readListValue,
  readRuleValue,
  ruleOperator,
  shownRuleValue,
  todayIso,
  type BusinessRule,
} from './field-rules';

export type RuleConflict = {
  kind: 'CONTRADICTION' | 'NARROWS';
  /** The codes of the rules it is about. */
  ruleCodes: string[];
  message: string;
};

type Rule = Pick<BusinessRule, 'code' | 'name' | 'valueType' | 'operatorCode' | 'value'> &
  Partial<Pick<BusinessRule, 'isActive' | 'compareFieldCode' | 'compareScope' | 'compareLabel' | 'conditionFieldCode' | 'conditionValue' | 'conditionLabel' | 'sumFieldCodes' | 'sumLabels'>>;
/** Rules that go wrong together: `until` is set when a date makes them possible later. */
type Clash = {rules: Rule[]; until?: string};

const nameOf = (r: Rule) => `"${r.name || describeRule(r)}"`;
const namesOf = (rules: Rule[]) => {
  const names = rules.map(nameOf);
  return names.length < 2 ? names.join('') : `${names.slice(0, -1).join(', ')} and ${names[names.length - 1]}`;
};
const whenOf = (rules: Rule[]) => {
  const parts = new Set(
    rules.filter(r => r.conditionFieldCode).map(r => `${r.conditionLabel || r.conditionFieldCode} is ${conditionValueLabel(r.conditionFieldCode!, r.conditionValue)}`),
  );
  return parts.size ? ` when ${[...parts].join(' and ')}` : '';
};
const conditionKey = (r: Rule) => (r.conditionFieldCode ? `${r.conditionFieldCode}=${String(r.conditionValue ?? '').toUpperCase()}` : '');

const isLow = (op: string) => op === 'GTE' || op === 'GT';
const isHigh = (op: string) => op === 'LTE' || op === 'LT';

/** Two rules that compare with the same thing: both with a fixed value, or both with the same other field. */
function compareClash(a: Rule, b: Rule): Clash | null {
  if (a.valueType !== b.valueType || !FIELD_COMPARE_OPERATORS.has(a.operatorCode) || !FIELD_COMPARE_OPERATORS.has(b.operatorCode)) return null;
  if (!!a.compareFieldCode !== !!b.compareFieldCode || compareKey(a) !== compareKey(b)) return null;
  const isToday = (r: Rule) => r.valueType === 'DATE' && !r.compareFieldCode && isTodayValue(r.value);
  const clashOn = (today: string) => {
    const valueOf = (r: Rule) => (r.compareFieldCode ? 0 : isToday(r) ? today : readRuleValue(r.valueType, r.value));
    const x = valueOf(a);
    const y = valueOf(b);
    if (x === null || y === null) return false;
    if (a.operatorCode === 'EQ') return !ruleOperator(b.operatorCode)!.check(x, y);
    if (b.operatorCode === 'EQ') return !ruleOperator(a.operatorCode)!.check(y, x);
    const [low, high, min, max] = isLow(a.operatorCode) ? [a, b, x, y] : [b, a, y, x];
    if (!isLow(low.operatorCode) || !isHigh(high.operatorCode)) return false;
    return min > max || (min === max && (low.operatorCode === 'GT' || high.operatorCode === 'LT'));
  };
  if (!clashOn(todayIso())) return null;
  // "from 1 Jan 2030" with "not after today" is possible once that day has come
  const fixed = isToday(a) ? b : a;
  const later = isToday(a) !== isToday(b) && !clashOn('9999-12-31');
  return {rules: [a, b], ...(later ? {until: shownRuleValue('DATE', fixed.value)} : {})};
}

/** A length at least above a length at most (or two different exact lengths). */
function lengthClash(a: Rule, b: Rule): boolean {
  if (!isLengthOperator(a.operatorCode) || !isLengthOperator(b.operatorCode)) return false;
  const min = a.operatorCode === 'LEN_LTE' ? 0 : Number(a.value);
  const max = b.operatorCode === 'LEN_GTE' ? Infinity : Number(b.value);
  return min > max;
}

/** A text that must be, or must contain, something another rule refuses. */
function textClash(a: Rule, b: Rule): boolean {
  if (a.valueType !== 'TEXT' || b.valueType !== 'TEXT' || a.compareFieldCode || b.compareFieldCode) return false;
  // the text compare ignores case, so Title Case never decides
  if (a.operatorCode === 'EQ') return (isLengthOperator(b.operatorCode) || isSpecialOperator(b.operatorCode) || ['LIKE', 'HAS_LETTER', 'NO_DIGIT', 'DIGITS_ONLY', 'NO_LETTER', 'NO_SPACE'].includes(b.operatorCode) || isFormatOperator(b.operatorCode) || isAnyOfOperator(b.operatorCode)) && !passesRule(b, a.value);
  // one of several texts: a contradiction only when every one of them would be one as a Contains
  if (isAnyOfOperator(a.operatorCode)) {
    const list = readListValue(a.value);
    return list.length > 0 && list.every(x => textClash({...a, operatorCode: 'LIKE', value: x}, b));
  }
  if (a.operatorCode !== 'LIKE') return false;
  // an email or a website without spaces
  if (isFormatOperator(b.operatorCode)) return /\s/.test(a.value) && readFormatValue(b.operatorCode, b.value).parts.includes('NO_SPACE');
  if (b.operatorCode === 'LEN_LTE' || b.operatorCode === 'LEN_EQ') return a.value.trim().length > Number(b.value);
  return (isSpecialOperator(b.operatorCode) || ['NO_DIGIT', 'DIGITS_ONLY', 'NO_LETTER', 'NO_SPACE'].includes(b.operatorCode)) && !passesRule(b, a.value);
}

/** Letters that are asked for and refused, or digits. */
function letterClash(a: Rule, b: Rule): boolean {
  if (a.operatorCode === 'DIGITS_ONLY') return b.operatorCode === 'NO_DIGIT' || b.operatorCode === 'HAS_LETTER';
  return a.operatorCode === 'NO_LETTER' && b.operatorCode === 'HAS_LETTER';
}

/**
 * What a format rule (Valid email, Valid website) always needs, from its ticked parts: the special characters @ (one @) and . (a dot or an
 * ending), letters (the ending), and the shortest length (a@b, a.co, a@b.co).
 */
function formatNeeds(r: Rule): {chars: string; letters: boolean; shortest: number} | null {
  if (!isFormatOperator(r.operatorCode)) return null;
  const {parts} = readFormatValue(r.operatorCode, r.value);
  const at = r.operatorCode === 'VALID_EMAIL' && parts.includes('ONE_AT');
  const ending = parts.includes('ENDING_LETTERS');
  const dot = ending || parts.includes('HAS_DOT');
  return {chars: `${at ? '@' : ''}${dot ? '.' : ''}`, letters: ending, shortest: (at ? 2 : 0) + Math.max(ending ? 4 : 0, at || dot ? 1 : 0)};
}
/** A format rule next to a rule that refuses what it always needs. */
function formatClash(a: Rule, b: Rule): boolean {
  const need = formatNeeds(a);
  if (!need) return false;
  if (b.operatorCode === 'DIGITS_ONLY') return !!need.chars || need.letters;
  if (b.operatorCode === 'NO_LETTER') return need.letters;
  if (isSpecialOperator(b.operatorCode)) return !!need.chars && !passesRule(b, need.chars);
  if (b.operatorCode === 'LEN_LTE' || b.operatorCode === 'LEN_EQ') return Number(b.value) < need.shortest;
  return false;
}

/** The total of all rows: must equal more than it may be, or two different totals. */
function totalClash(a: Rule, b: Rule): boolean {
  return a.operatorCode === 'SUM_EQ' && (b.operatorCode === 'SUM_EQ' || b.operatorCode === 'SUM_LTE') && !ruleOperator(b.operatorCode)!.check(Number(a.value), Number(b.value));
}

/** The special characters the rules leave: null when no rule lists the allowed ones. */
function charsLeft(rules: Rule[]): {left: string[]; limits: Rule[]; lost: boolean} | null {
  const lists = rules.filter(r => r.operatorCode === 'CHAR_ALLOW');
  const none = rules.filter(r => r.operatorCode === 'CHAR_NONE');
  if (!lists.length && !none.length) return null;
  const all = [...new Set(lists.flatMap(r => [...r.value]))];
  const denied = rules.filter(r => r.operatorCode === 'CHAR_DENY' && [...r.value].some(c => all.includes(c)));
  const limits = [...lists, ...none, ...denied];
  const left = none.length ? [] : all.filter(c => lists.every(r => r.value.includes(c)) && !denied.some(r => r.value.includes(c)));
  return {left, limits, lost: left.length < all.length};
}

const fileTypesLeft = (rules: Rule[]) => rules.map(r => parseDocumentFileTypes(r.value)).reduce((a, b) => a.filter(t => b.includes(t)));
const fileRulesOf = (rules: Rule[]) => rules.filter(r => r.valueType === 'FILE' && r.operatorCode === 'IN');

/** Every contradiction between rules that all apply at the same time. */
function clashesOf(rules: Rule[]): Clash[] {
  const out: Clash[] = [];
  for (const [i, a] of rules.entries()) {
    for (const b of rules.slice(i + 1)) {
      const compared = compareClash(a, b);
      if (compared) out.push(compared);
      else if ([lengthClash, textClash, letterClash, formatClash, totalClash].some(f => f(a, b) || f(b, a))) out.push({rules: [a, b]});
    }
  }
  // no letters, no digits and no special character: nothing is left to type
  const noLetter = rules.find(r => r.operatorCode === 'NO_LETTER');
  const noDigit = rules.find(r => r.operatorCode === 'NO_DIGIT');
  const chars = charsLeft(rules);
  if (noLetter && noDigit && chars && !chars.left.length) out.push({rules: [noLetter, noDigit, ...chars.limits]});
  const files = fileRulesOf(rules);
  if (files.length > 1 && !fileTypesLeft(files).length) out.push({rules: files});
  return out;
}

/** "At least N rows" above "at most N rows". Rows that meet a condition are part of all rows, so a limit on all rows also holds for them. */
function rowClashes(rules: Rule[]): Clash[] {
  return rules
    .filter(r => r.operatorCode === 'ROWS_GTE')
    .flatMap(min =>
      rules
        .filter(max => max.operatorCode === 'ROWS_LTE' && Number(min.value) > Number(max.value) && (!max.conditionFieldCode || conditionKey(max) === conditionKey(min)))
        .map(max => ({rules: [min, max]})),
    );
}

/** What is wrong with these rules on one field or document type, contradictions first. Rules that are switched off do not count. */
export function ruleConflicts(all: readonly Rule[]): RuleConflict[] {
  const rules = all.filter(r => r.isActive !== false);
  const found = new Map<string, RuleConflict>();
  const add = (kind: RuleConflict['kind'], of: Rule[], message: string) => {
    const ruleCodes = of.map(r => r.code).sort();
    const key = ruleCodes.join('|');
    if (!found.has(key)) found.set(key, {kind, ruleCodes, message});
  };
  const addClash = ({rules: of, until}: Clash, certain = true) => {
    if (until) add('NARROWS', of, `${namesOf(of)} leave no date to fill in until ${until}${whenOf(of)}.`);
    else add(certain ? 'CONTRADICTION' : 'NARROWS', of, `${namesOf(of)} contradict each other: no value can pass ${of.length > 2 ? 'all of them' : 'both'}${whenOf(of)}.`);
  };

  const rowRules = rules.filter(r => r.operatorCode.startsWith('ROWS_'));
  rowClashes(rowRules).forEach(c => addClash(c));

  const valueRules = rules.filter(r => !rowRules.includes(r));
  const always = valueRules.filter(r => !r.conditionFieldCode);
  const conditions = [...new Set(valueRules.map(conditionKey).filter(Boolean))].map(k => valueRules.filter(r => conditionKey(r) === k));
  const together = [always, ...conditions.map(c => [...always, ...c])];
  for (const group of together) clashesOf(group).forEach(c => addClash(c));
  for (const [i, a] of conditions.entries())
    for (const b of conditions.slice(i + 1))
      if (a[0].conditionFieldCode !== b[0].conditionFieldCode) clashesOf([...always, ...a, ...b]).forEach(c => addClash(c, false));

  for (const group of together) {
    const chars = charsLeft(group);
    // no full stop after the list: it would read as one of the characters
    if (chars && chars.limits.length > 1 && chars.lost)
      add('NARROWS', chars.limits, `${namesOf(chars.limits)} limit each other${whenOf(chars.limits)}: ${chars.left.length ? `only these special characters can be used: ${chars.left.join(' ')}` : 'no special character can be used.'}`);
    const files = fileRulesOf(group);
    const left = files.length > 1 ? fileTypesLeft(files) : [];
    if (left.length && files.some(r => parseDocumentFileTypes(r.value).length > left.length))
      add('NARROWS', files, `${namesOf(files)} limit each other${whenOf(files)}: only these file types can be uploaded: ${left.map(documentFileTypeLabel).join(', ')}.`);
  }
  return [...found.values()].sort((a, b) => Number(a.kind === 'NARROWS') - Number(b.kind === 'NARROWS'));
}

/** The first contradiction in words, '' when the rules can be used together. */
export const ruleContradiction = (rules: readonly Rule[]): string => ruleConflicts(rules).find(c => c.kind === 'CONTRADICTION')?.message ?? '';
