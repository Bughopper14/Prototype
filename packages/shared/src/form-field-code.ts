/**
 * A form field is known by its code (crm_master_form_fields.code): form.section.field, e.g.
 * FAP-FORM.REGISTRATION-OFFICE-COMPANY-DOMICILE.EMAIL. The screens name every input by this code (data-field, required star, rule message),
 * and the section's reader saves and reads the value under the field part in camelCase (EMAIL -> email). A new field is one master row and
 * one input with its code; nothing else lists the fields.
 *
 * Document Requirements: the field part is the code of the master document item (FAP-FORM.DOCUMENT-REQUIREMENTS.COMPANY-PROFILE), and its
 * tick is saved under that document code.
 */
import {FORM, FORM_SECTION} from './form-rules';

/** The three parts of a field code. */
export function splitFieldCode(code: string): {formCode: string; sectionCode: string; part: string} {
  const [formCode = '', sectionCode = '', part = ''] = code.split('.');
  return {formCode, sectionCode, part};
}

/** The field part of a code (FAP-FORM.REGISTRATION-OFFICE-COMPANY-DOMICILE.EMAIL -> EMAIL). */
export const fieldPartOfCode = (code: string) => splitFieldCode(code).part;

/** The key a field's value is saved under: the field part in camelCase (EMAIL -> email, LATEST-DEED-NO -> latestDeedNo). */
export const fieldKeyOfCode = (code: string) =>
  fieldPartOfCode(code)
    .toLowerCase()
    .replace(/-([a-z0-9])/g, (_, c: string) => c.toUpperCase());

/** The form of a section, from the start of its FORM_SECTION name (FAP_ -> FAP-FORM, PA_ -> PRE-ANALYSIS-FORM). */
export function formOfSection(sectionCode: string): string {
  const name = Object.entries(FORM_SECTION).find(([, code]) => code === sectionCode)?.[0] ?? '';
  return FORM[name.slice(0, name.indexOf('_')) as keyof typeof FORM] ?? '';
}

/** The code of a field from its section and the key its value is saved under (the reverse of fieldKeyOfCode), for field lists keyed by key. */
export const fieldCodeOf = (sectionCode: string, key: string) =>
  `${formOfSection(sectionCode)}.${sectionCode}.${key.replace(/([a-z0-9])([A-Z])/g, '$1-$2').toUpperCase()}`;
