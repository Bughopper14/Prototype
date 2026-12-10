/**
 * The business rule message under an input that is not a FieldCell (Master Data > Business Rules). It shows once the value differs from
 * the one the input opened with, so a value saved earlier under an older rule never shows a message; the server refuses the same values on save.
 * `fieldKey` is the master field key (crm_master_form_fields.field_key), e.g. ifRate for the interest rate of the Installment Financing terms.
 */
import {rulesOf, useAttachedRules} from '@/shared/master-data';
import {fieldRuleError, readRuleValue, ruleValueType} from '@liugong/shared';
import {useRef} from 'react';

export function FieldRuleNote({
  sectionCode,
  formCode,
  fieldKey,
  value,
}: {
  sectionCode?: string;
  formCode?: string;
  fieldKey: string;
  value: unknown;
}) {
  const rules = rulesOf(useAttachedRules(), {sectionCode, formCode}, fieldKey).filter(
    r => r.fieldKey === fieldKey,
  );
  const opened = useRef(value);
  if (!rules.length) return null;
  const type = ruleValueType(fieldKey);
  if (readRuleValue(type, value) === readRuleValue(type, opened.current)) return null;
  const error = fieldRuleError(fieldKey, rules, value);
  return error ? (
    <small className="input-validation-error" role="alert" title={error}>
      {error}
    </small>
  ) : null;
}
