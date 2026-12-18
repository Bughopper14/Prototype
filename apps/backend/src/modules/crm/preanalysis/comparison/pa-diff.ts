/**
 * The rows of the Pre-analysis comparison: for every printed piece of the document the status "Match", "Different", "Not read", "Missing" or "Extra",
 * worked out from the letter level alignment of the signed document with the frozen form (see align-document.ts and letter-diff.ts).
 *
 * The limits are constants of this file only (plan 2026-12-04, PA-D9: provisional, they can change without a redesign).
 */
import {PA_SIGN_OFF_LABEL, paSignatoryExtraLabel} from '@liugong/shared';
import {strayLabelTexts, type DocSection, type DocPiece} from './pa-doc-fields';
import type {DocumentAlignment} from './align-document';
import {isSpeck, letters, onlyHeaderWords, type PieceResult} from './letter-diff';
import {ocrCompare, slipEqual, withoutThinWords} from './ocr-equal';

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

/** The sub heading of a row: the list it belongs to and the number of its entry ("Milestone 3", "SLIK B", "Signatory 1"), or undefined for a single field. */
export function subSectionOf(piece: DocPiece): string | undefined {
  const slik = /^slik-(\d+)-/.exec(piece.key);
  if (slik) return `SLIK ${String.fromCharCode(65 + Number(slik[1]))}`;
  const hit = /^([A-Za-z]+)-(\d+)(?:-|$)/.exec(piece.key);
  if (hit && LIST_NAMES[hit[1]]) {
    // a project list is one row per head project, headed by the list alone (no letter or number)
    if (hit[1] === 'investmentPlan' || PROJECT_LISTS.has(hit[1])) return LIST_NAMES[hit[1]];
    return `${LIST_NAMES[hit[1]]} ${Number(hit[2]) + 1}`;
  }
  if (piece.group === 'assessment') return 'Assessment';
  return undefined;
}

const PROJECT_LISTS = new Set(['currentProjects', 'historyProjects', 'investmentProjectPlans']);
const PROJECT_PIECE = /^(currentProjects|historyProjects|investmentProjectPlans)-\d+$/;
const LENDER_PIECE = /^slik-(\d+)-lender-\d+$/;
/** A line that starts a head project on the document: "B. Gardu induk" (a scan can glue the letter to the name, or read it small: "c. Jalan"). */
const HEAD_LINE = /^[A-Za-z]\s?\.\s*(?=\p{L})/u;

/** Sub heading of a row the system has no field for, from its label (stored rows keep no sub heading): a project list, or the SLIK entity. */
export function projectListSubSection(label: string): string | undefined {
  // a part of a SLIK entity only the document has ("SLIK A, lender 1", "SLIK A, terms"), or such an entity as one row (an older comparison: "SLIK A")
  const slik = /^(SLIK [A-Z])(?:, .+)?$/.exec(label);
  if (slik) return slik[1];
  return [...PROJECT_LISTS].some(list => LIST_NAMES[list] === label) ? label : undefined;
}

/**
 * Text behind a project list: the lines up to the next head letter are more projects of that head, so they are part of its value; every further
 * head letter is a head project the system has not, one row each.
 */
function addToProjectList(piece: PieceResult, lines: string[], tokens: number[]): string[] {
  const heads: string[] = [];
  for (const line of lines) {
    if (HEAD_LINE.test(line)) heads.push(line);
    // the head keeps its own line, the projects under it follow on the next ones (the screen prints the head apart, as the document does)
    else if (heads.length) heads[heads.length - 1] += `\n${line}`;
    else {
      const size = letters(line).length;
      if (size < 3) continue;
      piece.found = `${piece.found} ${line}`.trim();
      piece.assigned += size;
      piece.similarity = (2 * piece.matched) / (piece.total + piece.assigned);
      piece.tokens.push(...tokens);
    }
  }
  return heads;
}

