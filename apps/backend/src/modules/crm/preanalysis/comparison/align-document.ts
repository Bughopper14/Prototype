/**
 * Aligns the whole document section by section, and inside a section label by label. Each of the 7 sections of the expected text is aligned with
 * the words the reader found between the printed title of that section and the next one, so a sentence that appears in two sections can never be
 * taken from the wrong one. A section whose title was not found (a bad scan) is aligned together with the next section that was found.
 *
 * Inside a section the printed labels of the left column ("Equity", "Role of Customer", "Existing Project") cut it further, the way the cells of
 * the FAP sheet do: what the reader found after a label, up to the next label, belongs to that label's field. A field that is one value takes
 * all of it as its reading (nothing there can be "extra text" of another field); a list (projects, SLIK, milestones) is aligned line by line inside
 * its own part. A label the reader did not find joins its part with the part before it.
 */
import type {DocPiece, DocSection} from './pa-doc-fields';
import {alignLetters, letters, newBudget, onlyHeaderWords, type AlignBudget, type Extra, type ObsToken, type PieceResult} from './letter-diff';

export type ReadSection = {id: string; start: number; page?: number};
/** A printed label found by the reader: `n` its letters, `start` the first word after it. */
export type ReadAnchor = {n: string; start: number; p?: number};

export type DocumentAlignment = {pieces: PieceResult[]; extras: Extra[]; /** sections the reader could not find: aligned together with the next one */ merged: string[]};

/** The labels of the expected pieces matched with the anchors of the reader in the same order (longest common subsequence of the label names). */
export function matchLabels(expected: {n: string; piece: number}[], anchors: ReadAnchor[]): {piece: number; start: number}[] {
  const n = expected.length;
  const m = anchors.length;
  if (!n || !m) return [];
  const t = Array.from({length: n + 1}, () => new Int32Array(m + 1));
  for (let i = n - 1; i >= 0; i--)
    for (let j = m - 1; j >= 0; j--) t[i][j] = expected[i].n === anchors[j].n ? t[i + 1][j + 1] + 1 : Math.max(t[i + 1][j], t[i][j + 1]);
  const out: {piece: number; start: number}[] = [];
  for (let i = 0, j = 0; i < n && j < m; ) {
    if (expected[i].n === anchors[j].n && t[i][j] === t[i + 1][j + 1] + 1) {
      out.push({piece: expected[i].piece, start: anchors[j].start});
      i++;
      j++;
    } else if (t[i + 1][j] >= t[i][j + 1]) i++;
    else j++;
  }
  return out;
}

/** A piece that the whole-part alignment found with certainty (most of its letters, in place): its words show where it stands. */
const SURE_SIMILARITY = 0.6;

/**
 * Keeps the cuts that agree with the alignment of the whole part: every piece found with certainty before a label lies before the label's place,
 * every one after it lies after it. A cut that does not (a label read in the wrong place of the stream, a row line lost in a scan) is dropped and
 * its part is aligned together with the part before it, as without labels.
 */
export function trustedCuts(all: DocPiece[], cuts: {piece: number; start: number}[], slice: ObsToken[], from: number): {piece: number; start: number}[] {
  if (!cuts.length) return cuts;
  const main = all.filter(p => p.kind !== 'image' && !p.printedLabel && p.group !== 'signoff');
  const whole = alignLetters(main.map(p => ({key: p.key, text: p.text})), slice, newBudget());
  const where = new Map<string, {first: number; last: number}>();
  for (const r of whole.pieces) if (r.total && r.tokens.length && r.similarity >= SURE_SIMILARITY) where.set(r.key, {first: r.tokens[0] + from, last: r.tokens[r.tokens.length - 1] + from});
  const fits = (cut: {piece: number; start: number}) => {
    for (let k = 0; k < all.length; k++) {
      const w = where.get(all[k].key);
      if (!w) continue;
      if (k < cut.piece ? w.last >= cut.start : w.first < cut.start) return false;
    }
    return true;
  };
  const out: {piece: number; start: number}[] = [];
  for (const cut of cuts) {
    let use: {piece: number; start: number} | null = fits(cut) ? cut : null;
    // the label of a tall table sits in the middle of it, after the header row: the header found with certainty is where the label's part starts
    const head = all[cut.piece + 1];
    const at = head && head.kind === 'fixed' && head.key.endsWith(':head') ? where.get(head.key) : undefined;
    if (!use && at && fits({piece: cut.piece, start: at.first})) use = {piece: cut.piece, start: at.first};
    if (use && (!out.length || use.start >= out[out.length - 1].start)) out.push(use);
  }
  return out;
}

