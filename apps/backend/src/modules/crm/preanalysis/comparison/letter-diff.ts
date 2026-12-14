/**
 * Letter level alignment of the signed Pre-analysis document with the expected document text (the comparison of PA-D1).
 *
 * The signed document is read (OCR or text layer) into one stream of words in reading order. The expected text is built from the frozen form in the
 * same print order, cut in pieces (one per field, list cell or free text) that each have a key. Both are reduced to letters and digits only and
 * aligned with a longest common subsequence, so glued or split words, other spacing, other punctuation and page breaks never matter. The alignment
 * says, per piece: how many of its letters were found, which words of the document belong to it, and what the document has in between that the
 * system does not (extra text, for example an added table row).
 */

export type ObsToken = {t: string; n: string; c: number; p: number; b: number[]; l: number};
export type Piece = {key: string; text: string};

export type PieceResult = {
  key: string;
  /** letters and digits of the expected text */
  total: number;
  /** of those, found in the document in the right order */
  matched: number;
  /** letters of the document taken as the (wrong) reading of this piece */
  assigned: number;
  /** 2 * matched / (total + assigned), 1 when both are empty */
  similarity: number;
  /** the words of the document that belong to this piece, in reading order */
  found: string;
  tokens: number[];
  /** mean OCR confidence of those words (1 for a text layer), null when there are none */
  confidence: number | null;
  /** true when the search for this piece's letters was given up (the work budget): what it did not find is "not read", not "missing" */
  skipped: boolean;
};

export type Extra = {
  after: string | null;
  letters: number;
  text: string;
  tokens: number[];
  /** the same words, one entry per printed line */
  lines?: string[];
  /** where each of those lines starts on its page (0..1 of the width): the SLIK terms print in a box, a little right of the notes */
  lineLeft?: number[];
  /** a signatory box only the signed document has (its number from 0): `lines` are its head, name, position and date */
  signatory?: number;
  /** the mean read confidence of its words (0..1); unknown when the reader gives none */
  confidence?: number;
};

/** The read confidence two letters need to count as a word: the same bar as a value that counts as read (pa-diff NOT_READ_CONFIDENCE). */
const SPECK_CONFIDENCE = 0.6;

/**
 * A speck read as a letter or two (a photo, a stamp edge) is not text. Two letters read with confidence are a word ("OK", "No"); one letter,
 * or two read with low confidence, is a speck.
 */
export function isSpeck(e: Pick<Extra, 'letters' | 'confidence'>): boolean {
  return e.letters < 2 || (e.letters < 3 && (e.confidence ?? 0) < SPECK_CONFIDENCE);
}

/** Words further apart than this (part of the page width) are in another column, not the next word of a sentence. */
const COLUMN_GAP = 0.05;

/**
 * Text behind a field that belongs to it: on the same printed line, or a longer sentence that goes on over the next lines of the same column.
 * A sentence has ordinary word spacing; the columns of a table (the sign-off boxes) are far apart.
 */
function continues(observed: ObsToken[], field: number[], extra: number[], line: number): boolean {
  if (extra.every(i => observed[i].l === line)) return true;
  const lines = [...new Set(extra.map(i => observed[i].l))].sort((x, y) => x - y);
  if (lines[0] !== line || !lines.every((l, k) => l === line + k)) return false;
  const left = Math.min(...field.map(i => observed[i].b[0])) - 0.01;
  const last = field[field.length - 1];
  return lines.every(l => {
    const row = [...(l === line ? [last] : []), ...extra.filter(i => observed[i].l === l)].sort((x, y) => observed[x].b[0] - observed[y].b[0]);
    if (l !== line && observed[row[0]].b[0] < left) return false;
    return row.every((i, k) => k === 0 || observed[i].b[0] - observed[row[k - 1]].b[2] < COLUMN_GAP);
  });
}

export const letters = (s: string): string => s.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, '');