/** A line that starts an entity of the SLIK part: "B. PT ANUGERAH MINERAL:" (its letter, then its name up to a colon). */
// (a digital PDF prints "B. PIT UTARA BENGALON" as a line of its own in capitals, a scan may glue it and add a colon: "B.PITUTARABENGALON:";
// an entity without records ends in "- No Records", which a scan may read as "No RecOrds")
export const ENTITY_LINE = /^([A-Za-z])\s?\.\s*(?:[\p{Lu}\d][\p{Lu}\d\s.&,()'/-]*:?\s*$|\p{L}[^:]*:|[\p{Lu}\d][\p{Lu}\d\s.&,()'/-]*?[-–]?\s*[Nn][Oo]\s*[Rr][Ee][Cc][\p{L}]*\s*$)/u;

/** The first line of the sign-off block of the document ("Propose by", "Reviewed by :", "Approved by:", "Checked by"). */
export const SIGN_OFF_LINE = /^(propose|proposed|reviewed|approved|checked)\s*by\b/i;

const SLIK_TABLE_HEAD = /^(row\s*labels|sum\s*of\s*plafo?n|interest\s*rate)\b/i;
const SLIK_AMOUNT = /^(?:\d{1,3}(?:\.\d{3})+(?:,\d{2})?|\d{4,})$/;
const SLIK_RATE = /^\d{1,2}(?:[.,]\d+)?%?$/;
/** The SLIK terms print in a box (border and padding): their lines start this much (part of the page width) right of the notes. */
const TERMS_INDENT = 0.003;

/**
 * The parts of a SLIK entity that only the signed document has, named like the rows of an entity the system has (user, 2026-12-07: "split like
 * the others"): entity, highlight, lender 1..n, grand total, notes, terms; an entity without records: entity, remarks. `lines` are its printed
 * lines (a scan gives every table cell as a line of its own, a digital PDF a whole row), `left` where each starts on the page.
 */
export function slikEntityParts(lines: string[], left: number[] = []): [string, string][] {
  const out: [string, string][] = [];
  const all = lines.map((t, k) => ({t: t.trim(), x: left[k]})).filter(l => l.t);
  if (!all.length) return out;
  const [title, ...rest] = all;
  out.push(['entity', title.t]);
  const head = rest.findIndex(l => SLIK_TABLE_HEAD.test(l.t));
  if (head < 0) {
    const text = rest.map(l => l.t).join(' ');
    if (text) out.push([/no\s*records?/i.test(title.t) ? 'remarks' : 'highlight', text]);
    return out;
  }
  const highlight = rest.slice(0, head).map(l => l.t).join(' ');
  if (highlight) out.push(['highlight', highlight]);
  const table = rest.slice(head);
  const g = table.findIndex(l => /grand\s*total/i.test(l.t));
  const inTable = g < 0 ? table.map(l => l.t) : [...table.slice(0, g).map(l => l.t), table[g].t.replace(/grand\s*total.*$/i, '')];
  const words = inTable.join(' ').replace(/row\s*labels|sum\s*of\s*plafo?n|interest\s*rate/gi, ' ').split(/\s+/).filter(Boolean);
  let name: string[] = [];
  let k = 0;
  for (let i = 0; i < words.length; i++) {
    if (SLIK_AMOUNT.test(words[i]) && name.length) {
      const rate = SLIK_RATE.test(words[i + 1] || '') ? words[++i] : '';
      out.push([`lender ${++k}`, [name.join(' '), words[i - (rate ? 1 : 0)], rate].filter(Boolean).join(' ')]);
      name = [];
    } else name.push(words[i]);
  }
  // a lender whose amount could not be read is still a lender row; without a grand total the rest is not cut into notes and terms
  if (name.length) out.push([`lender ${++k}`, name.join(' ')]);
  if (g < 0) return out;
  const after = table.slice(g + 1).map(l => ({...l}));
  let total = table[g].t.replace(/^.*?grand\s*total/i, '').split(/\s+/).find(w => SLIK_AMOUNT.test(w)) || '';
  if (!total && after.length && SLIK_AMOUNT.test(after[0].t.split(/\s+/)[0])) {
    total = after[0].t.split(/\s+/)[0];
    after[0].t = after[0].t.split(/\s+/).slice(1).join(' ');
  }
  out.push(['grand total', `Grand Total ${total}`.trim()]);
  const text = after.filter(l => l.t && l.t !== '-');
  if (!text.length) return out;
  // the terms box starts right of the notes; without the place of every line, the last of two or more lines is the terms
  const base = Math.min(title.x, ...text.map(l => l.x));
  const placed = Number.isFinite(base) && text.every(l => Number.isFinite(l.x));
  const isTerms = (l: {x: number}, i: number) => (placed ? l.x - base >= TERMS_INDENT : text.length > 1 && i === text.length - 1);
  const notes = text.filter((l, i) => !isTerms(l, i)).map(l => l.t);
  const terms = text.filter((l, i) => isTerms(l, i)).map(l => l.t);
  if (notes.length) out.push(['notes', notes.join(' ')]);
  if (terms.length) out.push(['terms', terms.join(' ')]);
  return out;
}

