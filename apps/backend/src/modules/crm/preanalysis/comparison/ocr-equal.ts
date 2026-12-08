/**
 * A scan read by OCR mixes up characters that look alike: "XII" comes back as "XI1" or "X11", "Financial" as "Financia1", a dash or a comma
 * between words as a "1" ("Joang 1 Balikpapan"). A reading that differs from the expected text only in this way is the same text, not a
 * difference on the document. Only for OCR: the text layer of a digital PDF is compared exactly.
 *
 * Never forgiven: one digit read as another digit, a letter as another letter (other than i / l), a character more or less (other than a
 * punctuation mark that became a thin "1" or vanished).
 */

/** Characters a scan reads one for the other, each mapped to one stand-in. */
const LOOK_ALIKE: Record<string, string> = {o: '0', '0': '0', i: '1', l: '1', '1': '1', s: '5', '5': '5', z: '2', '2': '2', b: '8', '8': '8'};
const same = (ch: string) => LOOK_ALIKE[ch] ?? ch;

/** Punctuation a scan may read as a thin "1" or leave out. */
const THIN = new Set(['-', '–', '—', ',', '/', '|', '.', ':', ';', "'", '!']);

type Item = {ch: string} | {thin: true};

/** A character of another script (the recognizer sometimes returns a Chinese sign for a smudged "0" or "-"): it says nothing about the text. */
const FOREIGN = /[\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}\p{Script=Hangul}]/u;

function items(text: string): Item[] {
  const out: Item[] = [];
  for (const ch of text.normalize('NFKC').toLowerCase()) {
    if (/[\p{L}\p{N}]/u.test(ch)) out.push({ch: same(ch)});
    else if (THIN.has(ch)) out.push({thin: true});
  }
  return out;
}

/** Longest text (in letters) compared this way: a longer one is free text and follows the free text rule. */
const MAX_LETTERS = 600;

/** Is `found` (an OCR reading) the same text as `expected`, up to look-alike characters? */
export function ocrEqual(expected: string, found: string): boolean {
  return ocrCompare(expected, found) === 'same';
}

/**
 * 'same': equal up to look-alike characters. 'unsure': equal only when the characters a scan could not read (a sign of another script, a dash
 * read as "8") are taken as what the system says: the reading cannot tell, so the field is "Not read", never a match. 'different' otherwise.
 */
export function ocrCompare(expected: string, found: string): 'same' | 'unsure' | 'different' {
  // one capital read as two letters, small and capital ("kvV" for "kV"): a letter never stands that way in a real word
  found = found.replace(/(\p{Ll})(\p{Lu})/gu, (pair, small: string, capital: string) => (small.toUpperCase() === capital ? capital : pair));
  if (fits(expected, found, false)) return 'same';
  return fits(expected, found, true) ? 'unsure' : 'different';
}

function fits(expected: string, found: string, loose: boolean): boolean {
  const e = items(expected);
  const f = items(found).flatMap(x => ('ch' in x ? [x.ch] : []));
  if (e.length > MAX_LETTERS || f.length > MAX_LETTERS) return false;
  const unread = (ch: string) => loose && FOREIGN.test(ch);
  // can[j]: the expected items so far match the first j found characters
  let can = new Uint8Array(f.length + 1);
  can[0] = 1;
  for (const item of e) {
    const next = new Uint8Array(f.length + 1);
    for (let j = 0; j <= f.length; j++) {
      if (!can[j]) continue;
      if ('ch' in item) {
        if (j < f.length && (f[j] === item.ch || unread(f[j]))) next[j + 1] = 1;
      } else {
        next[j] = 1;
        if (j < f.length && (f[j] === '1' || (loose && (f[j] === '8' || unread(f[j]))))) next[j + 1] = 1;
      }
    }
    can = next;
  }
  return can[f.length] === 1;
}

