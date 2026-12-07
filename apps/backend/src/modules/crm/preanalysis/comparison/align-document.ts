/**
 * Aligns the whole document section by section. Each of the 7 sections of the expected text is aligned with the words the reader found between
 * the printed title of that section and the next one, so a sentence that appears in two sections can never be taken from the wrong one.
 * A section whose title was not found (a bad scan) is aligned together with the next section that was found.
 */
import type {DocSection} from './pa-doc-fields';
import {alignLetters, newBudget, type AlignBudget, type Extra, type ObsToken, type PieceResult} from './letter-diff';

export type ReadSection = {id: string; start: number; page?: number};

export type DocumentAlignment = {pieces: PieceResult[]; extras: Extra[]; /** sections the reader could not find: aligned together with the next one */ merged: string[]};

/** `budget`: the work the whole document may cost (see letter-diff); what is above it comes back as pieces that are "not read". */
export function alignDocument(expected: DocSection[], tokens: ObsToken[], readSections: ReadSection[], budget: AlignBudget = newBudget()): DocumentAlignment {
  const starts = new Map<string, number>();
  for (const s of readSections) if (!starts.has(s.id)) starts.set(s.id, s.start);
  // the first section has no printed title: it begins at the first word
  starts.set(expected[0]?.id ?? '1', 0);
  const found = expected.map(s => starts.has(s.id));
  const pieces: PieceResult[] = [];
  const extras: Extra[] = [];
  const merged: string[] = [];
  let group: DocSection[] = [];
  let from = 0;
  expected.forEach((section, i) => {
    group.push(section);
    const next = expected.slice(i + 1).findIndex((_s, k) => found[i + 1 + k]);
    const last = next < 0;
    const boundary = last ? tokens.length : starts.get(expected[i + 1 + next].id)!;
    const closes = last || i + 1 + next === i + 1;
    if (!closes) {
      merged.push(section.id);
      return;
    }
    const slice = tokens.slice(from, Math.max(from, boundary));
    const all = group.flatMap(g => g.pieces).filter(p => p.kind !== 'image' && !p.printedLabel);
    // The sign-off block is a grid of boxes (one per signatory); the order a scan gives them depends on how the lines were found. Its pieces are
    // aligned one by one with the end of the section, after the rest of the section has been aligned.
    const main = all.filter(p => p.group !== 'signoff').map(p => ({key: p.key, text: p.text}));
    const sign = all.filter(p => p.group === 'signoff').map(p => ({key: p.key, text: p.text}));
    const result = alignLetters(main, slice, budget);
    let tail = 0;
    for (const p of result.pieces) if (p.tokens.length) tail = Math.max(tail, p.tokens[p.tokens.length - 1] + 1);
    // token numbers are relative to the slice: made absolute
    for (const p of result.pieces) p.tokens = p.tokens.map(t => t + from);
    for (const e of result.extras) e.tokens = e.tokens.map(t => t + from);
    pieces.push(...result.pieces);
    extras.push(...result.extras.filter(e => !sign.length || e.tokens[0] < tail + from));
    if (sign.length) {
      const rest = slice.slice(tail);
      for (const piece of sign) {
        const one = alignLetters([piece], rest, budget).pieces[0];
        one.tokens = one.tokens.map(t => t + from + tail);
        pieces.push(one);
      }
    }
    from = Math.max(from, boundary);
    group = [];
  });
  return {pieces, extras, merged};
}
