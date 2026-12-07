import {Controller, Delete, Get, Post, Res} from '@nestjs/common';
import {strToU8, zipSync} from 'fflate';
import {CRM} from '../../core/db/crm-tables';
import {CrmDatabase} from '../../core/db/crm-database';
import {Problem, ensure} from '../../core/domain';
import {API_PREFIX, ApiReq, type ApiRequest, type ApiResponse} from '../../core/http/api-request';
import {StorageService} from '../../core/storage';
import {itemOfDocument, recordActivity} from '../activity/activity-log';
import {ApplicationsService} from '../applications/applications.service';
import {requireAuthority, signFileToken, verifyFileToken} from '../auth/session';
import {APPLICATION_VIEW_AUTHORITIES, assertCanViewApplication} from '../applications/application-visibility';
import {FapComparisonService} from '../fap/fap-comparison.service';
import {FapFreezeRepository} from '../fap/fap-freeze.repository';
import {submittedFiles} from '../applications/workflow/file-approval';
import {
  isImageDocumentFile,
  isPdfFile,
  screenOfForm,
} from '@liugong/shared';
import {validateUploadedDocumentFile} from './document-file-validation';
import {DocumentsRepository, FAP_DOCUMENT_CODE} from './documents.repository';
import {userId} from '../../core/db/user-id';

@Controller(API_PREFIX)
export class DocumentsController {
  constructor(
    private readonly db: CrmDatabase,
    private readonly applications: ApplicationsService,
    private readonly documents: DocumentsRepository,
    private readonly comparisons: FapComparisonService,
    private readonly storage: StorageService,
    private readonly freezes: FapFreezeRepository,
  ) {}

  @Get('document-desk')
  documentDesk(@ApiReq() req: ApiRequest, @Res() res: ApiResponse) {
    requireAuthority(req.actor, 'CRM_DOCUMENT-DESK_VIEW');
    return this.documents.desk(req.actor);
  }

  /** An upload from the Document Checklist (or the Inbox): a document that has to come in through its own screen is refused. */
  @Post('applications/:id/documents/upload')
  upload(@ApiReq() req: ApiRequest, @Res() res: ApiResponse) {
    return this.receive(req, res, 'CHECKLIST');
  }

  /** The signed FAP uploaded on the Document Comparison tab, the only way it comes in. */
  @Post('applications/:id/fap-document/upload')
  uploadFap(@ApiReq() req: ApiRequest, @Res() res: ApiResponse) {
    return this.receive(req, res, 'COMPARISON');
  }

  /** A deed file uploaded in Legal (the deed editor or its approval dialog), the only way it comes in. */
  @Post('applications/:id/deed-document/upload')
  uploadDeed(@ApiReq() req: ApiRequest, @Res() res: ApiResponse) {
    return this.receive(req, res, 'LEGAL');
  }

