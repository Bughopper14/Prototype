/**
 * The business rules attached to form fields (Master Data > Business Rules): loaded once from /field-rules and kept in memory, and the
 * hook that shows a rule's message under a field. A rule checks input only: the message shows once the user changed the field, and a
 * value that was already there (saved under an older rule) never shows one. The server refuses the same values on save.
 */
import {api} from '@/shared/lib/api';
import {
  compareKey,
  fieldKeyOfCode,
  fieldRuleError,
  isListOperator,
  readRuleValue,
  ruleValueType,
  totalLimits,
  type AttachedDocumentRule,
  type AttachedRule,
} from '@liugong/shared';
import {useCallback, useEffect, useRef, useState} from 'react';

let cache: AttachedRule[] = [];
let cacheText = '';
let loadedAt = 0;
let inFlight: Promise<AttachedRule[]> | null = null;
const EVENT = 'field-rules-updated';

let docCache: AttachedDocumentRule[] = [];
let docInFlight: Promise<AttachedDocumentRule[]> | null = null;
let docLoaded = false;
const DOC_EVENT = 'document-rules-updated';

export function fetchAttachedRules(): Promise<AttachedRule[]> {
  if (inFlight) return inFlight;
  inFlight = api('/field-rules')
    .then((data: any) => {
      inFlight = null;
      if (Array.isArray(data)) {
        loadedAt = Date.now();
        // the same rules again: the same array and no event, so no field is drawn again
        const text = JSON.stringify(data);
        if (text !== cacheText) {
          cacheText = text;
          cache = data;
          window.dispatchEvent(new Event(EVENT));
        }
      }
      return cache;
    })
    .catch(() => {
      inFlight = null;
      return cache;
    });
  return inFlight;
}

/** Re-reads the rules after they were changed in Master Data. */
export function refreshAttachedRules() {
  inFlight = null;
  return fetchAttachedRules();
}

const RETURN_RELOAD_MS = 30_000;
/** The user came back to the tab: rules changed elsewhere are read again, at most once per 30 seconds (user decision 2026-12-17). */
export function refreshAttachedRulesOnReturn() {
  if (loadedAt && Date.now() - loadedAt >= RETURN_RELOAD_MS) void refreshAttachedRules();
}

export function fetchAttachedDocumentRules(): Promise<AttachedDocumentRule[]> {
  if (docInFlight) return docInFlight;
  docInFlight = api('/document-rules')
    .then((data: any) => {
      docInFlight = null;
      if (Array.isArray(data)) {
        docLoaded = true;
        docCache = data;
        window.dispatchEvent(new Event(DOC_EVENT));
      }
      return docCache;
    })
    .catch(() => {
      docInFlight = null;
      return docCache;
    });
  return docInFlight;
}

/** Active FILE rules attached to document types, outside React (empty until /document-rules answered once). */
export const currentAttachedDocumentRules = () => docCache;

/** Re-reads the document FILE rules after they were changed in Master Data. */
export function refreshAttachedDocumentRules() {
  docInFlight = null;
  return fetchAttachedDocumentRules();
}

export function useAttachedDocumentRules(): AttachedDocumentRule[] {
  const [rules, setRules] = useState<AttachedDocumentRule[]>(docCache);
  useEffect(() => {
    let active = true;
    // read once; Master Data reads them again after a change (QA BUG-24)
    if (docLoaded) setRules(docCache);
    else void fetchAttachedDocumentRules().then(data => active && setRules(data));
    const update = () => active && setRules(docCache);
    window.addEventListener(DOC_EVENT, update);
    return () => {
      active = false;
      window.removeEventListener(DOC_EVENT, update);
    };
  }, []);
  return rules;
}

export function documentRulesOf(rules: AttachedDocumentRule[], documentCode: string): AttachedDocumentRule[] {
  const clean = String(documentCode || '').trim().toUpperCase();
  return rules.filter(r => r.documentCode.toUpperCase() === clean);
}

