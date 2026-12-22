import {FORM_SECTION, compareKey, conditionValueLabel, fieldRuleError, isRowsOperator, isTotalOperator, passesTotal, readRuleValue, resolveFinancingMethodGroup, ruleMessage, ruleValueType, type AttachedRule} from '@liugong/shared';
import {readFieldValues, readScopedDeedValue, type Entry, type Gap} from './mandatory-check';

type Rule = AttachedRule & {label?: string; sectionName?: string};

const TERMS_GROUP_LABEL: Record<string, string> = {
  termsFinancialLease: 'Financial Lease',
  termsSaleAndLeaseBack: 'Sale and Lease Back',
  termsInstallmentFinancing: 'Installment Financing',
};

/** For shared TERMS-AND-CONDITIONS fields, swap the static prefix in the error message for the active financing method. */
function displayLabelOf(r: Rule, detail: any): string {
  const base = r.label || r.formFieldCode;
  if (!r.formFieldCode.includes(`.${FORM_SECTION.FAP_TERMS}.`) || !base.includes('|')) return base;
  const method = detail?.financingProposal?.facilityProposed?.financingMethod || detail?.proposal?.financingMethod || '';
  const group = resolveFinancingMethodGroup(method);
  const methodLabel = group ? TERMS_GROUP_LABEL[group] : undefined;
  return methodLabel ? base.replace(/^[^|]+\|\s*/, `${methodLabel} | `) : base;
}

/** Where a field the rule reads (compared, condition or sum field) lives. */
const placeOf = (g: Rule, code: string) =>
  g.refs?.[code] ?? (code === g.compareFieldCode && g.compareFormCode && g.compareSectionCode ? {formCode: g.compareFormCode, sectionCode: g.compareSectionCode} : null);

/**
 * The entries of the other fields the rules read, by the key fieldRuleError asks for (compareKey: a field of the establishment deed or
 * the first amendment deed is one value for every row).
 */
function otherEntries(detail: any, rules: Rule[]): Map<string, Entry[]> {
  const m = new Map<string, Entry[]>();
  for (const g of rules) {
    for (const code of [g.conditionFieldCode, ...(g.sumFieldCodes || [])].filter((c): c is string => !!c)) {
      if (m.has(code)) continue;
      const at = placeOf(g, code);
      const other = at && readFieldValues(detail, {formCode: at.formCode, sectionCode: at.sectionCode, code});
      if (other) m.set(code, other.entries);
    }
    if (!g.compareFieldCode) continue;
    const key = compareKey(g);
    if (m.has(key)) continue;
    const at = placeOf(g, g.compareFieldCode);
    if (!at) continue;
    const field = {formCode: at.formCode, sectionCode: at.sectionCode, code: g.compareFieldCode};
    if (g.compareScope) m.set(key, [{item: null, value: readScopedDeedValue(detail, field, g.compareScope)}]);
    else {
      const other = readFieldValues(detail, field);
      if (other) m.set(key, other.entries);
    }
  }
  return m;
}

/**
 * The value of another field for one entry: the one value of a single-value field, the value of the row this entry belongs to (the
 * deed of a stakeholder), or the value in the same row of a list of the same length.
 */
const otherValue = (others: Map<string, Entry[]>, all: Entry[], e: Entry, i: number) => (code: string) => {
  const list = others.get(code) || [];
  if (list.length === 1 && !list[0].id) return list[0].value;
  if (e.group !== undefined && list.some(x => x.id !== undefined)) return list.find(x => x.id === e.group)?.value;
  return list.length === all.length ? list[i]?.value : list.length === 1 ? list[0].value : undefined;
};

/** A rule that reads other fields: a compared field, a condition field or the fields of a sum. */
const readsOthers = (g: Rule) => !!(g.compareFieldCode || g.conditionFieldCode || g.sumFieldCodes?.length);

/** The other fields a rule reads: the key fieldRuleError asks for, and the field code. */
const readKeys = (g: Rule): [string, string][] => [
  ...(g.compareFieldCode ? [[compareKey(g), g.compareFieldCode] as [string, string]] : []),
  ...(g.conditionFieldCode ? [[g.conditionFieldCode, g.conditionFieldCode] as [string, string]] : []),
  ...(g.sumFieldCodes || []).map(c => [c, c] as [string, string]),
];

