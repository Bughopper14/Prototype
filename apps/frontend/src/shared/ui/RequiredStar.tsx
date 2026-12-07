/** The red asterisk of a field that the workflow's mandatory rules ask for. `section` is the code of its master form section (FORM_SECTION). */
import type {CSSProperties} from 'react';
import {isFieldMandatory, useMandatoryRules} from '@/shared/master-data';

/** The asterisk itself, shared by every screen that marks required fields (the FAP form looks the rule up by section, the Pre-Analysis form by form). */
export function RequiredAsterisk({style}: {style?: CSSProperties}) {
  return (
    <span className="field-required" aria-label="Required" style={{color: '#ef4444', fontWeight: 700, marginLeft: 4, ...style}}>
      *
    </span>
  );
}

export function RequiredStar({field, section}: {field: string; section: string}) {
  const rules = useMandatoryRules();
  if (!isFieldMandatory(rules, section, field)) return null;
  return <RequiredAsterisk />;
}
