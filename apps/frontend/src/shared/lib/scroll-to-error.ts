import type {AttachedRule} from '@liugong/shared';

export interface ParsedBusinessRuleError {
  code: string;
  sectionCode: string;
  message: string;
  /** The row the message is about ("bank 2", "deed 19"); '' when the field has one input on the form. */
  item: string;
}

/**
 * Matches server-returned business rule refusal lines ("Business rule: <Label> (<Section>, <row>): <Message>", or "<Label>: <Message>" for a new customer)
 * back to their attached rule metadata (formFieldCode & sectionCode).
 */
export function parseBusinessRuleErrors(saveError: string, rules: AttachedRule[]): ParsedBusinessRuleError[] {
  if (!saveError || !rules.length) return [];
  const rawParts: string[] = [];
  for (const line of saveError.split('\n')) {
    const clean = line.trim().replace(/^Business rule:\s*/i, '');
    if (!clean) continue;
    const multiPrefix = clean.match(/^\d+\s+values break a business rule:\s*(.+)$/i);
    if (multiPrefix) {
      for (const part of multiPrefix[1].split('; ')) {
        if (part.trim()) rawParts.push(part.trim());
      }
    } else {
      rawParts.push(clean);
    }
  }
  const found: ParsedBusinessRuleError[] = [];
  const seen = new Set<string>();
  for (const part of rawParts) {
    const before = found.length;
    for (const r of rules) {
      if (seen.has(r.formFieldCode)) continue;
      const head = r.label || r.formFieldCode;
      const sec = r.sectionName || '';
      if (sec) {
        if (!part.startsWith(`${head} (${sec}`)) continue;
        const sep = part.indexOf(': ', head.length + sec.length + 2);
        if (sep < 0) continue;
        seen.add(r.formFieldCode);
        const item = part.slice(head.length + 2 + sec.length, sep).replace(/^, /, '').replace(/\)$/, '');
        found.push({code: r.formFieldCode, sectionCode: r.sectionCode, message: part.slice(sep + 2).trim(), item});
        break;
      }
    }
    if (found.length > before) continue;
    // without a section: the label alone
    const r = rules.find(x => !seen.has(x.formFieldCode) && part.startsWith(`${x.label || x.formFieldCode}: `));
    if (!r) continue;
    seen.add(r.formFieldCode);
    found.push({code: r.formFieldCode, sectionCode: r.sectionCode, message: part.slice((r.label || r.formFieldCode).length + 2).trim(), item: ''});
  }
  return found;
}

const visibleFields = (code: string) =>
  [...document.querySelectorAll<HTMLElement>(`[data-field="${CSS.escape(code)}"]`)].filter(el => el.offsetParent !== null);
/** A red message is shown at this field: inside it or next to it. */
const hasMessage = (el: HTMLElement) =>
  [el, el.closest('label, .field-group'), el.parentElement].some(box =>
    [...(box?.querySelectorAll<HTMLElement>('.input-validation-error') ?? [])].some(m => m.offsetParent !== null),
  );

/**
 * After a refused save: bring the message into view. The field whose red message (.input-validation-error) appears in the save error
 * comes first (or a visible [data-field] matching `fieldCodes`), so the user sees the field and its message together and the cursor goes into it;
 * otherwise the fallback (the save banner). A red message that the save error does not mention (an older one elsewhere on the page) is skipped.
 */
export function scrollToSaveError(saveError: string, fallback?: HTMLElement | null, fieldCodes?: string[]) {
  if (!saveError) return;
  window.requestAnimationFrame(() => {
    const byFieldCode = fieldCodes?.length
      ? // the row that shows the message, not just the first row of the list
        fieldCodes.map(c => visibleFields(c).find(hasMessage)).find(Boolean) || fieldCodes.map(c => visibleFields(c)[0]).find(Boolean)
      : null;
    const messages = [...document.querySelectorAll<HTMLElement>('.input-validation-error')];
    const target = messages.find(m => {
      const text = m.textContent?.trim();
      return !!text && m.offsetParent !== null && saveError.includes(text);
    });
    const node = byFieldCode || target;
    if (!node) {
      fallback?.scrollIntoView({behavior: 'smooth', block: 'center'});
      return;
    }
    const field = node.closest<HTMLElement>('label, [data-field], .field-group') || node;
    field.scrollIntoView({behavior: 'smooth', block: 'center'});
    const control = field.matches('input, textarea, select')
      ? field
      : field.querySelector<HTMLElement>(
          'input:not([disabled]):not([readonly]), textarea:not([disabled]), select:not([disabled]), button.crm-clearable-select:not([disabled])',
        );
    control?.focus({preventScroll: true});
  });
}

/** True when the user can read why the save was refused at the fields: every field the error names shows a message, or the error has no field but its text is shown. */
export function saveErrorHasField(saveError: string, fieldCodes: string[]): boolean {
  return saveErrorShownAtFields(saveError) || (fieldCodes.length > 0 && fieldCodes.every(c => visibleFields(c).some(hasMessage)));
}

/**
 * True when every line of a refused save's error is already shown as a red message under a field on the page: the save error then
 * needs no banner of its own (the page goes to that field instead).
 */
export function saveErrorShownAtFields(saveError: string): boolean {
  if (!saveError) return false;
  const shown = [...document.querySelectorAll<HTMLElement>('.input-validation-error')]
    .filter(m => m.offsetParent !== null)
    .map(m => m.textContent?.trim() || '')
    .filter(Boolean);
  if (!shown.length) return false;
  return saveError
    .split(/\n|; /)
    .map(line => line.trim())
    .filter(Boolean)
    .every(line => /^\d+ values break a business rule:?$/.test(line) || shown.some(text => line.includes(text)));
}