/** A field that is one value: everything read in its part is its reading. Lists, tables and fixed text are aligned piece by piece. */
const single = (pieces: DocPiece[]) => pieces.length === 1 && !pieces[0].group && pieces[0].kind !== 'fixed' && pieces[0].kind !== 'image';

/** Gives the one piece of a part every word of the part that is not a table header (`r` is its alignment with the part, token numbers absolute). */
function absorb(r: PieceResult, extras: Extra[], tokens: ObsToken[], labelTexts: Set<string>): Extra[] {
  const rest: Extra[] = [];
  const add = new Set<number>(r.tokens);
  let more = 0;
  for (const e of extras) {
    // a speck read as a letter or two (a photo) is not text; a table header is not a value
    if (e.letters < 3 || onlyHeaderWords(e.text) || labelTexts.has(letters(e.text))) {
      rest.push(e);
      continue;
    }
    for (const i of e.tokens) add.add(i);
    more += e.letters;
  }
  if (!more) return rest;
  r.tokens = [...add].sort((a, b) => a - b);
  r.found = r.tokens.map(i => tokens[i].t).join(' ');
  r.assigned = letters(r.found).length;
  r.similarity = r.total + r.assigned === 0 ? 1 : (2 * r.matched) / (r.total + r.assigned);
  const conf = r.tokens.map(i => tokens[i].c ?? 1);
  r.confidence = conf.length ? Math.round((conf.reduce((s, c) => s + c, 0) / conf.length) * 1000) / 1000 : null;
  return rest;
}