/** A value as a key that tells whether it changed: a number or a date read for the field's type, else the trimmed text (`anyCase`: case ignored). */
const valueKey = (code: string, v: unknown, anyCase = false) => {
  const type = ruleValueType(code);
  const read = type === 'NUMBER' || type === 'DATE' ? readRuleValue(type, v) : null;
  if (read !== null) return String(read);
  const text = v === undefined || v === null ? '' : typeof v === 'object' ? JSON.stringify(v) : String(v).trim();
  return anyCase ? text.toLowerCase() : text;
};

/** Whether a value meets the condition of a rule (the deed type of a deed, ID type of a stakeholder). */
const meetsCondition = (r: Rule, v: unknown) => String(v ?? '').trim().toUpperCase() === String(r.conditionValue ?? '').trim().toUpperCase();

/**
 * The rows a rows rule counts: every row, or with a condition only the rows that meet it: by the condition field of the same row (the deed
 * type of a deed), or by the row they belong to (the deed of a stakeholder).
 */
function countedEntries(detail: any, r: Rule, read: {entries: Entry[]; groups?: unknown[]}): Entry[] {
  const cond = r.conditionFieldCode;
  const at = cond ? placeOf(r, cond) : null;
  const condRead = cond && at ? readFieldValues(detail, {formCode: at.formCode, sectionCode: at.sectionCode, code: cond}) : null;
  if (!condRead) return read.entries;
  const onParent = !!(read.groups && condRead.entries.some(e => e.id !== undefined));
  return read.entries.filter((e, i) => meetsCondition(r, onParent ? condRead.entries.find(c => c.id === e.group)?.value : condRead.entries[i]?.value));
}

/**
 * Business rules on save: only values the user changed are checked. A value that breaks a rule but was already stored for the same field
 * before this save (saved under an older rule, or simply unchanged) stays valid: rules check input, there is no frozen copy. A rule that
 * reads other fields (a compared field, a condition, the fields of a sum) is checked again when one of those values changed too, also for
 * a field of another screen; its break stays valid only while the row is unchanged. Two deed dates that do not go together are reported
 * once, at the deed that was changed.
 * `before` and `after` are application details (the detail before the save, and the same detail with the request applied).
 */
