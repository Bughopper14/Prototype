/** Builds the rows of the Pre-analysis comparison (differences, noted differences and matches) and the section metadata, the way fap-comparison-rows does for the FAP. */

export type PaSectionDef = {
  /** '1' to '7': the section number the server writes on each row. */
  id: string;
  /** Short name (section filter, "Next section"). */
  shortLabel: string;
  /** Pill of the side-by-side view. */
  pillLabel: string;
  /** Heading of the section in the comparison table. */
  title: string;
};

export const PA_SECTIONS: PaSectionDef[] = [
  {id: '1', shortLabel: 'General', pillLabel: '1 General', title: 'General information'},
  {id: '2', shortLabel: 'Project', pillLabel: '2 Project', title: 'Project information'},
  {id: '3', shortLabel: 'Customer', pillLabel: '3 Customer', title: 'Customer & group background'},
  {id: '4', shortLabel: 'Equipment', pillLabel: '4 Equipment', title: 'Equipment possibility of success'},
  {id: '5', shortLabel: 'Delivery', pillLabel: '5 Delivery', title: 'Unit delivery status & QA check'},
  {id: '6', shortLabel: 'Dealer / LMI', pillLabel: '6 Dealer / LMI', title: 'Cross-check with dealer / LMI'},
  {id: '7', shortLabel: 'Assessment', pillLabel: '7 Assessment', title: 'Preliminary assessment'},
];

/** match: same on both documents; noted: a difference a closed review kept; different: open difference (the detail says how). */
export type PaStatus = 'match' | 'noted' | 'different';
export type PaDetail = 'MISSING' | 'EXTRA' | 'NOT_READ' | null;

export type PaRow = {
  field: string;
  label: string;
  sectionId: string;
  sectionLabel: string;
  systemValue: string;
  ocrValue: string;
  status: PaStatus;
  detail: PaDetail;
  /** The server's own sub-section name, when it sends one. */
  subSection?: string;
  /** Text found on the signed document that the system form has no field for (`extra-N`): nothing to outline on the system document. */
  noSystemField: boolean;
};

/** A row for text with no field in the system form. */
export const isExtraKey = (field: string) => /^extra-\d+$/.test(field);

export const PA_STATUS_TEXT: Record<PaStatus, string> = {match: 'Match', noted: 'Noted', different: 'Different'};

/** What a row says in the status column and in the focus bar. */
export function paStatusText(row: Pick<PaRow, 'status' | 'detail'>): string {
  if (row.status !== 'different') return PA_STATUS_TEXT[row.status];
  return row.detail === 'MISSING' ? 'Missing on document' : row.detail === 'EXTRA' ? 'Extra on document' : row.detail === 'NOT_READ' ? 'Not read' : 'Different';
}

const toText = (v: any): string => {
  if (v === undefined || v === null || typeof v === 'object') return '';
  // rich text fields (project owner and others) come as HTML: the table shows their text
  const s = (/<[a-z/][^>]*>/i.test(String(v)) ? String(v).replace(/<br\s*\/?>|<\/(p|div|li)>/gi, ' ').replace(/<[^>]*>/g, '').replace(/&nbsp;/gi, ' ').replace(/&amp;/gi, '&') : String(v)).replace(/\s+/g, ' ').trim();
  return s === '-' || s === '—' ? '' : s;
};

export function paSection(id: string | number | undefined): PaSectionDef {
  return PA_SECTIONS.find(s => s.id === String(id)) || PA_SECTIONS[0];
}

const cap = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);
const afterComma = (label: string) => cap(label.replace(/^[^,]*,\s*/, ''));

/**
 * The sub-section of a row inside its section (Milestone 3, Unit 2, SLIK 1, Signatory 2 ...) and the short name of the field inside it. A row of the
 * main field list has no sub-section. The server's own sub-section name wins; without one it is read from the key of the field (`milestones-2-year` -> "Milestone 3").
 */
export function paSubsectionOf(row: Pick<PaRow, 'field' | 'label' | 'subSection'>): {group: string; short: string} {
  const derived = derivedSubsection(row);
  return {group: row.subSection || derived.group, short: derived.short};
}

