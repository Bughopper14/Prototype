/** Shared client-side table filtering helpers (search, multi-select, inclusive date range, dynamic stage options). */

export function normalizeSearchQuery(search: string): string {
  return search.trim().toLowerCase();
}

/** Returns true when normalized `query` is empty or appears in any of `fields`. */
export function matchesSearchFields(query: string, fields: ReadonlyArray<unknown>): boolean {
  const q = normalizeSearchQuery(query);
  if (!q) return true;
  const hay = fields.filter(Boolean).join(' ').toLowerCase();
  return hay.includes(q);
}

/** Checks whether `value` falls inside the inclusive `[from, to]` local-day range. */
export function matchesDateRange(
  value: Date | number | string | null | undefined,
  from: Date | null,
  to: Date | null,
): boolean {
  if (!from && !to) return true;
  if (value === null || value === undefined || value === '' || value === 0) return false;
  const ts = value instanceof Date ? value.getTime() : typeof value === 'number' ? value : new Date(value).getTime();
  if (!Number.isFinite(ts) || isNaN(ts)) return false;
  if (from) {
    const start = new Date(from);
    start.setHours(0, 0, 0, 0);
    if (ts < start.getTime()) return false;
  }
  if (to) {
    const end = new Date(to);
    end.setHours(23, 59, 59, 999);
    if (ts > end.getTime()) return false;
  }
  return true;
}

/**
 * Checks a multi-select filter. When `totalOptions` is provided, selecting all options behaves
 * identically to selecting none (rows without a value stay visible).
 */
export function matchesMultiSelect(
  selected: readonly string[],
  value: string | null | undefined,
  totalOptions?: number,
): boolean {
  if (!selected.length) return true;
  if (totalOptions !== undefined && selected.length >= totalOptions) return true;
  return Boolean(value && selected.includes(value));
}

/** Derives sorted unique stage filter labels from items, keeping `preferredOrder` first when present. */
export function deriveStageOptions<T>(
  items: readonly T[],
  getLabel: (item: T) => string | null | undefined,
  preferredOrder: readonly string[] = ['FAP', 'Pre-analysis', 'ICLF'],
): string[] {
  const present = Array.from(new Set(items.map(getLabel).filter((v): v is string => Boolean(v))));
  const preferred = preferredOrder.filter(label => present.includes(label));
  const rest = present.filter(label => !preferredOrder.includes(label)).sort((a, b) => a.localeCompare(b));
  return [...preferred, ...rest];
}
