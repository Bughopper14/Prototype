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
import {alignLetters, isSpeck, letters, newBudget, onlyHeaderWords, type AlignBudget, type Extra, type ObsToken, type PieceResult} from './letter-diff';
import {ENTITY_LINE, SIGN_OFF_LINE, slikEntityParts} from './pa-diff';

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
  // A piece whose text is part of the text of a piece on the other side of the cut (a Project Owner "PT A" and a Bowheer "PT A, contract 3
  // years") is not found with certainty: the words it got may be the other piece's, so it does not overrule the label.
  const text = all.map(p => (p.kind === 'image' || p.printedLabel ? '' : letters(p.text)));
  const sharedAcross = (k: number, cut: number) =>
    text[k].length > 0 && text.some((t, j) => j !== k && (k < cut ? j >= cut : j < cut) && t.length > text[k].length && t.includes(text[k]));
  const fits = (cut: {piece: number; start: number}) => {
    for (let k = 0; k < all.length; k++) {
      const w = where.get(all[k].key);
      if (!w || sharedAcross(k, cut.piece)) continue;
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

/** The extra text with the mean read confidence of its words (a word without one counts as read). */
function withConfidence(e: Extra, tokens: ObsToken[]): Extra {
  if (e.confidence === undefined && e.tokens.length) e.confidence = e.tokens.reduce((s, i) => s + (tokens[i]?.c ?? 1), 0) / e.tokens.length;
  return e;
}

/** Gives the one piece of a part every word of the part that is not a table header (`r` is its alignment with the part, token numbers absolute). */
function absorb(r: PieceResult, extras: Extra[], tokens: ObsToken[], labelTexts: Set<string>): Extra[] {
  const rest: Extra[] = [];
  const add = new Set<number>(r.tokens);
  let more = 0;
  for (const e of extras) {
    // a speck read as a letter or two (a photo) is not text; a table header is not a value
    if (isSpeck(withConfidence(e, tokens)) || onlyHeaderWords(e.text) || labelTexts.has(letters(e.text))) {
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

/** Is a long printed title among the words? One third of it read without a mistake is enough (a scan rarely spoils all three). */
function titleRead(title: string, slice: ObsToken[]): boolean {
  const want = letters(title);
  const have = letters(slice.map(t => t.t).join(''));
  const third = Math.ceil(want.length / 3);
  return [0, third, want.length - third].some(at => have.includes(want.slice(at, at + third)));
}

/** Gives a piece exactly these words (absolute token numbers) as its reading; none: the signed document does not hold it. */
function reread(r: PieceResult, text: string, ids: number[], tokens: ObsToken[], budget: AlignBudget): void {
  const words = ids.map(i => tokens[i]);
  const found = words.map(t => t.t).join(' ');
  const fresh = alignLetters([{key: r.key, text}], words, budget).pieces[0];
  const assigned = letters(found).length;
  const conf = words.map(t => t.c ?? 1);
  Object.assign(r, fresh, {
    tokens: ids,
    found,
    assigned,
    similarity: fresh.total + assigned === 0 ? 1 : (2 * fresh.matched) / (fresh.total + assigned),
    confidence: conf.length ? Math.round((conf.reduce((s, c) => s + c, 0) / conf.length) * 1000) / 1000 : null,
  });
}

/** "A. Name": the letter a head project is printed with. */
const HEAD_LETTER = /^\s*[A-Z]\s?[.,]/;

/**
 * The system has more head projects than the signed document: the end of the last one on paper was given to the next head of the system. A part
 * that starts without a head letter and is mostly not that head project's text belongs to the one before it.
 */
function joinHeads(results: PieceResult[], pieces: DocPiece[], tokens: ObsToken[], budget: AlignBudget): void {
  const of = new Map(pieces.map(p => [p.key, p]));
  let before: PieceResult | null = null;
  for (const r of results) {
    const piece = of.get(r.key)!;
    const last = before ? of.get(before.key)! : null;
    const sameList = !!piece.group && last?.group === piece.group;
    if (sameList && r.tokens.length && r.similarity < 0.5 && HEAD_LETTER.test(piece.text) && !HEAD_LETTER.test(r.found)) {
      reread(before!, last!.text, [...new Set([...before!.tokens, ...r.tokens])].sort((a, b) => a - b), tokens, budget);
      reread(r, piece.text, [], tokens, budget);
      continue;
    }
    before = r;
  }
}

/** The tables of rows and columns whose cells are pieces `<group>-<row>-<column>`. */
const CELL_KEY = /^(milestones|unitComposition)-(\d+)-\w+$/;

/** The rows of a table as they are printed: the reader's lines (one per cell) that stand at one height, left to right. */
function printedRows(slice: ObsToken[], from: number): {ids: number[][]}[] {
  const cells = new Map<number, {ids: number[]; p: number; x: number; y: number; h: number}>();
  slice.forEach((t, k) => {
    if (!t.b) return;
    const cell = cells.get(t.l);
    if (cell) {
      cell.ids.push(from + k);
      cell.x = Math.min(cell.x, t.b[0]);
    } else cells.set(t.l, {ids: [from + k], p: (t as {p?: number}).p ?? 0, x: t.b[0], y: (t.b[1] + t.b[3]) / 2, h: t.b[3] - t.b[1]});
  });
  const rows: {p: number; y: number; h: number; cells: {ids: number[]; x: number}[]}[] = [];
  for (const c of [...cells.values()].sort((a, b) => a.p - b.p || a.y - b.y)) {
    const row = rows[rows.length - 1];
    if (row && row.p === c.p && Math.abs(c.y - row.y) < row.h * 0.6) row.cells.push(c);
    else rows.push({p: c.p, y: c.y, h: c.h, cells: [c]});
  }
  return rows.map(r => ({ids: r.cells.sort((a, b) => a.x - b.x).map(c => c.ids)}));
}

/**
 * A table whose content on paper is not the system's cannot be matched letter by letter (a year ends up with the text, a column stays empty). When
 * most of its cells were not found, the rows are taken as printed: row 1 of the paper is row 1 of the system, column by column.
 */
function tableByRows(results: PieceResult[], pieces: DocPiece[], slice: ObsToken[], from: number, tokens: ObsToken[], extras: Extra[], budget: AlignBudget): Extra[] {
  const of = new Map(pieces.map(p => [p.key, p]));
  const table = results.filter(r => CELL_KEY.test(r.key));
  if (!table.length || table.filter(r => r.similarity >= SURE_SIMILARITY).length * 2 >= table.length) return extras;
  const system: PieceResult[][] = [];
  for (const r of table) (system[Number(CELL_KEY.exec(r.key)![2])] ||= []).push(r);
  const columns = system.find(Boolean)!.length;
  const header = letters(pieces.find(p => p.key.endsWith(':head'))?.text || '');
  const paper = printedRows(slice, from)
    .filter(r => r.ids.length === columns && letters(r.ids.flat().map(i => tokens[i].t).join('')) !== header)
    .map(r => r.ids);
  if (!paper.length) return extras;
  const used = new Set(paper.flat(2));
  system.forEach((row, i) => row?.forEach((r, c) => reread(r, of.get(r.key)!.text, paper[i]?.[c] ?? [], tokens, budget)));
  const rest = extras.filter(e => !e.tokens.every(t => used.has(t)));
  // rows only the signed document has
  for (const row of paper.slice(system.length)) {
    const ids = row.flat();
    const lines = row.map(cell => cell.map(i => tokens[i].t).join(' '));
    const text = lines.join(' ');
    rest.push({after: table[table.length - 1].key, letters: letters(text).length, text, tokens: ids, lines, lineLeft: row.map(cell => tokens[cell[0]].b?.[0] ?? NaN)});
  }
  return rest;
}

/** The words from `a` up to (not with) `b`. */
const range = (a: number, b: number) => Array.from({length: Math.max(0, b - a)}, (_v, k) => a + k);

type ReaderLine = {ids: number[]; t: string; x: number; right: number};

/** The reader's lines among these words (absolute token numbers), in reading order: their words, their text and where each starts and ends. */
function readerLines(ids: number[], tokens: ObsToken[]): ReaderLine[] {
  const out = new Map<number, ReaderLine>();
  for (const i of ids) {
    const o = tokens[i];
    const x = o.b?.[0] ?? NaN;
    const right = o.b?.[2] ?? NaN;
    const line = out.get(o.l);
    if (!line) {
      out.set(o.l, {ids: [i], t: o.t, x, right});
      continue;
    }
    line.ids.push(i);
    line.t += ` ${o.t}`;
    if (Number.isFinite(x)) line.x = Number.isFinite(line.x) ? Math.min(line.x, x) : x;
    if (Number.isFinite(right)) line.right = Number.isFinite(line.right) ? Math.max(line.right, right) : right;
  }
  return [...out.values()];
}

/** Text of the document that no piece holds, kept with its printed lines. */
function extraOf(after: string | null, ids: number[], tokens: ObsToken[]): Extra {
  const lines = readerLines(ids, tokens);
  const text = ids.map(i => tokens[i].t).join(' ');
  return {after, letters: letters(text).length, text, tokens: ids, lines: lines.map(l => l.t), lineLeft: lines.map(l => l.x)};
}

/** What a piece now holds is no longer extra text. */
function withoutUsed(extras: Extra[], used: Set<number>, tokens: ObsToken[]): Extra[] {
  const out: Extra[] = [];
  for (const e of extras) {
    const ids = e.tokens.filter(i => !used.has(i));
    if (ids.length) out.push(ids.length === e.tokens.length ? e : extraOf(e.after, ids, tokens));
  }
  return out;
}

/** The words, in reading order and not used yet, that spell `text` (letters only); a word that does not fit is passed over. */
function spell(text: string, ids: number[], tokens: ObsToken[], used: Set<number>): number[] {
  let want = letters(text);
  const out: number[] = [];
  for (const i of ids) {
    if (!want) break;
    if (used.has(i)) continue;
    const have = letters(tokens[i].t);
    if (!have || !want.startsWith(have)) continue;
    out.push(i);
    used.add(i);
    want = want.slice(have.length);
  }
  // a mark between two of its words ("INDUK - No Records") is part of it
  if (out.length > 1)
    for (const i of ids)
      if (i > out[0] && i < out[out.length - 1] && !used.has(i) && !letters(tokens[i].t)) {
        out.push(i);
        used.add(i);
      }
  return out.sort((a, b) => a - b);
}

const isSure = (r: PieceResult) => r.similarity >= SURE_SIMILARITY;

/** Most pieces of a list were not found: what the paper prints there is not the system's list, so letters cannot tell which line is which. */
const mostlyNotFound = (list: PieceResult[]) => {
  const judged = list.filter(r => r.total);
  return judged.length > 0 && judged.filter(isSure).length * 2 < judged.length;
};

/** The pieces of one SLIK entity: `slik-<entity>-<part>`. */
const SLIK_PIECE = /^slik-(\d+)-(title|highlight|head|lender-\d+|total|notes|terms|noRecord)$/;

/**
 * A SLIK part whose entities on paper are not the system's (another company, other lenders): the letters of one entity end up in another, a
 * lender row takes the title of the next entity. When most of its pieces were not found, the paper is cut at its entity lines ("A. NAME :",
 * "B. NAME - No Records") and entity 1 of the paper is entity 1 of the system, part by part (title, highlight, lenders, grand total, notes, terms).
 */
function slikByEntities(results: PieceResult[], pieces: DocPiece[], from: number, to: number, tokens: ObsToken[], extras: Extra[], budget: AlignBudget): Extra[] {
  const slik = results.filter(r => SLIK_PIECE.test(r.key));
  if (!mostlyNotFound(slik.filter(r => !r.key.endsWith('-head')))) return extras;
  const text = new Map(pieces.map(p => [p.key, p.text]));
  // the words of the part up to the first piece after the SLIK pieces that was found with certainty
  let last = -1;
  results.forEach((r, k) => SLIK_PIECE.test(r.key) && (last = k));
  let end = to;
  results.forEach((r, k) => k > last && r.tokens.length && isSure(r) && (end = Math.min(end, r.tokens[0])));
  const blocks: ReaderLine[][] = [];
  const before: number[] = [];
  for (const line of readerLines(range(from, end), tokens)) {
    if (ENTITY_LINE.test(line.t.trim())) blocks.push([line]);
    else if (blocks.length) blocks[blocks.length - 1].push(line);
    else before.push(...line.ids);
  }
  if (!blocks.length) return extras;
  const held = new Set(slik.flatMap(r => r.tokens));
  const system: PieceResult[][] = [];
  for (const r of slik) (system[Number(SLIK_PIECE.exec(r.key)![1])] ||= []).push(r);
  const used = new Set<number>();
  const added: Extra[] = [];
  system.forEach((entity, j) => {
    if (!entity) return;
    const of = (part: string) => entity.find(r => r.key === `slik-${j}-${part}`);
    const lenders = entity.filter(r => /-lender-\d+$/.test(r.key));
    const give = new Map<string, number[]>();
    const block = blocks[j];
    if (block) {
      const pool = block.flatMap(l => l.ids);
      for (const [part, value] of slikEntityParts(block.map(l => l.t), block.map(l => l.x))) {
        const lender = /^lender (\d+)$/.exec(part);
        const target = lender
          ? of(`lender-${Number(lender[1]) - 1}`)
          : {entity: of('title'), highlight: of('highlight') ?? of('noRecord'), remarks: of('noRecord') ?? of('highlight'), 'grand total': of('total'), notes: of('notes'), terms: of('terms')}[part];
        const ids = spell(value, pool, tokens, used);
        if (!ids.length) continue;
        if (target && !give.has(target.key)) give.set(target.key, ids);
        // a lender the system has not follows the last lender of the entity (or its table header), anything else the entity's last piece
        else added.push(extraOf(lender ? (lenders[lenders.length - 1] ?? of('head') ?? entity[entity.length - 1]).key : entity[entity.length - 1].key, ids, tokens));
      }
    }
    for (const r of entity) if (!r.key.endsWith('-head')) reread(r, text.get(r.key) ?? '', give.get(r.key) ?? [], tokens, budget);
  });
  // entities only the signed document has, and text in front of the first entity that a SLIK piece held: the reader's own rows
  for (const block of blocks.slice(system.length)) {
    const ids = block.flatMap(l => l.ids).filter(i => !used.has(i));
    ids.forEach(i => used.add(i));
    if (ids.length) added.push(extraOf('slik:label', ids, tokens));
  }
  const loose = before.filter(i => held.has(i) && !used.has(i));
  loose.forEach(i => used.add(i));
  if (loose.length) added.push(extraOf('slik:label', loose, tokens));
  return [...withoutUsed(extras, used, tokens), ...added];
}

/** The lines of the suggestion list: `suggestions-<n>`. */
const BULLET_PIECE = /^suggestions-\d+$/;
/** A printed bullet the reader kept in front of a line. */
const BULLET_MARK = /^\s*[•●▪◦*]/;

/**
 * A suggestion list whose lines on paper are not the system's: letter by letter, one word is shared out over several suggestions. When most of
 * them were not found, every printed bullet is one suggestion, in order. A line that goes on to the right edge of the page and is followed by one
 * without a bullet mark is one bullet wrapped over two lines.
 */
function bulletsByLines(results: PieceResult[], pieces: DocPiece[], tokens: ObsToken[], extras: Extra[], budget: AlignBudget): Extra[] {
  const list = results.filter(r => BULLET_PIECE.test(r.key));
  if (!mostlyNotFound(list)) return extras;
  const mine = new Set(list.map(r => r.key));
  const held = [...list.flatMap(r => r.tokens), ...extras.filter(e => e.after && mine.has(e.after)).flatMap(e => e.tokens)];
  if (!held.length) return extras;
  const others = new Set(results.filter(r => !mine.has(r.key)).flatMap(r => r.tokens));
  const ids = range(Math.min(...held), Math.max(...held) + 1).filter(i => !others.has(i));
  const lines = readerLines(ids, tokens);
  const page = tokens[ids[0]].p;
  const edge = Math.max(...tokens.filter(t => t.p === page && t.b).map(t => t.b[2]));
  const bullets: number[][] = [];
  lines.forEach((line, k) => {
    const prev = lines[k - 1];
    const wrapped = !!prev && !BULLET_MARK.test(line.t) && Number.isFinite(prev.right) && prev.right >= edge - 0.08;
    if (wrapped && bullets.length) bullets[bullets.length - 1].push(...line.ids);
    else bullets.push([...line.ids]);
  });
  const text = new Map(pieces.map(p => [p.key, p.text]));
  list.forEach((r, k) => reread(r, text.get(r.key) ?? '', bullets[k] ?? [], tokens, budget));
  const added = bullets.slice(list.length).map(b => extraOf(list[list.length - 1].key, b, tokens));
  return [...withoutUsed(extras, new Set(ids), tokens), ...added];
}

/**
 * The sign-off is a grid: a head per signatory ("Propose by", "Reviewed by:" ...), the stamp boxes, then name, position and date under each
 * head. When a name or position was not found (the paper names other people), letter by letter one word ends up in several boxes; the cells are
 * then taken by where they stand: the column of the head above them, the row in print order (name, position; a row of "Date:" cells is the date).
 * Three signatories per row of heads, as the form prints them. Returns the cells no signatory of the system has.
 */
function signGrid(signs: PieceResult[], pieces: DocPiece[], from: number, to: number, tokens: ObsToken[], budget: AlignBudget): Extra[] {
  const people = signs.filter(r => /^signatory-\d+-(name|position|date)$/.test(r.key));
  // nothing to place when every box of the system was found; an empty box (no signatory in the system) takes what the paper prints there
  if (!people.some(r => !r.total || !isSure(r))) return [];
  const rows = printedRows(tokens.slice(from, to), from).map(r =>
    r.ids.map(ids => ({ids, t: ids.map(i => tokens[i].t).join(' ').trim(), x: Math.min(...ids.map(i => tokens[i].b?.[0] ?? 1))})),
  );
  const blocks: (typeof rows)[] = [];
  for (const row of rows) {
    // a row of heads, one per cell (a digital PDF can give the whole row as one line: then the columns are not known)
    if (row.length && row.every(c => SIGN_OFF_LINE.test(c.t) && (c.t.match(/\bby\b/gi) || []).length === 1)) blocks.push([row]);
    else if (blocks.length) blocks[blocks.length - 1].push(row);
  }
  if (!blocks.length) return [];
  const give = new Map<string, number[]>();
  const spare: number[] = [];
  const keys = new Set(people.map(r => r.key));
  // boxes only the signed document has (a fourth signatory): head, name, position and date, kept apart so the screen draws them as a box
  const parts = ['role', 'name', 'position', 'date'] as const;
  const paperOnly = new Map<number, Record<(typeof parts)[number], number[]>>();
  const box = (n: number) => paperOnly.get(n) ?? paperOnly.set(n, {role: [], name: [], position: [], date: []}).get(n)!;
  blocks.forEach((block, b) => {
    const heads = block[0].map(c => c.x);
    const column = (x: number) => heads.reduce((k, h, i) => (x >= h - 0.02 ? i : k), 0);
    block[0].forEach((c, k) => !keys.has(`signatory-${b * 3 + k}-name`) && box(b * 3 + k).role.push(...c.ids));
    let order = 0;
    for (const row of block.slice(1)) {
      if (row.every(c => /signature|stamp/.test(letters(c.t)))) continue;
      const field = row.every(c => /^date\b/i.test(c.t)) ? 'date' : (['name', 'position'] as const)[order++];
      for (const c of row) {
        const n = b * 3 + column(c.x);
        const key = field ? `signatory-${n}-${field}` : '';
        // two cells of one box in a row (a name read as two words far apart) are one value
        if (keys.has(key)) give.set(key, [...(give.get(key) ?? []), ...c.ids]);
        else if (field && !keys.has(`signatory-${n}-name`)) box(n)[field].push(...c.ids);
        else spare.push(...c.ids);
      }
    }
  });
  if (!give.size) return [];
  const text = new Map(pieces.map(p => [p.key, p.text]));
  for (const r of people) reread(r, text.get(r.key) ?? '', give.get(r.key) ?? [], tokens, budget);
  const after = people[people.length - 1].key;
  const out: Extra[] = [];
  for (const [n, b] of [...paperOnly].sort((x, y) => x[0] - y[0])) {
    const ids = parts.flatMap(p => b[p]);
    if (!ids.length) continue;
    const lines = parts.map(p => b[p].map(i => tokens[i].t).join(' '));
    const all = ids.map(i => tokens[i].t).join(' ');
    out.push({after, letters: letters(all).length, text: all, tokens: ids, lines, lineLeft: parts.map(p => tokens[b[p][0]]?.b?.[0] ?? NaN), signatory: n});
  }
  if (spare.length) out.push(extraOf(after, spare, tokens));
  return out;
}

/** A list of head projects: `<list>-<n>`. */
const PROJECT_PIECE = /^(currentProjects|historyProjects|investmentProjectPlans)-\d+$/;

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
    const sign = all.filter(p => p.group === 'signoff').map(p => ({key: p.key, text: p.text}));
    // The other pieces of the part never reach into the sign-off: they are aligned with the words before its first head ("Propose by"), so an
    // empty competition table on the paper stays empty instead of taking the heads and stamp boxes of the sign-off.
    const signHead = sign.length ? readerLines(range(from, from + slice.length), tokens).find(l => SIGN_OFF_LINE.test(l.t.trim())) : undefined;
    const body = signHead ? slice.slice(0, Math.min(...signHead.ids) - from) : slice;
    const align = (list: DocPiece[]) => alignLetters(list.filter(p => p.group !== 'signoff').map(p => ({key: p.key, text: p.text})), body, budget);
    let there = all;
    let result = align(there);
    // A text printed under its own title is not on the paper when the title is not there and the words it got are mostly not its text: it takes
    // no words of the field above it. The title alone does not tell, the reader can leave a title out of the words.
    const absent = all.filter(p => {
      const title = p.ownTitle ? part.find(x => x.key === `${p.key}:label`) : undefined;
      if (!title || titleRead(title.text, tokens) || anchors.some(a => a.n === letters(title.text))) return false;
      return (result.pieces.find(r => r.key === p.key)?.similarity ?? 0) < SURE_SIMILARITY;
    });
    if (absent.length) {
      there = all.filter(p => !absent.includes(p));
      result = align(there);
      for (const p of absent) pieces.push(...alignLetters([{key: p.key, text: p.text}], [], budget).pieces);
    }
    let tail = 0;
    for (const p of result.pieces) if (p.tokens.length) tail = Math.max(tail, p.tokens[p.tokens.length - 1] + 1);
    // token numbers are relative to the slice: made absolute
    for (const p of result.pieces) p.tokens = p.tokens.map(t => t + from);
    for (const e of result.extras) e.tokens = e.tokens.map(t => t + from);
    let rest = result.extras.filter(e => !sign.length || e.tokens[0] < tail + from);
    joinHeads(result.pieces, there, tokens, budget);
    rest = tableByRows(result.pieces, part, body, from, tokens, rest, budget);
    rest = slikByEntities(result.pieces, part, from, from + slice.length, tokens, rest, budget);
    rest = bulletsByLines(result.pieces, part, tokens, rest, budget);
    if (bounded && !sign.length && (one || single(there)) && result.pieces.length === 1) rest = absorb(result.pieces[0], rest, tokens, labelTexts);
    for (const e of rest) if (e.after === null) e.after = lead;
    pieces.push(...result.pieces);
    extras.push(...rest);
    if (sign.length) {
      // the sign-off starts at its first head ("Propose by"): what stands between the last piece and it is not part of it (a competition row
      // the system has not)
      const head = readerLines(range(from + tail, from + slice.length), tokens).find(l => SIGN_OFF_LINE.test(l.t.trim()));
      const begin = head ? head.ids[0] - from : tail;
      const after = slice.slice(begin);
      let signStart = Infinity;
      const signed: PieceResult[] = [];
      for (const piece of sign) {
        const one = alignLetters([piece], after, budget).pieces[0];
        one.tokens = one.tokens.map(t => t + from + begin);
        if (one.tokens.length) signStart = Math.min(signStart, one.tokens[0]);
        signed.push(one);
      }
      if (head) {
        signStart = Math.min(signStart, from + begin);
        const before = signed.map(r => r.tokens.length);
        const spare = signGrid(signed, part, from + begin, from + slice.length, tokens, budget);
        extras.push(...spare);
        // the system has no signatory and the grid could not be read by place: the sign-off stays one text, not lost
        if (!spare.length && signed.every((r, k) => !r.total && !r.tokens.length && !before[k])) {
          const ids = range(from + begin, from + slice.length);
          if (ids.length) extras.push(extraOf(lead, ids, tokens));
        }
      }
      pieces.push(...signed);
      // text between the last piece and the sign-off that the system does not print (rows of a competition table the system has empty) is extra
      // text, not part of the sign-off
      if (Number.isFinite(signStart))
        for (const e of result.extras) {
          if (e.tokens[0] < tail + from) continue;
          const ids = e.tokens.filter(t => t < signStart);
          const text = ids.map(t => tokens[t].t).join(' ');
          if (!ids.length || letters(text).length < 3) continue;
          const lines = new Map<number, string[]>();
          const left = new Map<number, number>();
          for (const t of ids) {
            lines.set(tokens[t].l, [...(lines.get(tokens[t].l) || []), tokens[t].t]);
            if (Number.isFinite(tokens[t].b?.[0])) left.set(tokens[t].l, Math.min(left.get(tokens[t].l) ?? 1, tokens[t].b[0]));
          }
          extras.push({after: e.after ?? lead, letters: letters(text).length, text, tokens: ids, lines: [...lines.values()].map(w => w.join(' ')), lineLeft: [...lines.keys()].map(l => left.get(l) ?? NaN)});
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
  // a head project prints its head on a line of its own: the reading keeps that line apart, so the screen shows it the way the paper does
  for (const r of pieces) {
    if (!PROJECT_PIECE.test(r.key) || !r.tokens.length) continue;
    const lines = readerLines(r.tokens, tokens);
    if (lines.length > 1 && HEAD_LETTER.test(lines[0].t)) r.found = `${lines[0].t}\n${lines.slice(1).map(l => l.t).join(' ')}`;
  }
  for (const e of extras) withConfidence(e, tokens);
  return {pieces, extras, merged};
}
