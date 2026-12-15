import {parseDocumentFileTypes, uploadFileTypes, type BusinessRule} from '@liugong/shared';
import type {Pool} from 'mysql2/promise';
import {CRM} from '../../../core/db/crm-tables';

/**
 * Which file types an upload takes, from the FILE business rules (packages/shared/src/field-rules.ts): the rules of the upload's form field,
 * else DEFAULT_UPLOAD_FILE_TYPES of the .env (PDF when empty). Kept in memory; a rule change drops it
 * (dropUploadFileTypes), and it is read again at most every 30 seconds in case the table was changed outside the app.
 */
type FileRule = Pick<BusinessRule, 'valueType' | 'operatorCode' | 'value'>;
type Cache = {byField: Map<string, FileRule[]>; defaultTypes: string[]; at: number};

/** Fallback when a form field has no FILE business rule: FALLBACK_DOCUMENT_FILETYPE (or DEFAULT_UPLOAD_FILE_TYPES) in apps/backend/.env. */
const RAW_ENV_DEFAULT = (process.env.FALLBACK_DOCUMENT_FILETYPE ?? process.env.DEFAULT_UPLOAD_FILE_TYPES ?? '').trim();
const HAS_ENV_DEFAULT = RAW_ENV_DEFAULT.length > 0;
const ENV_DEFAULT_TYPES = parseDocumentFileTypes(RAW_ENV_DEFAULT);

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
  let defaultTypes = ENV_DEFAULT_TYPES;
  if (!HAS_ENV_DEFAULT) {
    const [defaultRuleRows] = await pool.query<any[]>(
      `SELECT value FROM ${CRM.masterBusinessRules} WHERE code='DEFAULT-FILE-TYPES' AND is_active=1 AND value_type='FILE' LIMIT 1`,
    );
    defaultTypes = defaultRuleRows[0]?.value ? parseDocumentFileTypes(defaultRuleRows[0].value) : ENV_DEFAULT_TYPES;
  }
  const byField = new Map<string, FileRule[]>();
  for (const r of links) {
    const list = byField.get(r.form_field_code) ?? [];
    list.push({valueType: r.value_type, operatorCode: r.operator_code, value: r.value});
    byField.set(r.form_field_code, list);
  }
  return {byField, defaultTypes, at: Date.now()};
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
