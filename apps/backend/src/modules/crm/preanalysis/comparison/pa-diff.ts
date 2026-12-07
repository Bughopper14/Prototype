/**
 * The rows of the Pre-analysis comparison: for every printed piece of the document the status "Match", "Different", "Not read", "Missing" or "Extra",
 * worked out from the letter level alignment of the signed document with the frozen form (see align-document.ts and letter-diff.ts).
 *
 * The limits are constants of this file only (plan 2026-12-04, PA-D9: provisional, they can change without a redesign).
 */
import type {DocSection, DocPiece} from './pa-doc-fields';
import type {DocumentAlignment} from './align-document';
import type {PieceResult} from './letter-diff';

/** Free text counts as the same from this share of equal letters (numbers and dates inside it must still be equal). */
export const RICH_SIMILARITY = 0.9;
/** A piece read with a lower mean confidence is "Not read": never a match and never a made-up difference. */
export const NOT_READ_CONFIDENCE = 0.6;
/** A text of at most this many letters is a short field: it must be read exactly. A longer one follows the free text rule. */
export const SHORT_FIELD_LETTERS = 40;

export type PaStatusDetail = 'MISSING' | 'EXTRA' | 'NOT_READ' | null;

export type PaRow = {
  field: string;
  label: string;
  /** the document section ('1' to '7') */
  section: string;
  subSection?: string;
  /** what the system (the frozen form) says */
  oldValue: string;
  /** what the signed document says */
  newValue: string;
  matched: boolean;
  /** 0..1, the share of equal letters */
  similarity: number;
  statusDetail: PaStatusDetail;
  kind: DocPiece['kind'];
};

const LIST_NAMES: Record<string, string> = {
  currentProjects: 'Existing Project',
  historyProjects: 'History Project',
  investmentProjectPlans: 'New Project',
  uboInfo: 'UBO',
  milestones: 'Milestone',
  unitComposition: 'Unit',
  competitionTable: 'Competitor',
  suggestions: 'Suggestion',
  investmentPlan: 'Investment Plan',
  signatory: 'Signatory',
};

/** The sub heading of a row: the list it belongs to and the number of its entry ("Milestone 3", "SLIK 2", "Signatory 1"), or undefined for a single field. */
export function subSectionOf(piece: DocPiece): string | undefined {
  const slik = /^slik-(\d+)-/.exec(piece.key);
  if (slik) return `SLIK ${Number(slik[1]) + 1}`;
  const hit = /^([A-Za-z]+)-(\d+)(?:-|$)/.exec(piece.key);
  if (hit && LIST_NAMES[hit[1]]) {
    const n = Number(hit[2]) + 1;
    // a project list is shown by its head project letter and project number, as the document does
    if (/^(currentProjects|historyProjects|investmentProjectPlans)$/.test(hit[1])) return `${LIST_NAMES[hit[1]]} ${String.fromCharCode(64 + n)}`;
    if (hit[1] === 'investmentPlan') return LIST_NAMES[hit[1]];
    return `${LIST_NAMES[hit[1]]} ${n}`;
  }
  if (piece.group === 'assessment') return 'Assessment';
  return undefined;
}

const digitGroups = (s: string) => (s.match(/\d+/g) || []).sort().join(',');

/** The words that a printed table repeats on every page or glues to a value: an "extra" that is made only of these is not a difference. */
const HEADER_WORDS = new Set(
  'year milestone row labels sum of plafon interest rate aspect assessment notes asset category brand qty finco effective purpose recommendation signature stamp date no'.split(' '),
);
const onlyHeaderWords = (text: string) => {
  const words = text.toLowerCase().replace(/[^\p{L}\p{N}\s]+/gu, ' ').split(/\s+/).filter(Boolean);
  return words.length > 0 && words.every(w => HEADER_WORDS.has(w));
};

/** Is a piece the same as its reading? `r` is its alignment. */
function same(piece: DocPiece, r: PieceResult): boolean {
  if (piece.kind === 'rich' || (piece.kind === 'text' && r.total > SHORT_FIELD_LETTERS)) return r.similarity >= RICH_SIMILARITY && digitGroups(piece.text) === digitGroups(r.found);
  // dates, numbers, ticks and short texts: exact
  return r.similarity >= 0.999;
}

export function computePaRows(sections: DocSection[], alignment: DocumentAlignment): PaRow[] {
  const result = new Map(alignment.pieces.map(p => [p.key, p]));
  const rows: PaRow[] = [];
  const sectionOf = new Map<string, string>();
  for (const section of sections) {
    for (const piece of section.pieces) {
      sectionOf.set(piece.key, section.id);
      if (piece.printedLabel || piece.kind === 'image' || piece.kind === 'fixed') continue;
      const r = result.get(piece.key);
      if (!r) continue;
      const row = {field: piece.key, label: piece.label, section: section.id, subSection: subSectionOf(piece), oldValue: piece.text, kind: piece.kind};
      // empty on the system side: only text on the document that belongs to it is a difference
      if (!r.total) {
        if (r.assigned > 0) rows.push({...row, newValue: r.found, matched: false, similarity: 0, statusDetail: 'EXTRA'});
        continue;
      }
      // the search was given up for this piece (too much work for a bad scan): it is not read, never a made-up difference
      if (r.skipped || (r.confidence !== null && r.confidence < NOT_READ_CONFIDENCE)) {
        rows.push({...row, newValue: r.found, matched: false, similarity: r.similarity, statusDetail: 'NOT_READ'});
        continue;
      }
      if (!r.matched && !r.tokens.length) {
        rows.push({...row, newValue: '', matched: false, similarity: 0, statusDetail: 'MISSING'});
        continue;
      }
      const ok = same(piece, r);
      // a match that is not letter for letter shows what the document says; an exact one shows the system value on both sides
      rows.push({...row, newValue: ok && r.similarity >= 0.999 ? piece.text : r.found, matched: ok, similarity: r.similarity, statusDetail: null});
    }
  }
  let n = 0;
  for (const e of alignment.extras) {
    if (e.letters < 3 || onlyHeaderWords(e.text)) continue;
    n++;
    rows.push({
      field: `extra-${n}`,
      label: 'Text on the document that is not in the system',
      section: (e.after && sectionOf.get(e.after)) || sections[0]?.id || '1',
      oldValue: '',
      newValue: e.text,
      matched: false,
      similarity: 0,
      statusDetail: 'EXTRA',
      kind: 'rich',
    });
  }
  return rows;
}
