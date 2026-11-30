/**
 * One standard for every code of the workflow layer (workflow, group, stage, document, department, authority), used by the backend and
 * the frontend so a code looks the same everywhere.
 *
 * A code is trimmed, upper-case, and every run of characters that are not a letter or digit becomes ONE hyphen (never an underscore).
 * Because codes never contain an underscore, the underscore is free to separate the parts of an authority name.
 */
export const toCode = (value: unknown): string =>
  String(value ?? '')
    .trim()
    .toUpperCase()
    .replace(/[^A-Z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');

/**
 * RFC4122 v4 compliant UUID generator that works reliably across all browser contexts
 * (including non-secure HTTP / LAN IPs) and Node environments without throwing.
 */
export function safeUUID(): string {
  const c = (globalThis as {crypto?: {randomUUID?: () => string; getRandomValues?: (arr: Uint8Array) => Uint8Array}}).crypto;
  if (c && typeof c.randomUUID === 'function') {
    return c.randomUUID();
  }
  return 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, ch => {
    let r = 0;
    if (c && typeof c.getRandomValues === 'function') {
      const buf = new Uint8Array(1);
      c.getRandomValues(buf);
      r = buf[0] & 15;
    } else {
      r = (Math.random() * 16) | 0;
    }
    const v = ch === 'x' ? r : (r & 0x3) | 0x8;
    return v.toString(16);
  });
}

