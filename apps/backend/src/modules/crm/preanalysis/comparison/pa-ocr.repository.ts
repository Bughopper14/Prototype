import crypto from 'node:crypto';
import {Injectable} from '@nestjs/common';
import {CrmDatabase} from '../../../../core/db/crm-database';
import {CRM} from '../../../../core/db/crm-tables';
import {userName} from '../../../../core/db/user-names';
import {type UserId} from '../../../../core/db/user-id';
import {cleanRichText} from '../../../../core/sanitize-html';
import {newestSignedFileId} from '../newest-signed-file';
import type {PaRow, PaStatusDetail} from './pa-diff';

/** The date under a signatory box (pa-doc-fields.ts signatory-N-date): never compared. */
export const SIGNATORY_DATE = /^signatory-\d+-date$/;

/** Statuses of crm_preanalysis_document_ocr_comparisons that end the review: differences are no longer recomputed. */
export const FINAL_PA_COMPARISON = ['APPROVED'];

/** A stored row: what the comparison keeps of a PaRow (the kind is worked out again from the frozen form). */
export type StoredPaRow = Omit<PaRow, 'kind' | 'subSection'>;

/**
 * Comparison of the signed Pre-analysis document with the frozen form: one header per uploaded file (crm_preanalysis_document_ocr_comparisons) and
 * one row per piece that is not an exact match (crm_preanalysis_document_ocr_discrepancies): differences are OPEN (NOTED once the review is closed),
 * a free text that matched below 100 percent is ACCEPTED_SYSTEM (kept to show what the document says). Exact matches are rebuilt from the frozen form.
 */
@Injectable()
export class PaOcrRepository {
  constructor(private readonly db: CrmDatabase) {}

  /** The comparison of one file of the application; without `fileId`, the most recent one. */
  async read(applicationId: string, fileId?: string) {
    const [rows] = await this.db.pool.execute<any[]>(
      `SELECT * FROM ${CRM.preanalysisDocumentOcrComparisons} WHERE application_id=?${fileId ? ' AND document_file_id=?' : ''} ORDER BY created_at DESC LIMIT 1`,
      fileId ? [applicationId, fileId] : [applicationId],
    );
    const c = rows[0];
    if (!c) return null;
    const [all] = await this.db.pool.execute<any[]>(`SELECT * FROM ${CRM.preanalysisDocumentOcrDiscrepancies} WHERE comparison_id=? ORDER BY created_at,id`, [c.id]);
    // the signatory dates are not compared (user, 2026-12-16): a row a scan stored for one before is left out (also of hasDifferences)
    const stored = all.filter(d => !SIGNATORY_DATE.test(String(d.cell_key)));
    const toRow = (d: any): StoredPaRow => ({
      field: d.cell_key,
      label: d.field_label,
      section: d.section_name,
      oldValue: d.system_value ?? '',
      newValue: d.ocr_value ?? '',
      matched: d.resolution_status === 'ACCEPTED_SYSTEM',
      similarity: d.similarity === null || d.similarity === undefined ? 0 : Number(d.similarity),
      statusDetail: (d.status_detail || null) as PaStatusDetail,
    });
    return {
      id: c.id as string,
      fileId: c.document_file_id as string,
      status: c.comparison_status as string,
      hasDifferences: stored.some(d => d.resolution_status === 'OPEN'),
      pages: c.pages === null ? null : Number(c.pages),
      notReadCount: Number(c.not_read_count || 0),
      diffs: stored.filter(d => d.resolution_status === 'OPEN').map(toRow),
      notedDiffs: stored.filter(d => d.resolution_status === 'NOTED' || d.resolution_status === 'OVERRIDDEN_OCR').map(toRow),
      /** free texts that matched but are not letter for letter the same */
      nearMatches: stored.filter(d => d.resolution_status === 'ACCEPTED_SYSTEM').map(toRow),
      remarks: (c.remarks ?? '') as string,
      reviewedBy: await userName(c.reviewed_by),
      reviewedAt: c.reviewed_at,
      comparedAt: c.updated_at || c.created_at,
    };
  }