/** `budget`: the work the whole document may cost (see letter-diff); what is above it comes back as pieces that are "not read". */
export function alignDocument(expected: DocSection[], tokens: ObsToken[], readSections: ReadSection[], budget: AlignBudget = newBudget(), anchors: ReadAnchor[] = []): DocumentAlignment {
  const starts = new Map<string, number>();
  for (const s of readSections) if (!starts.has(s.id)) starts.set(s.id, s.start);
  // the first section has no printed title: it begins at the first word
  starts.set(expected[0]?.id ?? '1', 0);
  const found = expected.map(s => starts.has(s.id));
  const pieces: PieceResult[] = [];
  const extras: Extra[] = [];
  const merged: string[] = [];
  // a printed label that the reader did not recognise as one (a photo that splits "RECOMMENDATION:") is never part of a value
  const labelTexts = new Set(expected.flatMap(s => s.pieces).filter(p => p.printedLabel).map(p => letters(p.text)));

  /**
   * Aligns the pieces of one part with the words from `from` to `to`. `bounded`: the part starts at a label the reader found (or at the printed
   * title of its section). `lead`: the piece the part starts with, or the one before an empty part: text in front of every piece the part found
   * follows it (so it keeps its section and its place when the system has nothing there).
   */
  const alignPart = (part: DocPiece[], from: number, to: number, bounded: boolean, lead: string | null, one = false) => {
    const all = part.filter(p => p.kind !== 'image' && !p.printedLabel);
    if (!all.length && from >= to) return;
    const slice = tokens.slice(from, Math.max(from, to));
    // a row of the assessment table (Yes or No, then the notes) under its own label: the Yes or No word is the tick, the rest are its notes
    const tick = bounded && !one && all.length === 2 && all[0].kind === 'tick' && all[1].key === `${all[0].key}Note` ? slice.findIndex(t => /^(yes|no)$/i.test(t.t)) : -1;
    if (tick === 0 || (tick > 0 && tick === slice.length - 1)) {
      const at = from + tick;
      alignPart([all[0]], at, at + 1, true, lead, true);
      if (tick === 0) alignPart([all[1]], at + 1, to, true, all[0].key, true);
      else alignPart([all[1]], from, at, true, lead, true);
      return;
    }
    // The sign-off block is a grid of boxes (one per signatory); the order a scan gives them depends on how the lines were found. Its pieces are
    // aligned one by one with the end of the part, after the rest of the part has been aligned.
    const main = all.filter(p => p.group !== 'signoff').map(p => ({key: p.key, text: p.text}));
    const sign = all.filter(p => p.group === 'signoff').map(p => ({key: p.key, text: p.text}));
    const result = alignLetters(main, slice, budget);
    let tail = 0;
    for (const p of result.pieces) if (p.tokens.length) tail = Math.max(tail, p.tokens[p.tokens.length - 1] + 1);
    // token numbers are relative to the slice: made absolute
    for (const p of result.pieces) p.tokens = p.tokens.map(t => t + from);
    for (const e of result.extras) e.tokens = e.tokens.map(t => t + from);
    let rest = result.extras.filter(e => !sign.length || e.tokens[0] < tail + from);
    if (bounded && !sign.length && (one || single(all)) && result.pieces.length === 1) rest = absorb(result.pieces[0], rest, tokens, labelTexts);
    for (const e of rest) if (e.after === null) e.after = lead;
    pieces.push(...result.pieces);
    extras.push(...rest);
    if (sign.length) {
      const after = slice.slice(tail);
      for (const piece of sign) {
        const one = alignLetters([piece], after, budget).pieces[0];
        one.tokens = one.tokens.map(t => t + from + tail);
        pieces.push(one);
      }
    }
  };

  let group: DocSection[] = [];
  let from = 0;
  expected.forEach((section, i) => {
    group.push(section);
    const next = expected.slice(i + 1).findIndex((_s, k) => found[i + 1 + k]);
    const last = next < 0;
    const boundary = Math.max(from, last ? tokens.length : starts.get(expected[i + 1 + next].id)!);
    const closes = last || i + 1 + next === i + 1;
    if (!closes) {
      merged.push(section.id);
      return;
    }
    const all = group.flatMap(g => g.pieces);
    // the labels of these sections that the reader found between `from` and `boundary`, in print order: the cuts of the sections into parts
    const labels = all.flatMap((p, k) => (p.printedLabel ? [{n: letters(p.text), piece: k}] : []));
    const inside = anchors.filter(a => a.start >= from && a.start <= boundary);
    const cuts = labels.length && inside.length ? trustedCuts(all, matchLabels(labels, inside), tokens.slice(from, boundary), from) : [];
    // a section with its own printed title (not the first, which has none) begins at that title: its first part is bounded like a label's
    const titled = group.length === 1 && i > 0 && found[i];
    const leadOf = (k: number) => all[k]?.key ?? all[k - 1]?.key ?? null;
    let partFrom = from;
    let pieceFrom = 0;
    let atCut = titled;
    for (const cut of cuts) {
      // the first label of a titled section: the title already starts its part, and a value printed higher than its label (a label sits in the
      // middle of its row) stays with it
      if (titled && cut.piece === 0 && pieceFrom === 0) continue;
      alignPart(all.slice(pieceFrom, cut.piece), partFrom, cut.start, atCut, leadOf(pieceFrom));
      partFrom = cut.start;
      pieceFrom = cut.piece;
      atCut = true;
    }
    alignPart(all.slice(pieceFrom), partFrom, boundary, atCut, leadOf(pieceFrom));
    from = boundary;
    group = [];
  });
  return {pieces, extras, merged};
}