  private async receive(req: ApiRequest, res: ApiResponse, screen: 'CHECKLIST' | 'COMPARISON' | 'LEGAL') {
    requireAuthority(
      req.actor,
      'CRM_DOCUMENT_UPLOAD',
      'CRM_CUSTOMER-PIC_EDIT',
      'CRM_LEGAL_EDIT',
      'CRM_STAKEHOLDER_EDIT',
      'CRM_APPLICATION_CREATE',
      'CRM_APPLICATION_EDIT',
    );
    const id = req.params.id;
    const file = req.file;
    ensure(file, 'Choose a file');
    const current = await this.applications.detailOr404(id, req.actor);
    const subType = String(req.body.subType || req.body.sub_type || '').trim().toUpperCase();
    const row = await this.documents.checklistRow(this.db.pool, id, String(req.body.checklistId || req.body.documentCode || ''));
    const code = String(row?.code || req.body.documentCode || '').toUpperCase();
    const validated = validateUploadedDocumentFile(file);
    // A closed document takes nothing new, administrators included (see applications/workflow/file-locks).
    const rowLocked = row
      ? (current.documentChecks as any[]).some(d => d.id === row.id && d.addLocked)
      : (current.documentChecks as any[]).some(d => String(d.documentCode).toUpperCase() === code && d.addLocked);
    ensure(!rowLocked, 'This document is locked. Nothing can be added or replaced.', 409);
    if (!row && code === 'DEED') {
      const canAddDeed = !current.fapStageApproved || ((current.legal?.deeds || []) as any[]).some((d: any) => !d.frozen);
      ensure(canAddDeed, 'The FAP stage is approved, so no new deed file can be uploaded.', 409);
    }
    if (row && row.approval_status === 'IN_APPROVAL') {
      throw new Problem(409, 'The document is in approval, so no new file can be uploaded.');
    }
    const checklistCode = (row?.code || String(req.body.documentCode || req.body.checklistId || '')).toUpperCase();
    // the FAP has one signed file: it is not replaced while an approval about it runs, nor after the FAP stage is approved
    if (checklistCode === FAP_DOCUMENT_CODE && (current.documentChecks as any[]).some(d => d.documentCode === FAP_DOCUMENT_CODE && d.replaceLocked)) {
      throw new Problem(409, 'The FAP document is in approval or the FAP stage is approved, so it cannot be replaced.');
    }
    // the Document Comparison approval is about the signed FAP file: it cannot change while that approval runs
    if (checklistCode === FAP_DOCUMENT_CODE && (await this.documents.comparisonRunning(id))) {
      throw new Problem(409, 'The document is in approval, so no new file can be uploaded.');
    }
    // which documents only come in through their form is set in crm_master_mapping_documents (block_manual_upload)
    const mappings = await this.documents.mappings();
    if (screen === 'COMPARISON') ensure(checklistCode === FAP_DOCUMENT_CODE, 'Only the FAP document can be uploaded here.', 422);
    else if (screen === 'LEGAL') ensure(checklistCode === 'DEED', 'Only deed documents can be uploaded here.', 422);
    else if (mappings.get(checklistCode)?.blockManualUpload || mappings.get(subType)?.blockManualUpload) {
      throw new Problem(
        422,
        checklistCode === FAP_DOCUMENT_CODE
          ? 'The FAP document can only be uploaded through Document Comparison.'
          : 'This document cannot be uploaded manually in the Document Checklist. Upload it through its form (Customer / Legal / Stakeholders).',
      );
    }

    let jenisDoc = subType;
    if (!jenisDoc) {
      if (checklistCode === 'NPWP') {
        jenisDoc = 'NPWPUSAHA';
      } else if (checklistCode === 'NIB') {
        jenisDoc = 'NIB';
      } else {
        jenisDoc = checklistCode.replace(/[^A-Z0-9_]/g, '') || 'DOC';
      }
    }

    let appNumber = current.applicationNumber || current.application_number;
    if (!appNumber) {
      const [appRows] = await this.db.pool.execute<any[]>(
        `SELECT application_number FROM ${CRM.applications} WHERE id = ? LIMIT 1`,
        [id],
      );
      appNumber = appRows[0]?.application_number || id;
    }

    // For FAP uploads, verify it is an actual FAP form before saving to storage/DB (also reuses the OCR result so it is scanned only once).
    let preExtractedFap: Record<string, any> | null = null;
    if (checklistCode === FAP_DOCUMENT_CODE || jenisDoc === FAP_DOCUMENT_CODE) {
      preExtractedFap = await this.comparisons.validateFapUpload(file.originalname, file.buffer);
    }

    // ONE copy, under the folder of the application, named <JENIS>_<application number>_<NNN>; the name the user uploaded is kept in the database only, never shown.
    const storedExt = validated.extension;
    const storedMime = validated.mimeType;
    const stored = await this.storage.saveDocument(appNumber, jenisDoc, storedExt, file.buffer);
    const fileName = stored.fileName;
    const storagePath = stored.key;
    const by = userId(req.actor);
    const isSingleDoc = checklistCode === FAP_DOCUMENT_CODE || jenisDoc === FAP_DOCUMENT_CODE;
    let saved!: {id: string; checklistId: string; documentCode: string; removed: string[]};
    try {
    saved = await this.db.transaction(async conn => {
      const targetRow =
        row || (code === 'DEED' ? await this.documents.ensureMasterChecklistRow(conn, id, code, by) : null);
      const targetKey = targetRow?.id || String(req.body.checklistId || req.body.documentCode || '');
      return this.documents.addFile(
        conn,
        id,
        targetKey,
        {fileName, originalFileName: String(file.originalname || '').slice(0, 255) || null, storagePath, size: file.size, mimeType: storedMime},
        by,
        isSingleDoc ? {mode: 'SINGLE_DOC', toBin: key => this.storage.moveToBin(key), submitted: submittedFiles(current.documentChecks || [])} : undefined,
      );
    });
    } catch (e) {
      // the file was written before the save: without its row it goes to the bin, so no file is left that no document points at
      await this.storage.moveToBin(storagePath).catch(() => undefined);
      throw e;
    }
    await recordActivity(
      {
        applicationId: id,
        stageCode: (current.documentChecks as any[]).find(d => d.id === saved.checklistId)?.stageCode || current.workflowStage?.code,
        ...itemOfDocument(saved.documentCode),
        actionType: 'UPDATE',
        title: `Document uploaded: ${fileName}`,
        details: `${saved.documentCode}, ${file.mimetype}, ${file.size} bytes`,
        previousStatus: current.status,
        newStatus: current.status,
      },
      req.actor,
    );

    // a file added under a stage that waits for its approval (only what is connected to a section can be) starts that approval again
    if (
      screen === 'COMPARISON' ||
      (current.documentChecks as any[]).some(d => String(d.documentCode).toUpperCase() === saved.documentCode && d.mappedSection) ||
      mappings.get(saved.documentCode)?.targetType === 'SECTION'
    )
      await this.applications.restartStageApproval(id, req.actor);

    // Note: Do not auto-submit document approval here.
    // The user must manually click "Submit for Approval" on the document card to start the approval flow.

    // the signed FAP it replaced was never submitted: its comparison and its upload snapshot go with it (the activity log keeps what happened)
    for (const old of saved.removed) {
      await this.comparisons.forget(old);
      await this.freezes.dropUploaded(old);
    }

    let fapComparison: unknown = null;
    if (saved.documentCode === FAP_DOCUMENT_CODE) {
      // the FAP form as it is now is frozen with the new file: the file is compared with this, also when the form changes later
      const fapStage = ((current.workflow?.stages || []) as any[]).find(s => screenOfForm(s.formCode) === 'FAP')?.code || current.stage;
      await this.db.transaction(conn => this.freezes.freeze(conn, id, fapStage, req.actor, null, 'UPLOADED'));
      // Give the OCR comparison a few seconds (reuses preExtractedFap when already validated above).
      fapComparison = await Promise.race([
        this.comparisons.run(id, req.actor, undefined, preExtractedFap),
        new Promise(resolve => setTimeout(() => resolve({isFap: true, status: 'processing', diffs: []}), 6000)),
      ]).catch(() => ({isFap: true, status: 'processing', diffs: []}));
    }
    res.status(201);
    return {
      id: saved.id,
      checklistId: saved.checklistId,
      fileName,
      storagePath,
      fileSize: file.size,
      mimeType: file.mimetype,
      uploadedBy: by,
      fapComparison,
    };
  }

