/** The red asterisk of a field that the workflow's mandatory rules ask for. `code` is the field code (crm_master_form_fields.code, form.section.field). */
import type {CSSProperties} from 'react';
import {isFieldMandatory, useMandatoryRules} from '@/shared/master-data';

/** The asterisk itself, shared by every screen that marks required fields . */
export function RequiredAsterisk({style}: {style?: CSSProperties}) {
  return (
    <span className="field-required" aria-label="Required" style={{color: '#ef4444', fontWeight: 700, marginLeft: 4, ...style}}>
      *
    </span>
  );
}

export function RequiredStar({code}: {code: string}) {
  const rules = useMandatoryRules();
  if (!isFieldMandatory(rules, code)) return null;
  return <RequiredAsterisk />;
}