/** The words that a printed table or the sign-off boxes repeat: text made only of these (and numbers beside them) is not a difference. */
const HEADER_WORDS = new Set(
  'year milestone row labels sum of plafon interest rate aspect assessment notes asset category brand qty finco effective purpose recommendation signature stamp date no propose reviewed approved by'.split(' '),
);
export const onlyHeaderWords = (text: string) => {
  const words = text.toLowerCase().replace(/[^\p{L}\p{N}\s]+/gu, ' ').split(/\s+/).filter(w => w && !/^\d+$/.test(w));
  return words.length > 0 && words.every(w => HEADER_WORDS.has(w));
};

type Match = {eMatch: Int32Array; oMatch: Int32Array};

/**
 * The most work one alignment may do, counted in cells of the n x m table of the block search. One range is searched only up to MAX_RANGE_CELLS cells
 * (a 12,000 x 12,000 gap), and one document up to `cells` in all (about a second): what is above the budget is not searched, the pieces in it are "not read".
 * Without a budget a bad scan (few anchors) could make the search 90,000 x 90,000 steps and block the whole API.
 */
export const MAX_RANGE_CELLS = 1.5e8;
export const DOCUMENT_CELLS = 4e8;
export type AlignBudget = {cells: number};
export const newBudget = (cells = DOCUMENT_CELLS): AlignBudget => ({cells});

/** A string of letter codes, built in chunks (String.fromCharCode(...codes) throws RangeError from about 120,000 arguments). */
export function codesToString(codes: Int32Array, from = 0, to = codes.length): string {
  const CHUNK = 8192;
  let out = '';
  for (let i = from; i < to; i += CHUNK) out += String.fromCharCode.apply(null, codes.subarray(i, Math.min(to, i + CHUNK)) as unknown as number[]);
  return out;
}

/** Shortest run of letters that counts as a reading (shorter ones are chance, see the notes in alignLetters). */
const MIN_RUN = 3;
/** Gaps up to this many letters on both sides are searched again with single letters. */
const SMALL_GAP = 40;

/**
 * Anchors the longest run of letters the two texts share, then does the same left and right of it (the way difflib works). A run is a real
 * reading, so a word that is missing is not "found" in scattered letters of its neighbours, which a plain longest common subsequence would do.
 * Ties go to the run that sits closest to the diagonal (the same place in both texts).
 */
function lcs(
  E: Int32Array,
  O: Int32Array,
  pieceStart: Uint8Array,
  eMatch: Int32Array,
  oMatch: Int32Array,
  ranges: [number, number, number, number][],
  budget: AlignBudget,
  skipped: [number, number][],
  minRun = MIN_RUN,
): Match {
  const stack = [...ranges];
  while (stack.length) {
    const [e0, e1, o0, o1] = stack.pop()!;
    const n = e1 - e0;
    const m = o1 - o0;
    if (n < minRun || m < minRun) continue;
    // too much work for this range or for what is left of the budget: given up, the expected letters in it stay unmatched
    if (n * m > MAX_RANGE_CELLS || n * m > budget.cells) {
      skipped.push([e0, e1]);
      continue;
    }
    budget.cells -= n * m;
    let prev = new Int32Array(m + 1);
    let cur = new Int32Array(m + 1);
    let best = 0;
    let bi = 0;
    let bj = 0;
    let bdev = Infinity;
    for (let i = 1; i <= n; i++) {
      const ei = E[e0 + i - 1];
      cur[0] = 0;
      for (let j = 1; j <= m; j++) {
        if (ei === O[o0 + j - 1]) {
          // a run stops at the start of a piece: it never carries letters of one field into the next
          const len = (pieceStart[e0 + i - 1] ? 0 : prev[j - 1]) + 1;
          cur[j] = len;
          if (len >= best) {
            const dev = Math.abs(i - len - (j - len));
            if (len > best || dev < bdev) {
              best = len;
              bi = i;
              bj = j;
              bdev = dev;
            }
          }
        } else cur[j] = 0;
      }
      const swap = prev;
      prev = cur;
      cur = swap;
    }
    if (best < minRun) continue;
    const es = e0 + bi - best;
    const os = o0 + bj - best;
    for (let k = 0; k < best; k++) {
      eMatch[es + k] = os + k;
      oMatch[os + k] = es + k;
    }
    stack.push([e0, es, o0, os], [es + best, e1, os + best, o1]);
  }
  return {eMatch, oMatch};
}