  @Delete('applications/:id/documents/files/:fileId')
  async deleteFile(@ApiReq() req: ApiRequest, @Res() res: ApiResponse) {
    requireAuthority(req.actor, 'CRM_DOCUMENT_DELETE');
    const {id, fileId} = req.params;
    const current = await this.applications.detailOr404(id, req.actor);
    const removed = await this.documents.readFile(fileId);
    ensure(removed, 'File not found', 404);
    // a file can be taken back by anyone as long as it was not submitted: a submitted or approved one is locked for everyone
    if (
      (current.documentChecks as any[]).some(d => d.files.some((f: any) => f.id === fileId && f.locked)) ||
      submittedFiles(current.documentChecks || []).has(fileId)
    ) {
      throw new Problem(409, 'The file is submitted or approved, so it cannot be deleted.');
    }
    if (removed.checklistId) {
      const row = await this.documents.checklistRow(this.db.pool, id, removed.checklistId);
      if (row && (row.approval_status === 'IN_APPROVAL' || (row.code === FAP_DOCUMENT_CODE && (await this.documents.comparisonRunning(id))))) {
        throw new Problem(409, 'The document is in approval, so its file cannot be deleted.');
      }
      if (removed.approvalStatus === 'APPROVED') {
        throw new Problem(409, 'An approved file cannot be deleted.');
      }
    }
    // the file moves while the delete is being saved: when the save fails it goes back, so its row never points at nothing
    const moved: {from: string; to: string}[] = [];
    try {
      await this.db.transaction(async conn => {
        await this.documents.deleteFile(conn, id, fileId, userId(req.actor), async from => {
          const to = await this.storage.moveToBin(from);
          moved.push({from, to});
          return to;
        });
      });
    } catch (e) {
      for (const m of moved) await this.storage.moveBack(m.to, m.from).catch(err => console.error(`Could not move ${m.to} back to ${m.from}:`, err));
      throw e;
    }
    await this.comparisons.forget(fileId);
    const owner = (current.documentChecks as any[]).find(d => d.files.some((f: any) => f.id === fileId));
    await recordActivity(
      {
        applicationId: id,
        stageCode: owner?.stageCode || current.workflowStage?.code,
        ...itemOfDocument(owner?.documentCode),
        actionType: 'UPDATE',
        title: `Document file deleted: ${removed?.fileName ?? fileId}`,
        previousStatus: current.status,
        newStatus: current.status,
      },
      req.actor,
    );
    return this.applications.detail(id, req.actor);
  }

