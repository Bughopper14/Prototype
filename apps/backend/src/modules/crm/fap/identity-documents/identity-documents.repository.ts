import {Injectable} from '@nestjs/common';
import {CrmDatabase} from '../../../../core/db/crm-database';
import {CRM} from '../../../../core/db/crm-tables';
import type {PoolConnection} from 'mysql2/promise';

type Conn = Pick<PoolConnection, 'query' | 'execute'>;

/** The identity documents of a stakeholder, by the name their file starts with (`<JENIS>_<application number>_<NNN>`, see documentBase). */
export const IDENTITY_FILE_PREFIX: Record<string, string> = {ktp: 'KTP_', npwp:'NPWPSTAKEHOLDER_', passport: 'PASSPORT_', kitas: 'KITAS_'};
export const IDENTITY_TYPES = Object.keys(IDENTITY_FILE_PREFIX);

/** Stakeholders and the files of their identity documents (crm_application_document_files.stakeholder_id). */
@Injectable()
export class IdentityDocumentsRepository {
  constructor(private readonly db: CrmDatabase) {}

  /** The id of the application with this number (not deleted), or null. */
  async applicationIdOfNumber(applicationNumber: string): Promise<string | null> {
    const [rows] = await this.db.pool.execute<any[]>(
      `SELECT id FROM ${CRM.applications} WHERE application_number = ? AND deleted_at IS NULL LIMIT 1`,
      [applicationNumber],
    );
    return rows[0]?.id ?? null;
  }

  /** The number of the application with this id, or null when there is none (deleted ones included, as before). */
  async applicationNumberOfId(applicationId: string): Promise<string | null> {
    const [rows] = await this.db.pool.execute<any[]>(`SELECT application_number FROM ${CRM.applications} WHERE id = ? LIMIT 1`, [applicationId]);
    return rows[0]?.application_number ?? null;
  }

  /** The frozen workflow of an application (not deleted), or null. Runs on the connection of the caller's transaction. */
  async workflowFreezeIdOf(conn: Conn, applicationId: string): Promise<string | null> {
    const [[app]] = await conn.execute<any[]>(`SELECT workflow_freeze_id FROM ${CRM.applications} WHERE id=? AND deleted_at IS NULL LIMIT 1`, [applicationId]);
    return app?.workflow_freeze_id ?? null;
  }

  /** The first stage of a frozen workflow in the order the workflow shows them (the numbers start at 1 again in every group). */
  async firstStageOf(conn: Conn, workflowFreezeId: string): Promise<{code: string; department_code: string | null} | undefined> {
    const [[stage]] = await conn.execute<any[]>(
      `SELECT s.code, s.department_code FROM ${CRM.frozenWorkflowStages} s
       JOIN ${CRM.frozenWorkflowStageGroups} g ON g.workflow_freeze_id=s.workflow_freeze_id AND g.code=s.group_code
       WHERE s.workflow_freeze_id=? ORDER BY g.sort_order,g.name,s.sort_order,s.name LIMIT 1`,
      [workflowFreezeId],
    );
    return stage;
  }

  /** The stage's document row of a frozen workflow (is_default tells whether it is on the checklist by default), or undefined. */
  async stageDocumentOf(conn: Conn, workflowFreezeId: string, stageCode: string, documentCode: string): Promise<{is_default: number} | undefined> {
    const [[row]] = await conn.execute<any[]>(
      `SELECT is_default FROM ${CRM.frozenWorkflowStageDocuments} WHERE workflow_freeze_id=? AND stage_code=? AND document_code=? LIMIT 1`,
      [workflowFreezeId, stageCode, documentCode],
    );
    return row;
  }

  /** The active override that removed a document from a stage's checklist, or null. */
  async activeRemoveOverrideId(conn: Conn, applicationId: string, stageCode: string, documentCode: string): Promise<string | null> {
    const [[removed]] = await conn.execute<any[]>(
      `SELECT id FROM ${CRM.applicationDocumentOverrides} WHERE application_id=? AND stage_code=? AND document_code=? AND action='REMOVE' AND is_active=1 LIMIT 1`,
      [applicationId, stageCode, documentCode],
    );
    return removed?.id ?? null;
  }

