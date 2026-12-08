/** Finds the element of the Pre-analysis document that shows a field of the comparison (the field keys of the backend: `milestones-2-year`, `slik-0-lender-1-name` ...). */

/** Element ids to try, most specific first. The list previews carry an id per row where they print one; otherwise the id of the whole list is used. */
export function previewCellIds(key: string): string[] {
  const cell = (k: string) => `preana-preview-cell-${k}`;
  const sig = key.match(/^signatory-(\d+)-(role|stamp|name|position|date)$/);
  if (sig) {
    const n = Number(sig[1]);
    const info = n === 0 ? 'proposedBy' : n === 1 ? 'reviewedBy' : n === 2 ? 'approvedBy' : `signatory-${n}`;
    const byPart: Record<string, string> = {
      role: cell(`sign-head-${n}`),
      stamp: cell(`sign-${n}`),
      name: cell(info),
      position: cell(info),
      date: `preana-preview-sig-date-${n}`,
    };
    return [byPart[sig[2]], cell(info)];
  }
  const out = [cell(key)];
  // a printed label or a table header (`currentProjects:label`, `milestones:head`): the field it belongs to
  const base = /^(.+):(?:label|head)$/.exec(key)?.[1];
  if (base) out.push(cell(base === 'competition' ? 'competitionTable' : base));
  if (key === 'goodProjectNote') out.push(cell('goodProject'));
  if (key === 'goodCustomerNote') out.push(cell('goodCustomer'));
  // UBO information switched off prints no row of its own: its place is under the company background
  if (key === 'uboInformation') out.push(cell('companyBackground'));
  // the list first: `slik-0-lender-1-name` -> `slik-0-lender-1` -> `slik-0-lender` -> `slik-0`
  let k = key;
  while (/-[^-]+$/.test(k)) {
    k = k.replace(/-[^-]+$/, '');
    out.push(cell(k));
  }
  return out;
}

/** The first element of `root` that shows the field. */
export function findPreviewCell(root: ParentNode, key: string): HTMLElement | null {
  for (const id of previewCellIds(key)) {
    const el = root.querySelector<HTMLElement>(`#${CSS.escape(id)}`);
    if (el) return el;
  }
  return null;
}