export function changedRuleBreaks(before: any, after: any, rules: Rule[], target: Gap['target']): string[] {
  const byField = new Map<string, typeof rules>();
  for (const r of rules) byField.set(r.formFieldCode, [...(byField.get(r.formFieldCode) || []), r]);
  const out: string[] = [];
  for (const all of byField.values()) {
    const listRules = all.filter(g => isTotalOperator(g.operatorCode) || isRowsOperator(g.operatorCode));
    const totals = listRules.filter(g => isTotalOperator(g.operatorCode));
    const rowsRules = listRules.filter(g => isRowsOperator(g.operatorCode));
    const r = all[0];
    const field = {formCode: r.formCode, sectionCode: r.sectionCode, code: r.formFieldCode};
    const now = readFieldValues(after, field);
    if (!now) continue;
    // a field of another screen: only its rules that read other fields, which this save may have changed
    const here = now.target === target;
    const group = all.filter(g => !listRules.includes(g) && (here || readsOthers(g)));
    if (!here && !group.length) continue;
    const was = readFieldValues(before, field)?.entries || [];
    const type = ruleValueType(field.code);
    const crossRules = group.some(readsOthers);
    const others = otherEntries(after, group);
    const othersBefore = crossRules ? otherEntries(before, group) : new Map<string, Entry[]>();
    // total rules: the entries of one group (the stakeholders of one deed) are added up; only a group whose total changed is checked
    if (here && totals.length) {
      const sums = (entries: Entry[]) => {
        const m = new Map<string, number>();
        for (const e of entries) {
          const n = readRuleValue('NUMBER', e.value);
          m.set(e.group ?? '', (m.get(e.group ?? '') ?? 0) + (typeof n === 'number' ? n : 0));
        }
        return m;
      };
      const wasSums = sums(was);
      for (const [g, total] of sums(now.entries)) {
        if (passesTotal(totals, total) || Math.abs((wasSums.get(g) ?? 0) - total) < 0.005) continue;
        const bad = totals.find(t => !passesTotal([t], total))!;
        out.push(`${r.label || field.code} (${r.sectionName || ''}): ${ruleMessage(bad)} (now ${Math.round(total * 100) / 100})`);
      }
    }
    // rows rules: how many rows a group has, and a value that may not repeat; a list that already broke the rule is not refused again unless it got worse
    for (const rr of here ? rowsRules : []) {
      const groups = (entries: Entry[]) => {
        const m = new Map<string, Entry[]>();
        for (const e of entries) m.set(e.group ?? '', [...(m.get(e.group ?? '') || []), e]);
        return m;
      };
      // ROWS_GTE says when a list is complete (stage submit, final approval): a save with fewer rows is still a draft
      if (rr.operatorCode === 'ROWS_GTE') continue;
      // with a condition only the rows that meet it are counted (at most 1 establishment deed)
      const counted = rr.operatorCode === 'ROWS_LTE' && rr.conditionFieldCode;
      const nowGroups = groups(counted ? countedEntries(after, rr, now) : now.entries);
      const wasGroups = groups(counted ? countedEntries(before, rr, readFieldValues(before, field) ?? {entries: []}) : was);
      const when = counted ? ` (where ${rr.refs?.[rr.conditionFieldCode!]?.label || rr.conditionFieldCode} is ${conditionValueLabel(rr.conditionFieldCode!, rr.conditionValue)})` : '';
      for (const [g, list] of nowGroups) {
        const old = wasGroups.get(g) || [];
        if (rr.operatorCode === 'ROWS_LTE') {
          if (list.length > Number(rr.value) && list.length > old.length) out.push(`${r.label || field.code} (${r.sectionName || ''}): ${ruleMessage(rr)}${when}`);
        } else {
          const dups = (l: Entry[]) => {
            const seen = new Set<string>();
            const twice = new Set<string>();
            for (const e of l) {
              const v = readRuleValue(type, e.value);
              if (v === null) continue;
              const k = String(v);
              if (seen.has(k)) twice.add(k);
              seen.add(k);
            }
            return twice;
          };
          const oldTwice = dups(old);
          const added = [...dups(list)].filter(k => !oldTwice.has(k));
          if (added.length) out.push(`${r.label || field.code} (${r.sectionName || ''}): ${ruleMessage(rr)} (${added.join(', ')})`);
        }
      }
    }
    const rowBreaks: {text: string; /** Broken against another deed, while the value of this row stayed the same. */ byOtherDeed: boolean; scoped: boolean}[] = [];
    for (const [i, e] of now.entries.entries()) {
      const valueOf = otherValue(others, now.entries, e, i);
      // the same row before this save: by its id (a deed), else by its index in the prior list
      const j = e.id !== undefined ? was.findIndex(w => w.id === e.id) : i < was.length ? i : -1;
      const old = j >= 0 ? was[j] : undefined;
      const oldOf = old ? otherValue(othersBefore, was, old, j) : undefined;
      const sameValue = !!old && valueKey(field.code, old.value) === valueKey(field.code, e.value);
      let message = '';
      let scoped = false;
      for (const g of group) {
        const broken = fieldRuleError(field.code, [g], e.value, valueOf);
        if (!broken) continue;
        if (readsOthers(g)) {
          // already broken before this save: it stays only while this value and every value the rule reads are as they were
          const same =
            sameValue &&
            readKeys(g).every(([key, code]) => valueKey(code, oldOf!(key), true) === valueKey(code, valueOf(key), true));
          if (same) continue;
        } else {
          const value = readRuleValue(type, e.value);
          const oldVal = old ? readRuleValue(type, old.value) : null;
          if (value !== null && oldVal !== null && value === oldVal) continue;
        }
        message = broken;
        scoped = !!g.compareScope;
        break;
      }
      if (!message) continue;
      const where = [r.sectionName, e.item].filter(Boolean).join(', ');
      rowBreaks.push({text: `${displayLabelOf(r, after)}${where ? ` (${where})` : ''}: ${message}`, scoped, byOtherDeed: scoped && sameValue});
    }
    const atChanged = rowBreaks.some(b => b.scoped && !b.byOtherDeed);
    out.push(...rowBreaks.filter(b => !(atChanged && b.byOtherDeed)).map(b => b.text));
  }
  return out;
}