  /** Whether the document code is in the document master list. */
  async masterDocumentTypeExists(conn: Conn, documentCode: string): Promise<boolean> {
    const [[master]] = await conn.execute<any[]>(`SELECT id FROM ${CRM.masterDocumentTypes} WHERE code=? LIMIT 1`, [documentCode]);
    return !!master;
  }

  /** The checklist row an override created, or null. */
  async checklistIdOfOverride(conn: Conn, applicationId: string, overrideId: string): Promise<string | null> {
    const [[created]] = await conn.execute<any[]>(
      `SELECT id FROM ${CRM.applicationDocumentChecklists} WHERE application_id=? AND override_id=? LIMIT 1`,
      [applicationId, overrideId],
    );
    return created?.id ?? null;
  }

  /** The stage and document code a stored file was filed under, or undefined (also when the lookup fails: the file is already filed). */
  async filedChecklistOf(applicationId: string, storagePath: string): Promise<{stage_code: string; document_code: string; document_name: string | null} | undefined> {
    try {
      const [[row]] = await this.db.pool.query<any[]>(
        `SELECT c.stage_code,c.document_code,t.name AS document_name FROM ${CRM.applicationDocumentFiles} f JOIN ${CRM.applicationDocumentChecklists} c ON c.id=f.checklist_id
         LEFT JOIN ${CRM.masterDocumentTypes} t ON t.code=c.document_code
         WHERE f.application_id=? AND f.storage_path=? LIMIT 1`,
        [applicationId, storagePath],
      );
      return row;
    } catch {
      return undefined;
    }
  }

  /** The application number of a saved stakeholder, or null when there is no such stakeholder. */
  async applicationNumberOf(stakeholderId: string): Promise<string | null> {
    const [rows] = await this.db.pool.execute<any[]>(
      `SELECT a.application_number FROM ${CRM.fapLegalStakeholders} s JOIN ${CRM.applications} a ON a.id=s.application_id AND a.deleted_at IS NULL WHERE s.id=?`,
      [stakeholderId],
    );
    return rows[0]?.application_number ?? null;
  }

  /**
   * 1-based incremental sequence number of a stakeholder within its application (1, 2, 3, ... with no leading zeros),
   * ordered deterministically by creation time and id so stored filenames identify which stakeholder owns each document.
   */
  async stakeholderSequenceOf(stakeholderId: string): Promise<number | null> {
    const [rows] = await this.db.pool.execute<any[]>(
      `SELECT s.id
       FROM ${CRM.fapLegalStakeholders} s
       WHERE s.application_id = (
         SELECT application_id FROM ${CRM.fapLegalStakeholders} WHERE id=? LIMIT 1
       )
         AND s.deleted_at IS NULL
       ORDER BY s.created_at ASC, s.id ASC`,
      [stakeholderId],
    );
    const idx = rows.findIndex(r => String(r.id) === String(stakeholderId));
    return idx >= 0 ? idx + 1 : null;
  }

  /** Records whose document a stored file is. */
  async setOwner(storagePath: string, stakeholderId: string) {
    await this.db.pool.execute(`UPDATE ${CRM.applicationDocumentFiles} SET stakeholder_id=? WHERE storage_path=?`, [stakeholderId, storagePath]);
  }

  /** The newest active file of one identity document of a stakeholder. */
  async latestFile(stakeholderId: string, docType: string) {
    const [rows] = await this.db.pool.execute<any[]>(
      `SELECT file_name,storage_path,mime_type FROM ${CRM.applicationDocumentFiles}
       WHERE stakeholder_id=? AND deleted_at IS NULL AND is_active=1 AND file_name LIKE ? ORDER BY uploaded_at DESC,created_at DESC LIMIT 1`,
      [stakeholderId, `${IDENTITY_FILE_PREFIX[docType].replace(/_/g, '\\_')}%`],
    );
    return rows[0] ? {fileName: rows[0].file_name as string, storagePath: rows[0].storage_path as string, mimeType: rows[0].mime_type as string} : null;
  }
}