  /**
   * Stores the comparison of one file: the header and the rows (replacing earlier open ones; what was noted at a submit stays). Returns false and writes
   * nothing when the file was deleted or replaced while the scan ran, or when the stage was submitted meanwhile (`keepLocked`: the stage is locked and
   * its review is not reopened by a late result; the backfill of old files passes `ignoreLock`, which also takes a file that is history now).
   */
  async saveResult(applicationId: string, fileId: string, rows: PaRow[], by: UserId, pages: number | null, ignoreLock = false): Promise<boolean> {
    const open = rows.filter(r => !r.matched);
    const near = rows.filter(r => r.matched && r.similarity < 0.999);
    const notRead = open.filter(r => r.statusDetail === 'NOT_READ').length;
    return this.db.transaction(async conn => {
      // the file must still be the active one: delete and replace lock this row, so a result is stored before them (and cleared by `clear` after) or not at all
      if (!ignoreLock) {
        if (!(await this.lockActiveFile(conn, applicationId, fileId))) return false;
        const [[form]] = await conn.query<any[]>(`SELECT is_preanalysis_form_locked AS locked FROM ${CRM.preanalysisForms} WHERE application_id=? FOR UPDATE`, [applicationId]);
        if (form && Number(form.locked)) return false;
      }
      const [old] = await conn.execute<any[]>(`SELECT id,comparison_status FROM ${CRM.preanalysisDocumentOcrComparisons} WHERE document_file_id=? FOR UPDATE`, [fileId]);
      // the review was closed while the scan ran: its decision stands (checked here, under the row lock)
      if (old.length && FINAL_PA_COMPARISON.includes(old[0].comparison_status)) return false;
      const status = open.length ? 'HAS_DIFFERENCES' : 'MATCHED';
      let id: string;
      if (old.length) {
        id = old[0].id;
        await conn.execute(
          `UPDATE ${CRM.preanalysisDocumentOcrComparisons} SET comparison_status=?,has_differences=?,pages=?,not_read_count=?,updated_by=?,updated_at=CURRENT_TIMESTAMP(3) WHERE id=?`,
          [status, open.length ? 1 : 0, pages, notRead, by, id],
        );
        await conn.execute(`DELETE FROM ${CRM.preanalysisDocumentOcrDiscrepancies} WHERE comparison_id=? AND resolution_status IN ('OPEN','ACCEPTED_SYSTEM')`, [id]);
      } else {
        id = crypto.randomUUID();
        await conn.execute(
          `INSERT INTO ${CRM.preanalysisDocumentOcrComparisons} (id,application_id,document_file_id,comparison_status,has_differences,pages,not_read_count,created_by) VALUES (?,?,?,?,?,?,?,?)`,
          [id, applicationId, fileId, status, open.length ? 1 : 0, pages, notRead, by],
        );
      }
      const [noted] = await conn.execute<any[]>(`SELECT cell_key FROM ${CRM.preanalysisDocumentOcrDiscrepancies} WHERE comparison_id=?`, [id]);
      const taken = new Set<string>(noted.map(r => r.cell_key));
      const insert = async (d: PaRow, resolution: 'OPEN' | 'ACCEPTED_SYSTEM') => {
        if (taken.has(d.field)) return;
        taken.add(d.field);
        await conn.execute(
          `INSERT INTO ${CRM.preanalysisDocumentOcrDiscrepancies}
             (id,comparison_id,section_name,cell_key,field_label,system_value,ocr_value,similarity,status_detail,resolution_status) VALUES (?,?,?,?,?,?,?,?,?,?)`,
          [crypto.randomUUID(), id, d.section, d.field, d.label.slice(0, 200), d.oldValue || null, d.newValue || null, Number(d.similarity.toFixed(4)), d.statusDetail, resolution],
        );
      };
      for (const d of open) await insert(d, 'OPEN');
      for (const d of near) await insert(d, 'ACCEPTED_SYSTEM');
      return true;
    });
  }