export function useAttachedRules(): AttachedRule[] {
  const [rules, setRules] = useState<AttachedRule[]>(cache);
  useEffect(() => {
    let active = true;
    if (loadedAt) setRules(cache);
    else void fetchAttachedRules().then(data => active && setRules(data));
    const update = () => active && setRules(cache);
    window.addEventListener(EVENT, update);
    return () => {
      active = false;
      window.removeEventListener(EVENT, update);
    };
  }, []);
  return rules;
}

/** The rules of the field `code` (crm_master_form_fields.code, form.section.field). */
/** The total rules of a field: the most its rows may add up to (max) and what they must add up to when complete (exact); null when there is no such rule. */
export function useTotalLimits(code: string): {max: number | null; exact: number | null} {
  return totalLimits(rulesOf(useAttachedRules(), code));
}

/** The rules on the rows of a field (a list such as the fiscal years): the most rows allowed, and whether a value may not repeat. */
export function useRowsRules(code: string): {maxRows: number | null; unique: boolean} {
  const rules = rulesOf(useAttachedRules(), code);
  const max = rules.filter(r => r.operatorCode === 'ROWS_LTE').map(r => Number(r.value)).filter(Number.isFinite);
  return {maxRows: max.length ? Math.min(...max) : null, unique: rules.some(r => r.operatorCode === 'UNIQUE')};
}

/**
 * The "at most N rows" rules (ROWS_LTE) of a field whose rows may carry the rule's condition (the deed type of a deed): the rule a new row
 * with `value` would break next to rows with `others` (the values of the other rows), or null when it fits. A rule without a condition
 * counts every row.
 */
export function useRowsLimit(code: string): (others: unknown[], value: unknown) => AttachedRule | null {
  const rules = rulesOf(useAttachedRules(), code).filter(r => r.operatorCode === 'ROWS_LTE');
  const meets = (r: AttachedRule, v: unknown) => !r.conditionFieldCode || String(v ?? '').trim().toUpperCase() === String(r.conditionValue ?? '').trim().toUpperCase();
  return (others, value) => rules.find(r => meets(r, value) && others.filter(v => meets(r, v)).length + 1 > Number(r.value)) ?? null;
}

/**
 * The "at least N rows" rules (ROWS_GTE) on the fields of a section whose rows belong to a parent row (the stakeholders of a deed): how many
 * rows a parent with this value (its deed type, the rule's condition) needs. 0 without such a rule.
 */
export function useMinRows(sectionCode: string): (parentValue?: unknown) => number {
  const rules = useAttachedRules().filter(r => r.sectionCode === sectionCode && r.operatorCode === 'ROWS_GTE');
  return parentValue => {
    const counts = rules
      .filter(r => !r.conditionFieldCode || String(parentValue ?? '').trim().toUpperCase() === String(r.conditionValue ?? '').trim().toUpperCase())
      .map(r => Number(r.value))
      .filter(Number.isFinite);
    return counts.length ? Math.max(...counts) : 0;
  };
}

/**
 * The "at least N rows" rules (ROWS_GTE) on the fields of a section that its `rows` do not meet yet. A rule with a condition (the deed type)
 * counts only the rows that meet it, as the server does at the stage submit.
 */
export function useUnmetRowRules(sectionCode: string, rows: Record<string, unknown>[]): AttachedRule[] {
  const norm = (v: unknown) => String(v ?? '').trim().toUpperCase();
  return useAttachedRules().filter(r => {
    if (r.sectionCode !== sectionCode || r.operatorCode !== 'ROWS_GTE') return false;
    const key = r.conditionFieldCode ? fieldKeyOfCode(r.conditionFieldCode) : '';
    return rows.filter(row => !key || norm(row?.[key]) === norm(r.conditionValue)).length < Number(r.value);
  });
}

export function rulesOf(rules: AttachedRule[], code: string): AttachedRule[] {
  return rules.filter(r => r.formFieldCode === code);
}