function derivedSubsection(row: Pick<PaRow, 'field' | 'label' | 'subSection'>): {group: string; short: string} {
  const {field: f, label: l} = row;
  let m = f.match(/^milestones-(\d+)-(year|text)$/);
  if (m) return {group: `Milestone ${Number(m[1]) + 1}`, short: m[2] === 'year' ? 'Year' : 'Milestone'};
  m = f.match(/^unitComposition-(\d+)-(category|brand|qty)$/);
  if (m) return {group: `Unit ${Number(m[1]) + 1}`, short: {category: 'Asset category', brand: 'Brand', qty: 'Qty'}[m[2]]!};
  if (f === 'unitComposition-total') return {group: 'Unit composition', short: 'Total'};
  m = f.match(/^(currentProjects|historyProjects|investmentProjectPlans)-\d+-(head|\d+)$/);
  if (m) {
    const group = {currentProjects: 'Existing projects', historyProjects: 'History projects', investmentProjectPlans: 'New projects'}[m[1] as string]!;
    return {group, short: afterComma(l).replace(/^([A-Z]\d+)$/, 'Project $1')};
  }
  m = f.match(/^slik-(\d+)-/);
  if (m) return {group: `SLIK ${Number(m[1]) + 1}`, short: afterComma(l)};
  m = f.match(/^signatory-(\d+)-/);
  if (m) return {group: `Signatory ${Number(m[1]) + 1}`, short: afterComma(l)};
  m = f.match(/^competitionTable-(\d+)-/);
  if (m) return {group: `Competitor ${Number(m[1]) + 1}`, short: afterComma(l)};
  if (/^uboInfo-\d+-/.test(f)) return {group: 'UBO', short: l};
  if (/^suggestions-\d+$/.test(f)) return {group: 'Suggestions', short: l};
  if (/^investmentPlan-\d+$/.test(f)) return {group: 'Investment plan', short: afterComma(l).replace(/^Investment plan: /i, '')};
  return {group: row.subSection || '', short: l};
}

/**
 * The rows of a comparison: every difference (open ones, then the noted ones a closed review kept) and every match, in the order of the printed
 * document (the key order of `systemValues`, then `documentValues`, which the server writes in print order), grouped by section.
 */
export function buildPaRows(comparison: any): PaRow[] {
  if (!comparison) return [];
  const order = new Map<string, number>();
  for (const src of [comparison.systemValues, comparison.documentValues]) {
    if (src && typeof src === 'object') for (const k of Object.keys(src)) if (!order.has(k)) order.set(k, order.size);
  }
  const rows: PaRow[] = [];
  const seen = new Set<string>();
  const push = (d: any, status: PaStatus) => {
    if (!d?.field || seen.has(d.field)) return;
    seen.add(d.field);
    const sec = paSection(d.section);
    const detail: PaDetail = d.statusDetail === 'MISSING' || d.statusDetail === 'EXTRA' || d.statusDetail === 'NOT_READ' ? d.statusDetail : null;
    rows.push({
      field: d.field,
      label: d.label || d.field,
      sectionId: sec.id,
      sectionLabel: sec.shortLabel,
      systemValue: toText(d.oldValue),
      ocrValue: toText(d.newValue),
      status,
      detail: status === 'match' ? null : detail,
      subSection: d.subSection || undefined,
      noSystemField: isExtraKey(d.field),
    });
  };
  for (const d of comparison.diffs || []) push(d, d.noted ? 'noted' : 'different');
  for (const d of comparison.notedDiffs || []) push(d, 'noted');
  for (const d of comparison.matched || []) push(d, 'match');
  const at = (r: PaRow) => order.get(r.field) ?? Number.MAX_SAFE_INTEGER;
  const index = new Map(rows.map((r, i) => [r.field, i]));
  return rows.sort((a, b) => Number(a.sectionId) - Number(b.sectionId) || at(a) - at(b) || index.get(a.field)! - index.get(b.field)!);
}
