import {normalizeUploadDocumentCode, parseDocumentFileTypes, uploadFileTypes, type BusinessRule} from '@liugong/shared';
import type {Pool} from 'mysql2/promise';
import {CRM} from '../../../core/db/crm-tables';

/**
 * Which file types an upload takes, strictly from the active FILE business rules attached to its document type
 * (`crm_master_document_type_business_rules`, with `OTHER` for custom typed documents). Without an active FILE rule,
 * returns `[]` so the upload is refused until a rule is set. Kept in memory; a rule change drops it
 * (`dropUploadFileTypes`), and it is read again at most every 30 seconds in case the table was changed outside the app.
 */
type FileRule = Pick<BusinessRule, 'valueType' | 'operatorCode' | 'value'>;
type Cache = {byDocument: Map<string, FileRule[]>; knownCodes: Set<string>; at: number};

/** Optional fallback when a document type has no active FILE business rule attached: FALLBACK_DOCUMENT_FILETYPE in apps/backend/.env. */
const RAW_ENV_FALLBACK = (process.env.FALLBACK_DOCUMENT_FILETYPE ?? '').trim();
const ENV_FALLBACK_TYPES = RAW_ENV_FALLBACK ? parseDocumentFileTypes(RAW_ENV_FALLBACK) : [];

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
  const [docs, links] = await Promise.all([
    pool.query<any[]>(`SELECT code FROM ${CRM.masterDocumentTypes}`).then(([r]) => r),
    pool
      .query<any[]>(
        `SELECT l.document_code, br.value_type, br.operator_code, br.value
         FROM ${CRM.masterDocumentTypeBusinessRules} l
         JOIN ${CRM.masterBusinessRules} br ON br.code=l.business_rule_code AND br.is_active=1 AND br.value_type='FILE'`,
      )
      .then(([r]) => r),
  ]);
  const knownCodes = new Set<string>(docs.map(d => String(d.code).toUpperCase()));
  const byDocument = new Map<string, FileRule[]>();
  for (const r of links) {
    const code = String(r.document_code).toUpperCase();
    const list = byDocument.get(code) ?? [];
    list.push({valueType: r.value_type, operatorCode: r.operator_code, value: r.value});
    byDocument.set(code, list);
  }
  return {byDocument, knownCodes, at: Date.now()};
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

/** The file types an upload takes: strictly from `documentCode` (or `OTHER` for custom typed documents); `[]` when no FILE rule is attached. */
export async function allowedUploadTypes(pool: Pool, documentCode?: string | null): Promise<string[]> {
  const c = await current(pool);
  const resolved = normalizeUploadDocumentCode(documentCode, c.knownCodes);
  const allowed = uploadFileTypes((resolved && c.byDocument.get(resolved)) || []);
  return allowed.length ? allowed : ENV_FALLBACK_TYPES;
}
