import {parseDocumentFileTypes, uploadFileTypes, type BusinessRule} from '@liugong/shared';
import type {Pool} from 'mysql2/promise';
import {CRM} from '../../../core/db/crm-tables';

/**
 * Which file types an upload takes, from the FILE business rules (packages/shared/src/field-rules.ts): the rules of the upload's form field,
 * else the active rule switched on as "Default for all uploads", else DEFAULT_DOCUMENT_FILE_TYPES. Kept in memory; a rule change drops it
 * (dropUploadFileTypes), and it is read again at most every 30 seconds in case the table was changed outside the app.
 */
type FileRule = Pick<BusinessRule, 'valueType' | 'operatorCode' | 'value'>;
type Cache = {defaultTypes: string[]; byField: Map<string, FileRule[]>; at: number};

const MAX_AGE_MS = 30_000;
let cache: Cache | null = null;
let loading: Promise<Cache> | null = null;
/** Counts the drops: a load that started before a rule change is used once but not kept. */
let generation = 0;

export function dropUploadFileTypes() {
  generation++;
  cache = null;
  loading = null;
}

async function load(pool: Pool): Promise<Cache> {
  const [defaults] = await pool.query<any[]>(
    `SELECT value FROM ${CRM.masterBusinessRules} WHERE value_type='FILE' AND is_active=1 AND is_upload_default=1 LIMIT 1`,
  );
  const [links] = await pool.query<any[]>(
    `SELECT l.form_field_code, br.value_type, br.operator_code, br.value
     FROM ${CRM.masterFormFieldBusinessRules} l
     JOIN ${CRM.masterBusinessRules} br ON br.id=l.business_rule_id AND br.is_active=1 AND br.value_type='FILE'`,
  );
  const byField = new Map<string, FileRule[]>();
  for (const r of links) {
    const list = byField.get(r.form_field_code) ?? [];
    list.push({valueType: r.value_type, operatorCode: r.operator_code, value: r.value});
    byField.set(r.form_field_code, list);
  }
  return {defaultTypes: parseDocumentFileTypes(defaults[0]?.value ?? ''), byField, at: Date.now()};
}

async function current(pool: Pool): Promise<Cache> {
  if (cache && Date.now() - cache.at < MAX_AGE_MS) return cache;
  const started = generation;
  const pending = (loading ??= load(pool));
  try {
    const loaded = await pending;
    if (started === generation) cache = loaded;
    return loaded;
  } finally {
    if (loading === pending) loading = null;
  }
}

/** The file types an upload takes: of the form field `fieldCode` when it has FILE rules, else the default. */
export async function allowedUploadTypes(pool: Pool, fieldCode?: string): Promise<string[]> {
  const c = await current(pool);
  return uploadFileTypes((fieldCode && c.byField.get(fieldCode)) || [], c.defaultTypes);
}