export function alignLetters(pieces: Piece[], observed: ObsToken[], budget: AlignBudget = newBudget()): {pieces: PieceResult[]; extras: Extra[]} {
  const eChars: number[] = [];
  const eOwner: number[] = [];
  pieces.forEach((p, idx) => {
    for (const ch of Array.from(letters(p.text))) {
      eChars.push(ch.codePointAt(0)!);
      eOwner.push(idx);
    }
  });
  const oChars: number[] = [];
  const oToken: number[] = [];
  observed.forEach((tok, idx) => {
    for (const ch of Array.from(letters(tok.n || tok.t))) {
      oChars.push(ch.codePointAt(0)!);
      oToken.push(idx);
    }
  });

  const pieceStart = new Uint8Array(eChars.length);
  eOwner.forEach((o, e) => {
    if (e === 0 || eOwner[e - 1] !== o) pieceStart[e] = 1;
  });
  const E = Int32Array.from(eChars);
  const O = Int32Array.from(oChars);
  const eMatch = new Int32Array(E.length).fill(-1);
  const oMatch = new Int32Array(O.length).fill(-1);
  // Fast path: a piece that is in the document as it is (most of them) is anchored directly; the block search only runs between those anchors.
  const ranges: [number, number, number, number][] = [];
  const astral = O.some(c => c > 0xffff) || E.some(c => c > 0xffff);
  if (astral) ranges.push([0, E.length, 0, O.length]);
  else {
    const oStr = codesToString(O);
    {
      let e = 0;
      let eGap = 0;
      let oc = 0;
      let ocGap = 0;
      while (e < E.length) {
        const owner = eOwner[e];
        let end = e;
        while (end < E.length && eOwner[end] === owner) end++;
        const len = end - e;
        let hit = -1;
        if (len >= 8) {
          const text = codesToString(E, e, end);
          const at = oStr.indexOf(text, oc);
          if (at >= 0 && (len >= 20 || at - oc <= 400)) hit = at;
        }
        if (hit >= 0) {
          if (e > eGap || hit > ocGap) ranges.push([eGap, e, ocGap, hit]);
          for (let k = 0; k < len; k++) {
            eMatch[e + k] = hit + k;
            oMatch[hit + k] = e + k;
          }
          oc = hit + len;
          eGap = end;
          ocGap = oc;
        }
        e = end;
      }
      ranges.push([eGap, E.length, ocGap, O.length]);
    }
  }
  const skipped: [number, number][] = [];
  lcs(E, O, pieceStart, eMatch, oMatch, ranges, budget, skipped);
  // Small gaps between anchors (a one letter quantity, a rate "8.5", Yes / No): there a single letter is a reading, since the neighbours fix the place.
  {
    const small: [number, number, number, number][] = [];
    let e = 0;
    let o = 0;
    for (let k = 0; k <= E.length; k++) {
      if (k === E.length || eMatch[k] >= 0) {
        const oEnd = k === E.length ? O.length : eMatch[k];
        // the piece sits at the start of its gap: only as many observed letters as it could have (a misread is a little longer or shorter)
        if (k > e && oEnd > o && k - e <= SMALL_GAP) small.push([e, k, o, Math.min(oEnd, o + (k - e) * 3 + 12)]);
        if (k < E.length) {
          e = k + 1;
          o = eMatch[k] + 1;
        }
      }
    }
    if (small.length) lcs(E, O, pieceStart, eMatch, oMatch, small, budget, skipped, 1);
  }

  const total = new Array<number>(pieces.length).fill(0);
  const matched = new Array<number>(pieces.length).fill(0);
  const assigned = new Array<number>(pieces.length).fill(0);
  const tokens = pieces.map(() => new Set<number>());
  for (const o of eOwner) total[o]++;
  // a run can spill over the edge of a neighbour piece ("...perusahaan" + "20" of the next year): a long piece that kept only a few letters was not found
  const kept = new Array<number>(pieces.length).fill(0);
  eMatch.forEach((o, e) => o >= 0 && kept[eOwner[e]]++);
  eMatch.forEach((o, e) => {
    const p = eOwner[e];
    if (o >= 0 && kept[p] <= MIN_RUN && total[p] > 6) eMatch[e] = -1;
  });
  const extras: Extra[] = [];
  // the pieces that still have letters in a range that was given up
  const unsearched = new Set<number>();
  for (const [e0, e1] of skipped) for (let e = e0; e < e1; e++) if (eMatch[e] < 0) unsearched.add(eOwner[e]);

  const takeObserved = (from: number, to: number, owner: number) => {
    for (let k = from; k < to; k++) tokens[owner].add(oToken[k]);
  };

  /** What lies between two matched letters: the expected letters that were not found and the observed letters that match nothing. */
  const gap = (e0: number, e1: number, o0: number, o1: number, prevOwner: number | null) => {
    const owners: number[] = [];
    const counts = new Map<number, number>();
    for (let e = e0; e < e1; e++) {
      const p = eOwner[e];
      if (!counts.has(p)) owners.push(p);
      counts.set(p, (counts.get(p) || 0) + 1);
    }
    const spare = o1 - o0;
    if (!spare) return;
    if (!owners.length) {
      const set = new Set<number>();
      for (let k = o0; k < o1; k++) set.add(oToken[k]);
      const ids = [...set].sort((a, b) => a - b);
      const last = extras[extras.length - 1];
      const after = prevOwner === null ? null : pieces[prevOwner].key;
      const text = ids.map(i => observed[i].t).join(' ');
      if (last && last.after === after && last.tokens[last.tokens.length - 1] >= ids[0] - 1) {
        last.letters += spare;
        last.tokens.push(...ids.filter(i => !last.tokens.includes(i)));
        last.text = last.tokens.map(i => observed[i].t).join(' ');
      } else extras.push({after, letters: spare, text, tokens: ids});
      return;
    }
    // The document says something where the system has something else: shared out by the size of what is missing. A piece cannot take much more
    // than it expected (a misread, not a whole block): the rest of the gap is extra text.
    const missing = e1 - e0;
    const capacity = Math.min(spare, missing * 3 + 12);
    let used = 0;
    let done = 0;
    for (const p of owners) {
      done += counts.get(p)!;
      const upto = Math.round((capacity * done) / missing);
      if (upto > used) {
        takeObserved(o0 + used, o0 + upto, p);
        assigned[p] += upto - used;
        used = upto;
      }
    }
    if (spare > capacity) {
      const set = new Set<number>();
      for (let k = o0 + capacity; k < o1; k++) set.add(oToken[k]);
      const ids = [...set].sort((a, b) => a - b);
      extras.push({after: pieces[owners[owners.length - 1]].key, letters: spare - capacity, text: ids.map(i => observed[i].t).join(' '), tokens: ids});
    }
  };

  let ei = 0;
  let oi = 0;
  let lastOwner: number | null = null;
  for (let e = 0; e < eChars.length; e++) {
    const o = eMatch[e];
    if (o < 0) continue;
    gap(ei, e, oi, o, lastOwner);
    matched[eOwner[e]]++;
    assigned[eOwner[e]]++;
    tokens[eOwner[e]].add(oToken[o]);
    ei = e + 1;
    oi = o + 1;
    lastOwner = eOwner[e];
  }
  gap(ei, eChars.length, oi, oChars.length, lastOwner);

  const out = pieces.map((p, idx): PieceResult => {
    const ids = [...tokens[idx]].sort((a, b) => a - b);
    const conf = ids.length ? ids.reduce((s, i) => s + (observed[i].c ?? 1), 0) / ids.length : null;
    const denom = total[idx] + assigned[idx];
    return {
      key: p.key,
      total: total[idx],
      matched: matched[idx],
      assigned: assigned[idx],
      similarity: denom === 0 ? 1 : (2 * matched[idx]) / denom,
      found: ids.map(i => observed[i].t).join(' '),
      tokens: ids,
      confidence: conf === null ? null : Math.round(conf * 1000) / 1000,
      skipped: unsearched.has(idx),
    };
  });
  // A word that a field already holds is not extra text too (a word is cut when a longer value is shared out between fields), and what stands on
  // the same printed line behind a field belongs to the value of that field ("... Finance" + "dan BCA Finance"), not to a row of its own.
  const used = new Set<number>(out.flatMap(p => p.tokens));
  const kept2: Extra[] = [];
  for (const e of extras) {
    const free = e.tokens.filter(i => !used.has(i));
    // letters of a word a field holds that match nothing ("10.5" where the system has "10"): they are part of that field's reading, so it is not
    // equal any more; dropping them would hide a change made inside one word
    const held = e.tokens.filter(i => used.has(i));
    if (held.length) {
      const inHeld = Math.max(0, e.letters - letters(free.map(i => observed[i].t).join(' ')).length);
      const holder = out.find(p => p.tokens.includes(held[0]));
      if (holder && inHeld) {
        holder.assigned += inHeld;
        holder.similarity = (2 * holder.matched) / (holder.total + holder.assigned);
      }
    }
    if (!free.length) continue;
    if (free.length < e.tokens.length) {
      e.tokens = free;
      e.text = free.map(i => observed[i].t).join(' ');
      e.letters = Math.min(e.letters, letters(e.text).length);
    }
    // words in the middle of a field's own text (a sentence written again with other words) are part of that value
    const holder = out.find(p => p.total && !p.key.endsWith(':head') && p.tokens.length > 1 && e.tokens.every(i => i > p.tokens[0] && i < p.tokens[p.tokens.length - 1]));
    if (holder) {
      holder.tokens = [...holder.tokens, ...e.tokens].sort((a, b) => a - b);
      holder.found = holder.tokens.map(i => observed[i].t).join(' ');
      holder.assigned += e.letters;
      holder.similarity = (2 * holder.matched) / (holder.total + holder.assigned);
      continue;
    }
    const field = e.after && !e.after.endsWith(':head') ? out.find(p => p.key === e.after) : undefined;
    const line = field?.tokens.length ? observed[field.tokens[field.tokens.length - 1]].l : undefined;
    if (field && field.total && line !== undefined && e.letters >= 3 && !onlyHeaderWords(e.text) && continues(observed, field.tokens, e.tokens, line)) {
      field.tokens.push(...e.tokens);
      field.found = `${field.found} ${e.text}`;
      field.assigned += e.letters;
      field.similarity = (2 * field.matched) / (field.total + field.assigned);
      continue;
    }
    // what stands on the same printed line right in front of the next field (the lender name before a changed plafond of that table row) belongs to
    // it, when that field is the very next piece (no piece without a reading in between, whose text it could be)
    const at = e.after === null ? 0 : out.findIndex(p => p.key === e.after) + 1;
    const next = at > 0 || e.after === null ? out[at] : undefined;
    const nextLine = next?.tokens.length ? observed[next.tokens[0]].l : undefined;
    if (next && next.total && !next.key.endsWith(':head') && nextLine !== undefined && e.letters >= 3 && !onlyHeaderWords(e.text) && e.tokens.every(i => i < next.tokens[0] && observed[i].l === nextLine)) {
      next.tokens = [...e.tokens, ...next.tokens].sort((x, y) => x - y);
      next.found = next.tokens.map(i => observed[i].t).join(' ');
      next.assigned += e.letters;
      next.similarity = (2 * next.matched) / (next.total + next.assigned);
      continue;
    }
    kept2.push(e);
  }
  for (const e of kept2) {
    const lines = new Map<number, string[]>();
    const left = new Map<number, number>();
    for (const i of [...e.tokens].sort((a, b) => a - b)) {
      const o = observed[i];
      lines.set(o.l, [...(lines.get(o.l) || []), o.t]);
      if (Number.isFinite(o.b?.[0])) left.set(o.l, Math.min(left.get(o.l) ?? 1, o.b[0]));
    }
    e.lines = [...lines.values()].map(words => words.join(' '));
    e.lineLeft = [...lines.keys()].map(l => left.get(l) ?? NaN);
  }
  return {pieces: out, extras: kept2};
}
