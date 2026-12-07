import type {PoolConnection} from 'mysql2/promise';
import {CRM} from '../../../core/db/crm-tables';
import {PA_DOCUMENT} from '../applications/constants';

/** The newest active file of the signed Pre-analysis of an application (null when none was uploaded): the one a stage submit and a freeze are about. */
export async function newestSignedFileId(conn: Pick<PoolConnection, 'query'>, applicationId: string): Promise<string | null> {
  const [rows] = await conn.query<any[]>(
    `SELECT f.id FROM ${CRM.applicationDocumentFiles} f
     JOIN ${CRM.applicationDocumentChecklists} c ON c.id=f.checklist_id
     JOIN ${CRM.masterDocumentTypes} t ON t.id=c.document_type_id AND t.code=?
     WHERE f.application_id=? AND f.deleted_at IS NULL AND f.is_active=1 ORDER BY f.uploaded_at DESC,f.created_at DESC,f.id DESC LIMIT 1`,
    [PA_DOCUMENT, applicationId],
  );
  return rows[0]?.id ?? null;
}
