/**
 * Spreadsheet export safety. A text cell that starts with = + - @ tab or carriage return is read by Excel as a formula,
 * so a company name such as "=HYPERLINK(...)" would run when the file is opened. Such text gets a leading apostrophe.
 * Numbers are left as they are (a negative amount is not a formula).
 */
const FORMULA_START = /^[=+\-@\t\r]/;

export function neutralizeFormula<T>(value: T): T | string {
  return typeof value === 'string' && FORMULA_START.test(value) ? `'${value}` : value;
}

/** The rows for XLSX.utils.json_to_sheet with every text value made safe. */
export function safeSheetRows<T extends Record<string, unknown>>(rows: T[]): T[] {
  return rows.map(row => Object.fromEntries(Object.entries(row).map(([key, value]) => [key, neutralizeFormula(value)])) as T);
}
