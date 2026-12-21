/** Groups the rows of a list (every milestone, every lender ...) into one item per label. Kept free of path aliases so a plain test can load it. */
import {PA_LISTS, PA_SIGN_OFF_LABEL, isPaSignatoryExtraLabel} from '@liugong/shared';
import type {PaRow} from './pa-comparison-rows';

const isExtra = (field: string) => /^extra-\d+(@.+)?$/.test(field);

/** The list a field belongs to (a piece of an entry, or a text only the signed document has behind a list), or null for a single field. */
export function paListOf(row: Pick<PaRow, 'field' | 'label'>): string | null {
  const anchor = /^extra-\d+@(.+)$/.exec(row.field)?.[1] ?? null;
  // text behind the sign-off block ("Propose by ...", a fourth box) has no list key of its own
  if (isExtra(row.field) && (row.label === PA_SIGN_OFF_LABEL || isPaSignatoryExtraLabel(row.label))) return 'signatory';
  const key = isExtra(row.field) ? anchor : row.field;
  if (!key) return null;
  return PA_LISTS.find(l => l.test.test(key))?.key ?? null;
}

/** A unit table whose quantities are all 0 prints "TOTAL 0" (without a quantity only "TOTAL"): shown as an empty value, like any other empty field. */
const unitText = (list: string, text: string) => (list === 'unitComposition' && /^TOTAL\s*0$/i.test(text) ? '' : text);

/**
 * One item per label for the table, the focus list and the counts: the rows of a list (every milestone, every lender ...) run together as one
 * paragraph. The system value joins the entries the system has, the signed value what the document says for them (and the text only it has).
 * The item is a difference when any entry is, and is placed where its first entry is.
 */
export function groupPaRows(rows: PaRow[]): PaRow[] {
  const out: PaRow[] = [];
  const at = new Map<string, PaRow>();
  const join = (list: PaRow[], pick: (r: PaRow) => string) => list.map(r => pick(r).replace(/\s*\n\s*/g, ' ').trim()).filter(Boolean).join(' ');
  for (const row of rows) {
    const list = paListOf(row);
    if (!list) {
      out.push(row);
      continue;
    }
    let item = at.get(list);
    if (!item) {
      item = {...row, field: list, label: PA_LISTS.find(l => l.key === list)!.label, subSection: undefined, members: []};
      at.set(list, item);
      out.push(item);
    }
    item.members!.push(row);
  }
  for (const [list, item] of at) {
    const members = item.members!;
    const own = members.filter(m => !m.noSystemField);
    const open = members.filter(m => m.status !== 'match');
    item.systemValue = unitText(list, join(own, m => m.systemValue));
    item.ocrValue = unitText(list, join(members, m => m.ocrValue));
    item.noSystemField = own.length === 0;
    item.status = open.some(m => m.status === 'different') ? 'different' : open.length ? 'noted' : 'match';
    const real = open.filter(m => m.detail !== 'NOT_READ');
    if (!open.length) item.detail = null;
    else if (!real.length) item.detail = 'NOT_READ';
    else if (!item.systemValue) item.detail = 'EXTRA';
    else if (!item.ocrValue) item.detail = 'MISSING';
    else item.detail = null;
  }
  return out;
}