/** The lines cut at every line that starts a block; text before the first block is a block of its own. `sep` joins the lines of a block. */
function splitBlocks(lines: string[], start: RegExp, sep = ' '): string[] {
  const out: string[] = [];
  for (const line of lines) {
    if (start.test(line) || !out.length) out.push(line);
    else out[out.length - 1] += sep + line;
  }
  return out;
}

const digitGroups =(s: string) => (s.match(/\d+/g) || []).sort().join(',');

/** The same figures: as groups in any order, or as one run when a scan splits a number ("201 6"). */
const sameDigits = (a: string, b: string) => digitGroups(a) === digitGroups(b) || a.replace(/\D/g, '') === b.replace(/\D/g, '');

/**
 * Is a piece the same as its reading? `r` is its alignment; `ocr`: the reading comes from a scan (look-alike characters are forgiven, see
 * ocr-equal); `label`: the printed label in front of it, which a scan can glue to the value ("RECOMMENDATION:RECOMMENDED ...").
 * 'unsure': only characters the scan could not read stand between them (the row is "Not read").
 */
/**
 * A scan reads a gap inside a word ("Mandiri Tu nas Fina nce"): two or three pieces that make a word of the system text are shown joined again.
 * Only for what the screen shows; the comparison itself counts letters, not spaces.
 */
export function rejoinWords(found: string, expected: string): string {
  const known = new Set((expected.toLowerCase().match(/[\p{L}\p{N}]+/gu) || []).filter(w => w.length >= 3));
  // the other way round: a scan loses the gap between two names ("PutriSimanjuntak"); a word the system writes that way ("LiuGong") stays
  found = found.replace(/\p{L}*\p{Ll}{2}\p{Lu}\p{Ll}{2}\p{L}*/gu, word =>
    known.has(word.toLowerCase()) ? word : word.replace(/(\p{Ll}{2})(?=\p{Lu}\p{Ll}{2})/gu, '$1 '),
  );
  if (!known.size) return found;
  const bare = (w: string) => w.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, '');
  const words = found.split(' ');
  const out: string[] = [];
  for (let i = 0; i < words.length; i++) {
    let joined = false;
    for (const n of [3, 2]) {
      if (i + n > words.length) continue;
      const parts = words.slice(i, i + n);
      // the last piece may carry punctuation ("Fi nance,"), the others are letters only
      if (parts.slice(0, -1).some(p => bare(p) !== p.toLowerCase())) continue;
      if (!known.has(parts.map(bare).join('')) || parts.every(p => known.has(bare(p)))) continue;
      out.push(parts.join(''));
      i += n - 1;
      joined = true;
      break;
    }
    if (!joined) out.push(words[i]);
  }
  return out.join(' ');
}

const sameMonthWord = (s: string) =>
  s
    .replace(/sept(?=[-/ .]*\d)/gi, 'sep')
    .replace(/[\s\-/.]+/g, '')
    .toLowerCase();

