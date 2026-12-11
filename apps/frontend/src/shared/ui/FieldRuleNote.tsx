/**
 * The business rule message under an input that is not a FieldCell (Master Data > Business Rules). It shows once the value differs from
 * the one the input opened with, so a value saved earlier under an older rule never shows a message; the server refuses the same values on save.
 * `code` is the field code (crm_master_form_fields.code, form.section.field).
 */
import {otherValuesKey, rulesOf, useAttachedRules} from '@/shared/master-data';
import {fieldRuleError, readRuleValue, ruleValueType} from '@liugong/shared';
import {useRef} from 'react';

import {fieldKeyOfCode} from '@liugong/shared';

/** The value of another field of the same row (by its field code), for rules that read other fields. */
export const rowValueOf = (row: Record<string, unknown> | undefined) => (fieldCode: string) => row?.[fieldKeyOfCode(fieldCode)];

export function FieldRuleNote({code, value, valueOf}: {code: string; value: unknown; valueOf?: (fieldCode: string) => unknown}) {
  const rules = rulesOf(useAttachedRules(), code);
  const opened = useRef(value);
  const openedOthers = useRef<string | null>(null);
  if (!rules.length) return null;
  const type = ruleValueType(code);
  const others = otherValuesKey(rules, valueOf);
  if (openedOthers.current === null) openedOthers.current = others;
  if (readRuleValue(type, value) === readRuleValue(type, opened.current) && others === openedOthers.current) return null;
  const error = fieldRuleError(code, rules, value, valueOf);
  return error ? (
    <small className="input-validation-error" role="alert" title={error}>
      {error}
    </small>
  ) : null;
}
