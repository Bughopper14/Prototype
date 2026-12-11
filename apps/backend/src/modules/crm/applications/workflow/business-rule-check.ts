import {fieldRuleError, isRowsOperator, isTotalOperator, passesTotal, readRuleValue, ruleMessage, ruleValueType, type AttachedRule} from '@liugong/shared';
import {readFieldValues, type Entry, type Gap} from './mandatory-check';

/**
 * Business rules on save: only values the user changed are checked. A value that breaks a rule but was already stored for the same field
 * before this save (saved under an older rule, or simply unchanged) stays valid: rules check input, there is no frozen copy.
 * `before` and `after` are application details (the detail before the save, and the same detail with the request applied).
 */
export function changedRuleBreaks(before: any, after: any, rules: (AttachedRule & {label?: string; sectionName?: string})[], target: Gap['target']): string[] {
  const byField = new Map<string, typeof rules>();
  for (const r of rules) byField.set(r.formFieldCode, [...(byField.get(r.formFieldCode) || []), r]);
  const out: string[] = [];
  for (const all of byField.values()) {
    const listRules = all.filter(g => isTotalOperator(g.operatorCode) || isRowsOperator(g.operatorCode));
    const totals = listRules.filter(g => isTotalOperator(g.operatorCode));
    const rowsRules = listRules.filter(g => isRowsOperator(g.operatorCode));
    const group = all.filter(g => !listRules.includes(g));
    const r = all[0];
    const field = {formCode: r.formCode, sectionCode: r.sectionCode, code: r.formFieldCode};
    const now = readFieldValues(after, field);
    if (!now || now.target !== target) continue;
    const was = readFieldValues(before, field)?.entries || [];
    const type = ruleValueType(field.code);
    const stored = new Set(was.map(e => readRuleValue(type, e.value)).filter(v => v !== null));
    // the other fields the rules read (compared, condition and sum fields): their entries, one for the whole form or one per row like this field
    const othersOf = (detail: any) => {
      const m = new Map<string, Entry[]>();
      for (const g of group) {
        const codes = [g.compareFieldCode, g.conditionFieldCode, ...(g.sumFieldCodes || [])].filter((c): c is string => !!c);
        for (const code of codes) {
          if (m.has(code)) continue;
          const at = g.refs?.[code] ?? (code === g.compareFieldCode && g.compareFormCode && g.compareSectionCode ? {formCode: g.compareFormCode, sectionCode: g.compareSectionCode} : null);
          if (!at) continue;
          const other = readFieldValues(detail, {formCode: at.formCode, sectionCode: at.sectionCode, code});
          if (other) m.set(code, other.entries);
        }
      }
      return m;
    };
    const valueOfFor = (others: Map<string, Entry[]>, count: number, i: number) => (code: string) => {
      const list = others.get(code) || [];
      return list.length === 1 ? list[0].value : list.length === count ? list[i].value : undefined;
    };
    const crossRules = group.some(g => g.compareFieldCode || g.conditionFieldCode || g.sumFieldCodes?.length);
    const others = othersOf(after);
    const othersBefore = crossRules ? othersOf(before) : new Map<string, Entry[]>();
    // total rules: the entries of one group (the stakeholders of one deed) are added up; only a group whose total changed is checked
    if (totals.length) {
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
    for (const rr of rowsRules) {
      const groups = (entries: Entry[]) => {
        const m = new Map<string, Entry[]>();
        for (const e of entries) m.set(e.group ?? '', [...(m.get(e.group ?? '') || []), e]);
        return m;
      };
      const nowGroups = groups(now.entries);
      const wasGroups = groups(was);
      for (const [g, list] of nowGroups) {
        const old = wasGroups.get(g) || [];
        if (rr.operatorCode === 'ROWS_LTE') {
          if (list.length > Number(rr.value) && list.length > old.length) out.push(`${r.label || field.code} (${r.sectionName || ''}): ${ruleMessage(rr)}`);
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
    for (const [i, e] of now.entries.entries()) {
      const message = fieldRuleError(field.code, group, e.value, valueOfFor(others, now.entries.length, i));
      if (!message) continue;
      if (crossRules) {
        // a rule that reads other fields: it was already broken in this row before this save (same message), so it stays as it was
        const old = was[i];
        if (old && was.length === now.entries.length && fieldRuleError(field.code, group, old.value, valueOfFor(othersBefore, was.length, i)) === message) continue;
      } else {
        const value = readRuleValue(type, e.value);
        if (value !== null && stored.has(value)) continue;
      }
      const where = [r.sectionName, e.item].filter(Boolean).join(', ');
      out.push(`${r.label || field.code}${where ? ` (${where})` : ''}: ${message}`);
    }
  }
  return out;
}