function same(piece: DocPiece, r: PieceResult, ocr: boolean, label: string): boolean | 'unsure' {
  const found = ocr && label ? withoutLabel(r.found, label) : r.found;
  if (!PROJECT_PIECE.test(piece.key) && !LENDER_PIECE.test(piece.key) && (piece.kind === 'rich' || (piece.kind === 'text' && r.total > SHORT_FIELD_LETTERS))) {
    if (r.similarity >= RICH_SIMILARITY && (sameDigits(piece.text, r.found) || (ocr && sameDigits(withoutThinWords(piece.text), withoutThinWords(r.found)))))
      return true;
    // the usual slips of a scan in free text (ocr-equal slipEqual), never in a figure
    return ocr && slipEqual(piece.text, found);
  }
  // a project list and a lender line are compared letter for letter: in a long value one other name would stay above the free text limit
  // dates, numbers, ticks and short texts: exact
  if (r.similarity >= 0.999) return true;
  // a sheet printed before 2026-12-08 writes September as "Sept" (the browser's en-GB month), the system "Sep"
  if (piece.kind === 'date' && sameMonthWord(piece.text) === sameMonthWord(found)) return true;
  if (!ocr) return false;
  const how = ocrCompare(piece.text, found);
  if (how === 'same') return true;
  if (how === 'unsure') return 'unsure';
  // a project line and a short sentence (marked in pa-doc-fields) are free text too: a slip of the scan in them is no difference
  return !!piece.sentence && slipEqual(piece.text, found);
}

/** The reading without the printed label glued to its start (the letters of the label, however the scan spaced them). */
function withoutLabel(found: string, label: string): string {
  let k = 0;
  for (let i = 0; i < found.length; i++) {
    if (!/[\p{L}\p{N}]/u.test(found[i])) continue;
    if (found[i].toLowerCase() !== label[k]) return found;
    if (++k === label.length) return found.slice(i + 1);
  }
  return found;
}

export type PaRowOptions = {/** the document was read by OCR (a scan or a photo), not from the text layer of a digital PDF */ ocr?: boolean};

