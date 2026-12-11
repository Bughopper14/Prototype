/**
 * The business rule message under an input that is not a FieldCell (Master Data > Business Rules). It shows once the value differs from
 * the one the input opened with, so a value saved earlier under an older rule never shows a message; the server refuses the same values on save.
 * `code` is the field code (crm_master_form_fields.code, form.section.field).
 */
import {rulesOf, useAttachedRules} from '@/shared/master-data';
import {fieldRuleError, readRuleValue, ruleValueType} from '@liugong/shared';
import {useRef} from 'react';

export function FieldRuleNote({code, value}: {code: string; value: unknown}) {
  const rules = rulesOf(useAttachedRules(), code);
  const opened = useRef(value);
  if (!rules.length) return null;
  const type = ruleValueType(code);
  if (readRuleValue(type, value) === readRuleValue(type, opened.current)) return null;
  const error = fieldRuleError(code, rules, value);
  return error ? (
    <small className="input-validation-error" role="alert" title={error}>
      {error}
    </small>
  ) : null;
}
