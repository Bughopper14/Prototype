import {parseDocumentFileTypes, uploadFileTypes, type BusinessRule} from '@liugong/shared';
import type {Pool} from 'mysql2/promise';
import {CRM} from '../../../core/db/crm-tables';

/**
 * Which file types an upload takes, from the FILE business rules (packages/shared/src/field-rules.ts): the rules of the upload's form field,
 * else DEFAULT_UPLOAD_FILE_TYPES of the .env (PDF when empty). Kept in memory; a rule change drops it
 * (dropUploadFileTypes), and it is read again at most every 30 seconds in case the table was changed outside the app.
 */
type FileRule = Pick<BusinessRule, 'valueType' | 'operatorCode' | 'value'>;
type Cache = {byField: Map<string, FileRule[]>; at: number};

/** DEFAULT_UPLOAD_FILE_TYPES of apps/backend/.env, read once at start; empty or unknown types: PDF only. */
const DEFAULT_TYPES = parseDocumentFileTypes(process.env.DEFAULT_UPLOAD_FILE_TYPES ?? '');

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
  const [links] = await pool.query<any[]>(
    `SELECT l.form_field_code, br.value_type, br.operator_code, br.value
     FROM ${CRM.masterFormFieldBusinessRules} l
     JOIN ${CRM.masterBusinessRules} br ON br.code=l.business_rule_code AND br.is_active=1 AND br.value_type='FILE'`,
  );
  const byField = new Map<string, FileRule[]>();
  for (const r of links) {
    const list = byField.get(r.form_field_code) ?? [];
    list.push({valueType: r.value_type, operatorCode: r.operator_code, value: r.value});
    byField.set(r.form_field_code, list);
  }
  return {byField, at: Date.now()};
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
  return uploadFileTypes((fieldCode && c.byField.get(fieldCode)) || [], DEFAULT_TYPES);
}
