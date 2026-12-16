/**
 * The business rule message under an input that is not a FieldCell (Master Data > Business Rules). It shows once the value differs from
 * the one the field held when the user first touched the page (first click or focus after it opened), so a value saved earlier under an
 * older rule never shows a message, also when the form data arrives after the input appeared. The server lets such an unchanged value
 * through on save (user decision 2026-12-11) and refuses a changed one that breaks a rule.
 * `code` is the field code (crm_master_form_fields.code, form.section.field).
 */
import {otherValuesKey, rulesOf, useAttachedRules, useSaveRuleError} from '@/shared/master-data';
import {fieldRuleError, isListOperator, readRuleValue, ruleValueType} from '@liugong/shared';
import {useEffect, useRef, useState} from 'react';

import {fieldKeyOfCode} from '@liugong/shared';

/** The value of another field of the same row (by its field code), for rules that read other fields. */
export const rowValueOf = (row: Record<string, unknown> | undefined) => (fieldCode: string) => row?.[fieldKeyOfCode(fieldCode)];

export function FieldRuleNote(props: {code: string; value: unknown; valueOf?: (fieldCode: string) => unknown}) {
  const {code, value} = props;
  // only a valueOf the caller passed: reading it from props unchecked would give Object.prototype.valueOf when it is left out
  const valueOf = Object.hasOwn(props, 'valueOf') ? props.valueOf : undefined;
  const rules = rulesOf(useAttachedRules(), code);
  const saveRuleMsg = useSaveRuleError(code);
  const others = otherValuesKey(rules, valueOf);
  const latest = useRef({value, others});
  latest.current = {value, others};
  // the value and the other fields at the first click or focus on the page after this field appeared: the data has loaded by then
  const [opened, setOpened] = useState<{value: unknown; others: string} | null>(null);
  useEffect(() => {
    const take = () => {
      setOpened(o => o ?? latest.current);
      stop();
    };
    const stop = () => {
      document.removeEventListener('pointerdown', take, true);
      document.removeEventListener('focusin', take, true);
    };
    document.addEventListener('pointerdown', take, true);
    document.addEventListener('focusin', take, true);
    return stop;
  }, []);
  if (!rules.length) return null;
  const type = ruleValueType(code);
  const changed = !!opened && (readRuleValue(type, value) !== readRuleValue(type, opened.value) || others !== opened.others);
  const error = changed
    ? fieldRuleError(code, rules, value, valueOf)
    : saveRuleMsg
      ? !rules.some(r => isListOperator(r.operatorCode))
        ? fieldRuleError(code, rules, value, valueOf)
        : saveRuleMsg
      : '';
  return error ? (
    <small className="input-validation-error" role="alert" title={error}>
      {error}
    </small>
  ) : null;
}
