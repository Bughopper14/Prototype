import path from 'node:path';
import {detectDocumentFileType, documentFileTypeMime} from '@liugong/shared';
import {Inject, Injectable} from '@nestjs/common';
import {CrmDatabase} from '../../../core/db/crm-database';
import {CRM} from '../../../core/db/crm-tables';
import {type UserId} from '../../../core/db/user-id';
import {StorageService} from '../../../core/storage';
import {DocumentsRepository} from './documents.repository';

/**
 * A file that comes in through a form (the QA document of the Pre-analysis form) is also a file of the document checklist: this keeps the checklist in step with
 * the form. The file is stored once (the form and the checklist row point at the same storage key). Safe to run again: it only acts when the two differ.
 */
@Injectable()
export class FormFileChecklist {
  constructor(
    // explicit tokens: the backfill script runs under tsx, which does not emit the constructor types Nest reads
    @Inject(CrmDatabase) private readonly db: CrmDatabase,
    @Inject(DocumentsRepository) private readonly documents: DocumentsRepository,
    @Inject(StorageService) private readonly storage: StorageService,
  ) {}

  /**
   * `key` is the file the form holds now (null when it holds none). A new key becomes the active file of the checklist row of `documentCode` (the row is added to the
   * application's checklist when its workflow has none, see ensureMasterChecklistRow); a file never submitted is replaced, a submitted one stays as history. A null key
   * takes the active file away the same way. `submitted` is the set of files that were ever submitted (submittedFiles of the application).
   * Returns the keys the checklist has taken over (the caller must not move those to the bin itself).
   */
  async sync(applicationId: string, documentCode: string, key: string | null, by: UserId, submitted?: Set<string>): Promise<{handled: Set<string>}> {
    const out = await this.db.transaction(async conn => {
      const row = await this.documents.checklistRow(conn, applicationId, documentCode);
      const [active] = row
        ? await conn.execute<any[]>(
            `SELECT id,storage_path FROM ${CRM.applicationDocumentFiles} WHERE checklist_id=? AND stakeholder_id IS NULL AND deleted_at IS NULL AND is_active=1 FOR UPDATE`,
            [row.id],
          )
        : [[]];
      if (!key) {
        const binMoves: {id: string; storagePath: string}[] = [];
        for (const f of active) binMoves.push(...(await this.documents.retireFormFile(conn, applicationId, f.id, by)).binMoves);
        return {binMoves, taken: active.map((f: any) => f.storage_path as string)};
      }
      if (active.some((f: any) => f.storage_path === key)) return {binMoves: [], taken: [key]};
      const size = (await this.storage.read(key)).length;
      const target = row || (await this.documents.ensureMasterChecklistRow(conn, applicationId, documentCode, by));
      const fileName = path.basename(key);
      const type = detectDocumentFileType(fileName);
      const saved = await this.documents.addFile(
        conn,
        applicationId,
        target.id,
        {fileName, originalFileName: null, storagePath: key, size, mimeType: (type && documentFileTypeMime(type)) || 'application/octet-stream'},
        by,
        {mode: 'SINGLE_DOC', plainReplace: true, submitted},
      );
      return {binMoves: saved.binMoves, taken: [key, ...active.map((f: any) => f.storage_path as string)]};
    });
    // the files of a plain replace go to the bin after the commit, never inside the transaction
    await this.documents.moveRemovedToBin(out.binMoves, k => this.storage.moveToBin(k));
    return {handled: new Set(out.taken)};
  }
}
