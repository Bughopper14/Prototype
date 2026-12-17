/** What the FAP says for the Pre-Analysis, and which fields of a stored form take it over. Pure functions: no database. */
import {PA_FAP_FIELDS} from '@liugong/shared';
import {createBlankPreAnalysisData} from './defaults';
import {FORM_COLUMN, toWrite} from './form-mapping';

type Values = Record<string, unknown>;

/** The columns of crm_preanalysis_forms that follow the FAP. */
export const FAP_COLUMNS = PA_FAP_FIELDS.map(key => FORM_COLUMN[key]);

/** The values of those columns for an application, written as a new form stores them. `app` has names for its area and PIC position, not ids. */
export function fapValues(app: any): Values {
  const {header} = toWrite(createBlankPreAnalysisData(app));
  return Object.fromEntries(FAP_COLUMNS.map(column => [column, header[column] ?? null]));
}

/** The text a user reads: the editor wraps the same words in markup. Amounts are compared as numbers ("1000.00" is 1000). */
function readable(column: string, value: unknown): string {
  if (value === null || value === undefined || value === '') return '';
  if (column.endsWith('_amount')) return String(Number(value));
  return String(value)
    .replace(/<br\s*\/?>|<\/(p|div|li)>/gi, ' ')
    .replace(/<[^>]*>/g, '')
    .replace(/&nbsp;|&#160;/g, ' ')
    .replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&#39;/g, "'").replace(/&amp;/g, '&')
    .replace(/\s+/g, ' ')
    .trim();
}

/**
 * The columns to change after a save of the FAP. `before` and `after` are its values around the save.
 *  - a form nobody saved yet (userSaved false) holds no work of a user: it takes every value of the FAP
 *  - otherwise only what the save changed, and only where the form still has the FAP value or nothing: what the user typed stays
 */
export function followFap(stored: Values, userSaved: boolean, before: Values, after: Values): Values {
  const changes: Values = {};
  for (const column of FAP_COLUMNS) {
    const [has, was, now] = [stored[column], before[column], after[column]].map(v => readable(column, v));
    if (has === now) continue;
    if (!userSaved || (was !== now && (has === was || has === ''))) changes[column] = after[column] ?? null;
  }
  return changes;
}
