import {fieldRuleError, readRuleValue, ruleValueType, type AttachedRule} from '@liugong/shared';
import {readFieldValues, type Gap} from './mandatory-check';

/**
 * Business rules on save: only values the user changed are checked. A value that breaks a rule but was already stored for the same field
 * before this save (saved under an older rule, or simply unchanged) stays valid: rules check input, there is no frozen copy.
 * `before` and `after` are application details (the detail before the save, and the same detail with the request applied).
 */
export function changedRuleBreaks(before: any, after: any, rules: (AttachedRule & {label?: string; sectionName?: string})[], target: Gap['target']): string[] {
  const byField = new Map<string, typeof rules>();
  for (const r of rules) byField.set(r.formFieldCode, [...(byField.get(r.formFieldCode) || []), r]);
  const out: string[] = [];
  for (const group of byField.values()) {
    const r = group[0];
    const field = {formCode: r.formCode, sectionCode: r.sectionCode, code: r.formFieldCode};
    const now = readFieldValues(after, field);
    if (!now || now.target !== target) continue;
    const type = ruleValueType(field.code);
    const stored = new Set(
      (readFieldValues(before, field)?.entries || []).map(e => readRuleValue(type, e.value)).filter(v => v !== null),
    );
    for (const e of now.entries) {
      const message = fieldRuleError(field.code, group, e.value);
      if (!message) continue;
      const value = readRuleValue(type, e.value);
      if (value !== null && stored.has(value)) continue;
      const where = [r.sectionName, e.item].filter(Boolean).join(', ');
      out.push(`${r.label || field.code}${where ? ` (${where})` : ''}: ${message}`);
    }
  }
  return out;
}