export function computePaRows(sections: DocSection[], alignment: DocumentAlignment, options: PaRowOptions = {}): PaRow[] {
  const ocr = !!options.ocr;
  // a printed label that the reader did not recognise as one (a photo that splits "RECOMMENDATION:") is not text of the document
  const labelTexts = strayLabelTexts(sections);
  // the printed label right in front of a piece (letters only)
  const labelBefore = new Map<string, string>();
  for (const section of sections)
    section.pieces.forEach((p, k) => {
      const prev = section.pieces[k - 1];
      if (prev?.printedLabel && !p.printedLabel) labelBefore.set(p.key, letters(prev.text));
    });
  const result = new Map(alignment.pieces.map(p => [p.key, p]));
  const rows: PaRow[] = [];
  const newHeads: {after: string; list: string; text: string}[] = [];
  const listExtras = new Set<unknown>();
  for (const e of alignment.extras) {
    const list = PROJECT_PIECE.exec(e.after || '')?.[1];
    const piece = list ? result.get(e.after!) : undefined;
    if (!list || !piece || onlyHeaderWords(e.text)) continue;
    listExtras.add(e);
    for (const text of addToProjectList(piece, e.lines || [e.text], e.tokens)) newHeads.push({after: e.after!, list, text});
  }
  // a list the system has empty is printed as its label only: every head project behind it is a row of its own, and so is every entity of the
  // SLIK table ("A. PT ...:" up to the next entity)
  const newEntities: {after: string; text: string; letter: string; lines: string[]; left: number[]}[] = [];
  for (const e of alignment.extras) {
    const list = /^(currentProjects|historyProjects|investmentProjectPlans|slik):label$/.exec(e.after || '')?.[1];
    if (!list || onlyHeaderWords(e.text)) continue;
    if (list === 'slik') {
      // an entity keeps its printed lines and where each starts: its parts (title, highlight, lenders, total, notes, terms) are cut from them
      const lines = e.lines || [e.text];
      const blocks: {lines: string[]; left: number[]}[] = [];
      lines.forEach((line, k) => {
        if (ENTITY_LINE.test(line) || !blocks.length) blocks.push({lines: [], left: []});
        blocks[blocks.length - 1].lines.push(line);
        blocks[blocks.length - 1].left.push(e.lineLeft?.[k] ?? NaN);
      });
      listExtras.add(e);
      for (const b of blocks) {
        const text = b.lines.join('\n');
        if (letters(text).length >= 3) newEntities.push({after: e.after!, text, letter: (ENTITY_LINE.exec(b.lines[0].trim())?.[1] || '').toUpperCase(), ...b});
      }
      continue;
    }
    const blocks = splitBlocks(e.lines || [e.text], HEAD_LINE, '\n');
    if (!blocks.length) continue;
    listExtras.add(e);
    for (const text of blocks) if (letters(text).length >= 3) newHeads.push({after: e.after!, list, text});
  }
  const newLenders: {after: string; slik: number; text: string}[] = [];
  for (const e of alignment.extras) {
    // behind a lender line, or behind the table header when the system lists no lender at all
    const slik = /^slik-(\d+)-(?:head|lender-\d+)$/.exec(e.after || '')?.[1];
    if (slik === undefined || onlyHeaderWords(e.text)) continue;
    // the cells of a table are separate printed lines: a lender line is a name, its plafond and (mostly) a rate; a scan can read the decimal
    // comma of the plafond as a point ("23.538.710.000.00")
    const lines = e.text.match(/\p{L}.*?(?:\d{1,3}(?:\.\d{3})+(?:[,.]\d{2}(?!\d))?|\d{7,})(?:\s+\d{1,2}(?:[.,]\d+)?(?!\S))?/gu) || [];
    if (!lines.length) continue;
    listExtras.add(e);
    for (const text of lines) newLenders.push({after: e.after!, slik: Number(slik), text});
  }
  const sectionOf = new Map<string, string>();
  // text only the document has: its words cut by a scan are joined by the words of the whole system form
  const vocabulary = sections.flatMap(s => s.pieces.map(p => p.text)).join(' ');
  const shownExtra = (text: string) => (ocr ? rejoinWords(text, vocabulary) : text);
  for (const section of sections) {
    for (const piece of section.pieces) {
      sectionOf.set(piece.key, section.id);
      if (piece.printedLabel || piece.kind === 'image' || piece.kind === 'fixed' || piece.notCompared) continue;
      const r = result.get(piece.key);
      if (!r) continue;
      const row = {field: piece.key, label: piece.label, section: section.id, subSection: subSectionOf(piece), oldValue: piece.text, kind: piece.kind};
      const shown = (found: string) => (ocr ? rejoinWords(found, piece.text) : found);
      // empty on the system side: only text on the document that belongs to it is a difference
      if (!r.total) {
        if (r.assigned > 0) rows.push({...row, newValue: shownExtra(r.found), matched: false, similarity: 0, statusDetail: 'EXTRA'});
        continue;
      }
      // the search was given up for this piece (too much work for a bad scan): it is not read, never a made-up difference
      if (r.skipped || (r.confidence !== null && r.confidence < NOT_READ_CONFIDENCE)) {
        rows.push({...row, newValue: shown(r.found), matched: false, similarity: r.similarity, statusDetail: 'NOT_READ'});
        continue;
      }
      if (!r.matched && !r.tokens.length) {
        if (piece.emptyOnDocumentOk) rows.push({...row, newValue: '', matched: true, similarity: 1, statusDetail: null});
        else rows.push({...row, newValue: '', matched: false, similarity: 0, statusDetail: 'MISSING'});
        continue;
      }
      const ok = same(piece, r, ocr, labelBefore.get(piece.key) || '');
      if (ok === 'unsure') {
        rows.push({...row, newValue: shown(r.found), matched: false, similarity: r.similarity, statusDetail: 'NOT_READ'});
        continue;
      }
      // a match that is not letter for letter shows what the document says; an exact one shows the system value on both sides
      rows.push({...row, newValue: ok && r.similarity >= 0.999 ? piece.text : shown(r.found), matched: ok, similarity: r.similarity, statusDetail: null});
    }
  }
  let n = 0;
  for (const h of newHeads) {
    n++;
    const label = LIST_NAMES[h.list];
    rows.push({field: `extra-${n}@${h.after}`.slice(0, 150), label, section: sectionOf.get(h.after) || '2', subSection: label, oldValue: '', newValue: shownExtra(h.text), matched: false, similarity: 0, statusDetail: 'EXTRA', kind: 'text'});
  }
  for (const l of newLenders) {
    n++;
    const sub = `SLIK ${String.fromCharCode(65 + l.slik)}`;
    rows.push({field: `extra-${n}@${l.after}`.slice(0, 150), label: `${sub}, lender`, section: sectionOf.get(l.after) || '6', subSection: sub, oldValue: '', newValue: shownExtra(l.text), matched: false, similarity: 0, statusDetail: 'EXTRA', kind: 'text'});
  }
  for (const s of newEntities) {
    const sub = s.letter ? `SLIK ${s.letter}` : 'SLIK/Bureau Highlight';
    const section = sectionOf.get(s.after) || '6';
    // an entity: one row per part, like an entity the system has ("SLIK A, entity", "SLIK A, lender 1" ...); text before the first entity is one row
    const parts: [string, string][] = s.letter ? slikEntityParts(s.lines, s.left) : [];
    if (!parts.length) {
      n++;
      rows.push({field: `extra-${n}@${s.after}`.slice(0, 150), label: sub, section, subSection: sub, oldValue: '', newValue: shownExtra(s.text), matched: false, similarity: 0, statusDetail: 'EXTRA', kind: 'rich'});
      continue;
    }
    for (const [part, value] of parts) {
      n++;
      const kind: DocPiece['kind'] = part === 'grand total' ? 'number' : part === 'entity' || part.startsWith('lender') ? 'text' : 'rich';
      rows.push({field: `extra-${n}@${s.after}`.slice(0, 150), label: `${sub}, ${part}`, section, subSection: sub, oldValue: '', newValue: shownExtra(value), matched: false, similarity: 0, statusDetail: 'EXTRA', kind});
    }
  }
  // the printed label a text follows names its row when the system has nothing there ("Suggestion", "Investment Plan")
  const printedName = new Map(sections.flatMap(s => s.pieces).filter(p => p.printedLabel).map(p => [p.key, p.text.replace(/\s*[:?]\s*$/, '')]));
  // a label only the signed sheet prints (its part is switched off in the system): its text follows the field the system prints before it
  const shownBefore = new Map<string, string>();
  for (const s of sections)
    s.pieces.forEach((p, k) => {
      const before = p.paperOnly ? s.pieces.slice(0, k).reverse().find(q => !q.printedLabel && !q.paperOnly) : undefined;
      if (before) shownBefore.set(p.key, before.key);
    });
  for (const e of alignment.extras) {
    if (listExtras.has(e) || isSpeck(e) || onlyHeaderWords(e.text) || labelTexts.has(letters(e.text))) continue;
    const section = (e.after && sectionOf.get(e.after)) || sections[0]?.id || '1';
    const after = (e.after && shownBefore.get(e.after)) || e.after;
    const extra = (label: string, newValue: string) => {
      n++;
      rows.push({
        // the key says which field the text follows (`extra-3@slik-0-lender-1-name`), so the screen can show it in that place; an old key is only `extra-N`
        field: after ? `extra-${n}@${after}`.slice(0, 150) : `extra-${n}`,
        label,
        section,
        oldValue: '',
        newValue: shownExtra(newValue),
        matched: false,
        similarity: 0,
        statusDetail: 'EXTRA',
        kind: 'rich',
      });
    };
    // behind a table header ("milestones:head"): the label of that table
    // a signatory box only the signed document has: head, name, position and date one per line, so the screen draws it as one more box
    if (e.signatory !== undefined && e.lines?.length === 4) {
      extra(paSignatoryExtraLabel(e.signatory + 1),e.lines.join('\n'));
      continue;
    }
    const label = (e.after && printedName.get(e.after.replace(/:head$/, ':label'))) || 'Text on the document that is not in the system';
    // rows behind a table header keep their printed lines (one cell or one row each), so the screen can put them in the table
    if (!e.after?.endsWith(':head') || !e.lines?.length) {
      extra(label, e.text);
      continue;
    }
    // under the competition table comes the sign-off block ("Propose by", "Reviewed by" ...): a row of its own when the system has no signatory
    const sign = e.after === 'competition:head' ? e.lines.findIndex(l => SIGN_OFF_LINE.test(l)) : -1;
    if (sign > 0) extra(label, e.lines.slice(0, sign).join('\n'));
    if (sign >= 0) extra(PA_SIGN_OFF_LABEL,e.lines.slice(sign).join(' '));
    else extra(label, e.lines.join('\n'));
  }
  return rows;
}