/** The values of the other fields the rules read (condition, compared and summed fields), as one string: it changes when one of them does. */
export function otherValuesKey(rules: AttachedRule[], valueOf?: (fieldCode: string) => unknown): string {
  if (!valueOf) return '';
  const codes = new Set<string>();
  for (const r of rules) if (!isListOperator(r.operatorCode)) for (const c of [compareKey(r), r.conditionFieldCode, ...(r.sumFieldCodes || [])]) if (c) codes.add(c);
  return [...codes].map(c => String(valueOf(c) ?? '')).join('\u0001');
}

/**
 * The rule message for one input, '' until the user changes it. Call `markChanged()` in the change handler before the new value is
 * passed on: the value at that moment is kept as the one that was there, and going back to it clears the message.
 */
export function useRuleError(rules: AttachedRule[], value: unknown, valueOf?: (fieldCode: string) => unknown) {
  const before = useRef<{value: unknown} | null>(null);
  const openedOthers = useRef<string | null>(null);
  if (openedOthers.current === null && rules.length) openedOthers.current = otherValuesKey(rules, valueOf);
  const [, setMarked] = useState(0);
  const latest = useRef(value);
  latest.current = value;
  const markChanged = useCallback(() => {
    if (before.current) return;
    before.current = {value: latest.current};
    setMarked(n => n + 1);
  }, []);
  if (!rules.length) return {error: '', markChanged};
  const othersChanged = otherValuesKey(rules, valueOf) !== openedOthers.current;
  if (!before.current && !othersChanged) return {error: '', markChanged};
  const code = rules[0].formFieldCode;
  const type = ruleValueType(code);
  const valueUnchanged = !before.current || readRuleValue(type, value) === readRuleValue(type, before.current.value);
  return {error: valueUnchanged && !othersChanged ? '' : fieldRuleError(code, rules, value, valueOf), markChanged};
}

/** `single`: the field has one input on the form, so the message belongs to it; else it is about one row of a list. `at`: the refused value. */
type SaveRuleError = {message: string; single: boolean; at?: {value: string}};
let saveErrors: Record<string, SaveRuleError> = {};
const SAVE_ERROR_EVENT = 'save-rule-errors-updated';

/**
 * Publishes server-refused business rule messages per field code so closed/remounted sections still display them under the field.
 * `singleCodes`: the fields whose message names no row.
 */
export function setSaveRuleErrors(next: Record<string, string>, singleCodes: string[] = []) {
  saveErrors = Object.fromEntries(Object.entries(next).map(([code, message]) => [code, {message, single: singleCodes.includes(code)}]));
  window.dispatchEvent(new Event(SAVE_ERROR_EVENT));
}

export function clearSaveRuleError(code: string) {
  if (!code || !(code in saveErrors)) return;
  const {[code]: _, ...rest} = saveErrors;
  saveErrors = rest;
  window.dispatchEvent(new Event(SAVE_ERROR_EVENT));
}

/**
 * The message of a refused save for one input. The browser's own check comes first, it follows what is typed. When the browser finds nothing
 * wrong (its rules are older than the server's, or the rule reads a field this input does not know) the server's message is shown until the
 * value changes; without that the page would go to a field that says nothing. A message about a row is not put under every row.
 */
export function useSaveRuleError(code: string, rules: AttachedRule[], value: unknown, valueOf?: (fieldCode: string) => unknown): string {
  const [, redraw] = useState(0);
  useEffect(() => {
    const update = () => redraw(n => n + 1);
    window.addEventListener(SAVE_ERROR_EVENT, update);
    return () => window.removeEventListener(SAVE_ERROR_EVENT, update);
  }, []);
  const refused = code ? saveErrors[code] : undefined;
  if (!refused) return '';
  const byRow = !rules.length || rules.some(r => isListOperator(r.operatorCode));
  if (!refused.single && byRow) return refused.message;
  const own = fieldRuleError(code, rules, value, valueOf);
  if (own || !refused.single) return own;
  const now = typeof value === 'object' ? JSON.stringify(value ?? '') : String(value ?? '');
  refused.at ??= {value: now};
  return refused.at.value === now ? refused.message : '';
}
