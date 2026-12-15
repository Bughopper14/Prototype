import type {Pool} from 'mysql2/promise';
import {CRM} from '../../../core/db/crm-tables';
import type {VisibleApplicationRow} from '../applications/application-visibility';

/**
 * Extracts the application folder name from a storage key (`crm/<application number>/<file>` or legacy `<application number>/<file>`).
 */
export function applicationFolderFromStorageKey(key: string): string {
  const parts = String(key || '')
    .replace(/\\/g, '/')
    .replace(/^documents\//i, '')
    .split('/')
    .filter(Boolean);
  if (parts[0]?.toLowerCase() === 'crm') return parts[1] || '';
  return parts[0] || '';
}

/**
 * The application a stored file (`crm/<application number>/<file>` under STORAGE_ROOT) belongs to, so GET /documents can apply the same visibility
 * rule as the application page (BUG-001). First the row that stores the path (live file, frozen file, frozen FAP upload, Pre-analysis QA document),
 * else the folder name as application number (user, 2026-12-08). Null when neither is found.
 */
export async function applicationOfStoredFile(pool: Pool, key: string): Promise<VisibleApplicationRow | null> {
  const keys = [key, `documents/${key}`];
  const [rows] = await pool.query<any[]>(
    `SELECT application_id AS id FROM ${CRM.applicationDocumentFiles} WHERE storage_path IN (?)
     UNION ALL SELECT source_application_id FROM ${CRM.frozenApplicationDocumentFiles} WHERE storage_path IN (?)
     UNION ALL SELECT source_application_id FROM ${CRM.frozenFapApplications} WHERE uploaded_fap_file_path IN (?)
     UNION ALL SELECT application_id FROM ${CRM.preanalysisForms} WHERE qa_document_path IN (?)
     UNION ALL SELECT source_application_id FROM ${CRM.frozenPreanalysisForms} WHERE qa_document_path IN (?)
     LIMIT 1`,
    [keys, keys, keys, keys, keys],
  );
  const id = rows[0]?.id ? String(rows[0].id) : null;
  const folder = applicationFolderFromStorageKey(key);
  const [[app]] = await pool.query<any[]>(
    id
      ? `SELECT id, workflow_freeze_id, created_by, mkt_pic_id FROM ${CRM.applications} WHERE id=? AND deleted_at IS NULL LIMIT 1`
      : `SELECT id, workflow_freeze_id, created_by, mkt_pic_id FROM ${CRM.applications} WHERE application_number=? AND deleted_at IS NULL LIMIT 1`,
    [id ?? folder],
  );
  return app ?? null;
}
