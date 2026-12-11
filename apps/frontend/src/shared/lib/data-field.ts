/**
 * The data-field attribute of a form input is its field code (crm_master_form_fields.code, form.section.field). A part of a form that has
 * no code of its own (a card, a table row, a computed total) keeps a plain screen name there.
 */
import {fieldKeyOfCode} from '@liugong/shared';

/** True for a field code (it has the form.section.field dots), false for a screen name. */
export const isFieldCode = (value: string) => value.includes('.');

/** The name the preview sync works with: the saved-data key of a field code, or the screen name itself. */
export function keyOfDataField(value: string | null | undefined): string {
  if (!value) return '';
  return isFieldCode(value) ? fieldKeyOfCode(value) : value;
}

/** First element under `root` whose data-field is `name` itself or a code whose name (by `nameOf`) is `name`. */
export function findDataField(
  root: ParentNode | null | undefined,
  name: string,
  nameOf: (dataField: string) => string = keyOfDataField,
): HTMLElement | null {
  if (!root || !name) return null;
  return (
    root.querySelector<HTMLElement>(`[data-field="${CSS.escape(name)}"]`) ||
    [...root.querySelectorAll<HTMLElement>('[data-field]')].find(el => nameOf(el.getAttribute('data-field') || '') === name) ||
    null
  );
}

/** The element found first on the page (an ancestor before what it holds), as one selector list would pick it. */
export function firstOnPage(...elements: (HTMLElement | null | undefined)[]): HTMLElement | null {
  const found = elements.filter((el): el is HTMLElement => !!el);
  return found.sort((a, b) => (a === b ? 0 : a.compareDocumentPosition(b) & Node.DOCUMENT_POSITION_FOLLOWING ? -1 : 1))[0] ?? null;
}

/** A form element by the name the preview sync uses: its id (`${idPrefix}name`), its name attribute, or its data-field. */
export function findFormElement(name: string, idPrefix: string, nameOf?: (dataField: string) => string): HTMLElement | null {
  if (!name) return null;
  return firstOnPage(
    document.querySelector<HTMLElement>(`#${CSS.escape(idPrefix + name)}, [name="${CSS.escape(name)}"]`),
    findDataField(document, name, nameOf),
  );
}