  /**
   * All files of the Document Checklist as one ZIP, in a folder per workflow stage (`<stage>/<CODE>_<file name>`).
   * Documents linked from other sections without an uploaded file have nothing to put in it. Files already compressed
   * (PDF, images) are stored as they are.
   */
  @Get('applications/:id/documents/zip')
  async zip(@ApiReq() req: ApiRequest, @Res() res: ApiResponse) {
    requireAuthority(req.actor, 'CRM_DOCUMENT_VIEW');
    const id = req.params.id;
    const application = await this.applications.detailOr404(id, req.actor);
    const entries = await this.documents.filesForZip(id);
    ensure(entries.length, 'There are no files in the Document Checklist to download yet.', 404);

    const safe = (s: string) => s.replace(/[\\/:*?"<>|\u0000-\u001f]/g, '_').trim() || '_';
    const used = new Set<string>();
    const files: Record<string, Uint8Array> = {};
    const unreadable: string[] = [];
    for (const e of entries) {
      let data: Buffer;
      try {
        data = await this.storage.read(e.storagePath);
      } catch {
        unreadable.push(`${e.code} ${e.fileName}`);
        continue;
      }
      const folder = safe(e.stageName || 'Other');
      // Uploaded names usually start with the document code already; do not repeat it.
      const base = safe(e.fileName);
      const prefix = base.toUpperCase().startsWith(`${e.code.toUpperCase()}_`) ? '' : `${safe(e.code)}_`;
      let name = `${folder}/${prefix}${base}`;
      for (let n = 2; used.has(name.toLowerCase()); n++) name = `${folder}/${prefix}v${n}_${base}`;
      used.add(name.toLowerCase());
      files[name] = new Uint8Array(data);
    }
    ensure(Object.keys(files).length, 'The files could not be read from storage.', 500);
    if (unreadable.length)
      files['NOTES.txt'] = strToU8(
        `These files could not be read from storage and are not in the download:\n${unreadable.join('\n')}\n`,
      );

    const zip = Buffer.from(zipSync(files, {level: 0}));
    const label = safe(String(application.customer?.companyName || application.companyName || id)).replace(/\s+/g, '_');
    res
      .setHeader('Content-Type', 'application/zip')
      .setHeader('Content-Disposition', `attachment; filename*=UTF-8''${encodeURIComponent(`Documents_${label}.zip`)}`);
    return res.send(zip);
  }

  /** A short-lived link to a file: inline for the preview, or `?download=1` to save it. */
  @Get('files/:id/url')
  async fileUrl(@ApiReq() req: ApiRequest, @Res() res: ApiResponse) {
    requireAuthority(
      req.actor,
      'CRM_DOCUMENT_VIEW',
      'CRM_DOCUMENT-DESK_VIEW',
      ...APPLICATION_VIEW_AUTHORITIES,
      'CRM_LEGAL_EDIT',
    );
    const file = await this.documents.readFile(req.params.id);
    ensure(file, 'File not found', 404);
    if (file.applicationId) {
      const [[app]] = await this.db.pool.execute<any[]>(
        `SELECT id, workflow_freeze_id, created_by, mkt_pic_id FROM ${CRM.applications} WHERE id=? AND deleted_at IS NULL LIMIT 1`,
        [file.applicationId],
      );
      ensure(app, 'Application not found', 404);
      await assertCanViewApplication(this.db.pool, req.actor, app);
    }
    const download = req.query.download === '1';
    const url = `/api/v1/files/${file.id}/content?token=${signFileToken(file.id, req.actor.id)}${download ? '&download=1' : ''}`;
    return {url, expiresIn: 900};
  }

  @Get('files/:id/content')
  async fileContent(@ApiReq() req: ApiRequest, @Res() res: ApiResponse) {
    let token;
    try {
      token = verifyFileToken(String(req.query.token));
    } catch {
      throw new Problem(403, 'Document link has expired');
    }
    ensure(token.fileId === req.params.id && token.userId === req.actor.id, 'Invalid document link', 403);
    const file = await this.documents.readFile(req.params.id);
    ensure(file, 'File not found', 404);
    const allowInline = isPdfFile(file.fileName, file.mimeType) || isImageDocumentFile(file.fileName, file.mimeType);
    const disposition = req.query.download === '1' || !allowInline ? 'attachment' : 'inline';
    res.removeHeader('Content-Security-Policy');
    res
      .setHeader('X-Content-Type-Options', 'nosniff')
      .setHeader('Content-Type', file.mimeType)
      .setHeader(
        'Content-Disposition',
        `${disposition}; filename*=UTF-8''${encodeURIComponent(file.fileName)}`,
      );
    return res.send(await this.storage.read(file.storagePath));
  }
}
