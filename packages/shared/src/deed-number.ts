/** "No. 19 / 2016" for a deed number; does not repeat the prefix when the stored number already starts with it. */
export function deedNoLabel(deedNumber: unknown): string {
  const n = String(deedNumber ?? '').trim();
  if (!n) return '';
  return /^no\.?\s/i.test(n) ? n : `No. ${n}`;
}
