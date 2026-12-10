/**
 * The business rules attached to form fields (Master Data > Business Rules): loaded once from /field-rules and kept in memory, and the
 * hook that shows a rule's message under a field. A rule checks input only: the message shows once the user changed the field, and a
 * value that was already there (saved under an older rule) never shows one. The server refuses the same values on save.
 */
import {api} from '@/shared/lib/api';
import {fieldRuleError, readRuleValue, ruleValueType, type AttachedRule} from '@liugong/shared';
import {useCallback, useEffect, useRef, useState} from 'react';

let cache: AttachedRule[] = [];
let inFlight: Promise<AttachedRule[]> | null = null;
const EVENT = 'field-rules-updated';

export function fetchAttachedRules(): Promise<AttachedRule[]> {
  if (inFlight) return inFlight;
  inFlight = api('/field-rules')
    .then((data: any) => {
      inFlight = null;
      if (Array.isArray(data)) {
        cache = data;
        window.dispatchEvent(new Event(EVENT));
      }
      return cache;
    })
    .catch(() => {
      inFlight = null;
      return cache;
    });
  return inFlight;
}

/** The rules in memory, outside React (empty until /field-rules answered once). */
export const currentAttachedRules = () => cache;

/** Re-reads the rules after they were changed in Master Data. */
export function refreshAttachedRules() {
  inFlight = null;
  return fetchAttachedRules();
}

export function useAttachedRules(): AttachedRule[] {
  const [rules, setRules] = useState<AttachedRule[]>(cache);
  useEffect(() => {
    let active = true;
    void fetchAttachedRules().then(data => active && setRules(data));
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
export function rulesOf(rules: AttachedRule[], code: string): AttachedRule[] {
  return rules.filter(r => r.formFieldCode === code);
}

/**
 * The rule message for one input, '' until the user changes it. Call `markChanged()` in the change handler before the new value is
 * passed on: the value at that moment is kept as the one that was there, and going back to it clears the message.
 */
export function useRuleError(rules: AttachedRule[], value: unknown) {
  const before = useRef<{value: unknown} | null>(null);
  const [, setMarked] = useState(0);
  const latest = useRef(value);
  latest.current = value;
  const markChanged = useCallback(() => {
    if (before.current) return;
    before.current = {value: latest.current};
    setMarked(n => n + 1);
  }, []);
  if (!rules.length || !before.current) return {error: '', markChanged};
  const code = rules[0].formFieldCode;
  const type = ruleValueType(code);
  const unchanged = readRuleValue(type, value) === readRuleValue(type, before.current.value);
  return {error: unchanged ? '' : fieldRuleError(code, rules, value), markChanged};
}
