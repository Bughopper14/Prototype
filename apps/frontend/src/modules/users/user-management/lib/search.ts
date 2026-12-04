/** Case-insensitive multi-field row filter for User Management tables. */
export function filterRows<T>(rows: T[], query: string, fieldsOf: (row: T) => unknown[]): T[] {
  const term = query.trim().toLowerCase();
  if (!term) return rows;
  return rows.filter(row =>
    fieldsOf(row).some(val => String(val ?? '').toLowerCase().includes(term)),
  );
}
