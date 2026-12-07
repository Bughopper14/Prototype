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

export type Extra = {after: string | null; letters: number; text: string; tokens: number[]};

export const letters = (s: string): string => s.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, '');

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
  return {pieces: out, extras};
}
