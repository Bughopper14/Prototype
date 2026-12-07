/** Same-site path check for redirects and links. Pure. */

const hasControlChar = (v: string) => [...v].some(c => c.charCodeAt(0) < 32 || c.charCodeAt(0) === 127);

/** True for a path on this site: starts with a single "/" (not "//" or "/\"), no control characters. */
export function isSameSitePath(value: unknown): value is string {
  return typeof value === 'string' && /^\/(?![/\\])/.test(value) && !hasControlChar(value);
}

/** The path when it is same-site, else the fallback. */
export function safeSameSitePath(value: unknown, fallback = '/gallery'): string {
  return isSameSitePath(value) ? value : fallback;
}

/** True for a same-site path or an absolute http(s) address (for application links). */
export function isSafeAppLink(value: unknown): value is string {
  if (isSameSitePath(value)) return true;
  if (typeof value !== 'string') return false;
  try {
    const u = new URL(value);
    return u.protocol === 'http:' || u.protocol === 'https:';
  } catch {
    return false;
  }
}
