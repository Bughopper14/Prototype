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

/** The words of a text without the ones a scan makes of a dash or a comma standing alone ("1", "l", "I"). */
export const withoutThinWords = (text: string) =>
  text
    .normalize('NFKC')
    .split(/\s+/)
    .filter(w => !/^[1lI|]$/.test(w))
    .join(' ');