/**
 * Free text only (a rich text field, a long text field, a project line; never a number, a date, a name or an NPWP). The user decided on
 * 2026-12-08 that the usual slips of a scan are the same text: a doubled letter ("ssampai"), "rn" read as "m" and "m" as "rn" or "rm"
 * ("pemah", "estirmated"), and in a word of 5 letters or more one letter missing ("Balkpapan") or one letter read as another. One letter
 * more ("sampbai") is not forgiven (user, 2026-12-08). At most one slip
 * a word; a digit is never forgiven ("20019" for 2019 stays a difference), so a figure that changed is always seen.
 */
export function slipEqual(expected: string, found: string): boolean {
  found = found.replace(/(\p{Ll})(\p{Lu})/gu, (pair, small: string, capital: string) => (small.toUpperCase() === capital ? capital : pair));
  type E = {ch: string; letter: boolean; word: number; long: boolean} | {thin: true; word: number};
  const e: E[] = [];
  let word = 0;
  const lengths: number[] = [];
  for (const ch of expected.normalize('NFKC').toLowerCase()) {
    if (/\s/.test(ch)) {
      if (lengths[word]) word++;
      continue;
    }
    if (/[\p{L}\p{N}]/u.test(ch)) {
      e.push({ch: same(ch), letter: /\p{L}/u.test(ch), word, long: false});
      lengths[word] = (lengths[word] || 0) + 1;
    } else if (THIN.has(ch)) e.push({thin: true, word});
  }
  for (const item of e) if ('ch' in item) item.long = (lengths[item.word] || 0) >= 5;
  const f: {ch: string; letter: boolean}[] = [];
  for (const ch of found.normalize('NFKC').toLowerCase()) if (/[\p{L}\p{N}]/u.test(ch)) f.push({ch: same(ch), letter: /\p{L}/u.test(ch)});
  if (e.length > MAX_LETTERS || f.length > MAX_LETTERS) return false;
  // reach[i][j][u]: the first i expected items match the first j found characters, u: the word of item i already used its slip
  const width = f.length + 1;
  const reach = Array.from({length: e.length + 1}, () => new Uint8Array(width * 2));
  reach[0][0] = 1;
  const set = (i: number, j: number, u: number) => {
    if (i <= e.length && j <= f.length) reach[i][j * 2 + u] = 1;
  };
  for (let i = 0; i < e.length; i++) {
    const item = e[i];
    const newWord = i > 0 && e[i - 1].word !== item.word;
    for (let j = 0; j <= f.length; j++)
      for (let u = 0; u < 2; u++) {
        if (!reach[i][j * 2 + u]) continue;
        const used = newWord ? 0 : u;
        if (!('ch' in item)) {
          set(i + 1, j, used);
          if (j < f.length && f[j].ch === '1') set(i + 1, j + 1, used);
          continue;
        }
        const here = f[j];
        if (here && here.ch === item.ch) set(i + 1, j + 1, used);
        if (!item.letter || used) continue;
        // a doubled letter
        if (here && here.ch === item.ch && f[j + 1]?.ch === item.ch) set(i + 1, j + 2, 1);
        // "m" read as "rn" or "rm"
        if (item.ch === 'm' && here?.ch === 'r' && (f[j + 1]?.ch === 'n' || f[j + 1]?.ch === 'm')) set(i + 1, j + 2, 1);
        // "rn" read as "m"
        const next = e[i + 1];
        if (item.ch === 'r' && next && 'ch' in next && next.ch === 'n' && next.word === item.word && here?.ch === 'm') set(i + 2, j + 1, 1);
        if (!item.long) continue;
        // one letter missing, or read as another letter (one letter more is not forgiven, user 2026-12-08)
        set(i + 1, j, 1);
        if (here?.letter) set(i + 1, j + 1, 1);
      }
  }
  return !!(reach[e.length][f.length * 2] || reach[e.length][f.length * 2 + 1]);
}

/** The words of a text without the ones a scan makes of a dash or a comma standing alone ("1", "l", "I"). */
export const withoutThinWords = (text: string) =>
  text
    .normalize('NFKC')
    .split(/\s+/)
    .filter(w => !/^[1lI|]$/.test(w))
    .join(' ');