  /** Locks the row of a file of the application when it is still active (not deleted, not replaced); false when it is gone. */
  async lockActiveFile(conn: any, applicationId: string, fileId: string): Promise<boolean> {
    const [rows] = await conn.query(`SELECT id FROM ${CRM.applicationDocumentFiles} WHERE id=? AND application_id=? AND deleted_at IS NULL AND is_active=1 FOR UPDATE`, [fileId, applicationId]);
    return (rows as any[]).length > 0;
  }

  /** Saves the remarks of a file's comparison; false when the file has no comparison (nothing was scanned yet), so nothing was stored. */
  async saveRemarks(applicationId: string, fileId: string, remarks: string, by: UserId): Promise<boolean> {
    const [done] = await this.db.pool.execute<any>(
      `UPDATE ${CRM.preanalysisDocumentOcrComparisons} SET remarks=?,updated_by=?,updated_at=updated_at WHERE application_id=? AND document_file_id=? AND comparison_status<>'APPROVED'`,
      [cleanRichText(remarks), by, applicationId, fileId],
    );
    return Number(done.affectedRows) > 0;
  }

  /** Closes the review of a file as APPROVED (the signed document was handed in): open differences stay as NOTED; remarks, when given, replace the saved ones. */
  async close(applicationId: string, fileId: string, remarks: string | undefined, by: UserId) {
    await this.db.transaction(conn => this.closeIn(conn, applicationId, fileId, remarks, by));
  }

  /** The same inside the transaction of the caller (the submit of the Pre-analysis stage), for the newest signed file that was compared. */
  async closeCurrent(conn: any, applicationId: string, remarks: string | undefined, by: UserId) {
    const newest = await newestSignedFileId(conn, applicationId);
    if (!newest) return;
    const [rows] = await conn.query(
      `SELECT c.document_file_id FROM ${CRM.preanalysisDocumentOcrComparisons} c WHERE c.application_id=? AND c.document_file_id=? AND c.comparison_status IN ('HAS_DIFFERENCES','MATCHED','APPROVED')`,
      [applicationId, newest],
    );
    for (const r of rows as any[]) await this.closeIn(conn, applicationId, r.document_file_id, remarks, by);
  }

  private async closeIn(conn: any, applicationId: string, fileId: string, remarks: string | undefined, by: UserId) {
    {
      const [rows] = await conn.execute(`SELECT id FROM ${CRM.preanalysisDocumentOcrComparisons} WHERE application_id=? AND document_file_id=? FOR UPDATE`, [applicationId, fileId]);
      for (const r of rows as any[]) {
        await conn.execute(
          `UPDATE ${CRM.preanalysisDocumentOcrComparisons} SET comparison_status='APPROVED',has_differences=0,remarks=COALESCE(?,remarks),reviewed_by=?,reviewed_at=CURRENT_TIMESTAMP(3),updated_by=? WHERE id=?`,
          [remarks?.trim() ? cleanRichText(remarks) : null, by, by, r.id],
        );
        await conn.execute(`UPDATE ${CRM.preanalysisDocumentOcrDiscrepancies} SET resolution_status='NOTED' WHERE comparison_id=? AND resolution_status='OPEN'`, [r.id]);
      }
    }
  }

  /** A signed file was removed: its comparison is removed with it. */
  async clear(fileId: string) {
    await this.db.pool.execute(
      `DELETE d FROM ${CRM.preanalysisDocumentOcrDiscrepancies} d JOIN ${CRM.preanalysisDocumentOcrComparisons} c ON c.id=d.comparison_id WHERE c.document_file_id=?`,
      [fileId],
    );
    await this.db.pool.execute(`DELETE FROM ${CRM.preanalysisDocumentOcrComparisons} WHERE document_file_id=?`, [fileId]);
  }
}