/**
 * The business rule message of one new value that is not saved through a form yet (the company name where a new application or
 * customer starts): '<label>: <message>', or '' when it passes. Rules on a list of rows or on other fields of a row do not apply.
 */
export function newValueRuleBreak(rules: (AttachedRule & {label?: string})[], code: string, value: unknown): string {
  const own = rules.filter(r => r.formFieldCode === code && !isRowsOperator(r.operatorCode) && !isTotalOperator(r.operatorCode));
  const error = own.length ? fieldRuleError(code, own, value) : '';
  return error ? `${own[0].label || code}: ${error}` : '';
}

/** A list rule that is not met yet: what the stage submit and the final approval list (like a missing mandatory field). */
export type RuleGap = Gap & {ruleCode: string; operatorCode: string; sectionCode: string; /** The row the gap is about (a deed id), when the rows belong to one. */ group?: string};

/**
 * The list rules that say when a list is complete, checked on the whole detail: ROWS_GTE (at least N rows; with a condition only the
 * rows, or the rows of a parent row such as the deed of a stakeholder, that meet it are counted) and SUM_EQ (the rows of a group must add
 * up to the value; a group without rows is left to ROWS_GTE). `include` picks the screens (targets) to check.
 */
export function listRuleGaps(detail: any, rules: Rule[], include: (target: Gap['target']) => boolean): RuleGap[] {
  const out: RuleGap[] = [];
  for (const r of rules.filter(x => x.operatorCode === 'ROWS_GTE' || x.operatorCode === 'SUM_EQ')) {
    const read = readFieldValues(detail, {formCode: r.formCode, sectionCode: r.sectionCode, code: r.formFieldCode});
    if (!read || !include(read.target)) continue;
    const base = {target: read.target, ruleCode: r.code, operatorCode: r.operatorCode, sectionCode: r.sectionCode};
    const where = r.sectionName || r.label || r.formFieldCode;
    // the condition: on a field of the same rows, or on the row the rows belong to (a deed)
    const cond = r.conditionFieldCode;
    const condAt = cond ? placeOf(r, cond) : null;
    const condRead = cond && condAt ? readFieldValues(detail, {formCode: condAt.formCode, sectionCode: condAt.sectionCode, code: cond}) : null;
    const meets = (v: unknown) => meetsCondition(r, v);
    const condText = cond ? ` (where ${r.refs?.[cond]?.label || cond} is ${conditionValueLabel(cond, r.conditionValue)})` : '';
    const onParent = !!(condRead && read.groups && condRead.entries.some(e => e.id !== undefined));
    const groups = read.groups ?? [{id: '', item: ''}];
    for (const g of groups) {
      if (onParent && !meets(condRead!.entries.find(e => e.id === g.id)?.value)) continue;
      const rows = read.entries.filter((e, i) => (read.groups ? e.group === g.id : true) && (!cond || onParent || !condRead || meets(condRead.entries[i]?.value)));
      const place = g.item ? `${where}, ${g.item}` : where;
      const at = {...base, ...(read.groups ? {group: g.id} : {})};
      if (r.operatorCode === 'ROWS_GTE') {
        if (rows.length < Number(r.value)) out.push({...at, label: `${place}: ${ruleMessage(r)}${onParent ? '' : condText}`});
        continue;
      }
      if (!rows.length) continue;
      const total = rows.reduce((sum, e) => {
        const n = readRuleValue('NUMBER', e.value);
        return sum + (typeof n === 'number' ? n : 0);
      }, 0);
      if (!passesTotal([r], total, true)) out.push({...at, label: `${place}: ${r.label || r.formFieldCode}: ${ruleMessage(r)}`, detail: `Now ${Math.round(total * 100) / 100}`});
    }
  }
  return out;
}
