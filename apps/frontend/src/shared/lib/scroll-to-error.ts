import type {AttachedRule} from '@liugong/shared';

export interface ParsedBusinessRuleError {
  code: string;
  sectionCode: string;
  message: string;
}

/**
 * Matches server-returned business rule refusal lines ("Business rule: <Label> (<Section>): <Message>")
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
    for (const r of rules) {
      if (seen.has(r.formFieldCode)) continue;
      const head = r.label || r.formFieldCode;
      const sec = r.sectionName || '';
      if (sec) {
        if (!part.startsWith(`${head} (${sec}`)) continue;
        const sep = part.indexOf(': ', head.length + sec.length + 2);
        if (sep < 0) continue;
        seen.add(r.formFieldCode);
        found.push({code: r.formFieldCode, sectionCode: r.sectionCode, message: part.slice(sep + 2).trim()});
        break;
      } else {
        if (!part.startsWith(`${head}: `)) continue;
        seen.add(r.formFieldCode);
        found.push({code: r.formFieldCode, sectionCode: r.sectionCode, message: part.slice(head.length + 2).trim()});
        break;
      }
    }
  }
  return found;
}

/**
 * After a refused save: bring the message into view. The field whose red message (.input-validation-error) appears in the save error
 * comes first (or a visible [data-field] matching `fieldCodes`), so the user sees the field and its message together and the cursor goes into it;
 * otherwise the fallback (the save banner). A red message that the save error does not mention (an older one elsewhere on the page) is skipped.
 */
export function scrollToSaveError(saveError: string, fallback?: HTMLElement | null, fieldCodes?: string[]) {
  if (!saveError) return;
  window.requestAnimationFrame(() => {
    const byFieldCode = fieldCodes?.length
      ? fieldCodes
          .map(c => document.querySelector<HTMLElement>(`[data-field="${CSS.escape(c)}"]`))
          .find((el): el is HTMLElement => !!el && el.offsetParent !== null)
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
