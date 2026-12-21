import {Controller, Delete, Get, Post, Res} from '@nestjs/common';
import {strToU8, zipSync} from 'fflate';
import {CRM} from '../../../core/db/crm-tables';
import {CrmDatabase} from '../../../core/db/crm-database';
import {Problem, ensure} from '../../../core/domain';
import {API_PREFIX, ApiReq, type ApiRequest, type ApiResponse} from '../../../core/http/api-request';
import {StorageService} from '../../../core/storage';
import {itemOfDocument, recordActivity} from '../activity/activity-log';
import {notifyApplicationOwners} from '../activity/notifications';
import {ApplicationsService} from '../applications/applications.service';
import {APPLICATION_VIEW_AUTHORITIES, assertCanViewApplication} from '../applications/application-visibility';
import {PA_DOCUMENT} from '../applications/constants';
import {requireAuthority, signFileToken, verifyFileToken} from '../../users/auth/session';
import {submittedFiles} from '../applications/workflow/file-approval';
import {
  isImageDocumentFile,
  isPdfFile,
} from '@liugong/shared';
import {SignedDocumentFreeze} from './signed-document-freeze';
import {DocumentDeskRepository} from './document-desk.repository';
import {DocumentUploadService, type UploadScreen} from './document-upload.service';
import {DocumentsRepository, FAP_DOCUMENT_CODE} from './documents.repository';
import {userId} from '../../../core/db/user-id';

@Controller(API_PREFIX)
export class DocumentsController {
  constructor(
    private readonly db: CrmDatabase,
    private readonly applications: ApplicationsService,
    private readonly documents: DocumentsRepository,
    private readonly storage: StorageService,
    private readonly uploads: DocumentUploadService,
    private readonly desk: DocumentDeskRepository,
    private readonly signed: SignedDocumentFreeze,
  ) {}

  @Get('document-desk')
  documentDesk(@ApiReq() req: ApiRequest, @Res() res: ApiResponse) {
    requireAuthority(req.actor, 'CRM_DOCUMENT-DESK_VIEW');
    return this.desk.desk(req.actor);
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

  /** The signed Pre-analysis uploaded on the Document Comparison tab of the Pre-analysis stage, the only way it comes in. */
  @Post('applications/:id/pre-analysis-document/upload')
  uploadPreAnalysis(@ApiReq() req: ApiRequest, @Res() res: ApiResponse) {
    return this.receive(req, res, 'PA_COMPARISON');
  }

  /** A deed file uploaded in Legal (the deed editor or its approval dialog), the only way it comes in. */
  @Post('applications/:id/deed-document/upload')
  uploadDeed(@ApiReq() req: ApiRequest, @Res() res: ApiResponse) {
    return this.receive(req, res, 'LEGAL');
  }

  /**
   * The authority that gates the upload control of each screen in the frontend: the Document Checklist (also the Inbox and Pre-analysis, which
   * use the same route) keeps the wider list, the signed FAP on Document Comparison is gated by CRM_DOCUMENT_MANAGE, a deed file in Legal by CRM_LEGAL_EDIT.
   */
  private static readonly UPLOAD_AUTHORITIES: Record<UploadScreen, string[]> = {
    CHECKLIST: ['CRM_DOCUMENT_MANAGE', 'CRM_CUSTOMER-PIC_EDIT', 'CRM_LEGAL_EDIT', 'CRM_STAKEHOLDER_EDIT', 'CRM_APPLICATION_CREATE', 'CRM_APPLICATION_EDIT'],
    COMPARISON: ['CRM_DOCUMENT_MANAGE'],
    PA_COMPARISON: ['CRM_DOCUMENT_MANAGE'],
    LEGAL: ['CRM_LEGAL_EDIT'],
  };

  private receive(req: ApiRequest, res: ApiResponse, screen: UploadScreen) {
    requireAuthority(req.actor, ...DocumentsController.UPLOAD_AUTHORITIES[screen]);
    return this.uploads.receive(req, res, screen);
  }

  @Delete('applications/:id/documents/files/:fileId')
  async deleteFile(@ApiReq() req: ApiRequest, @Res() res: ApiResponse) {
    requireAuthority(req.actor, 'CRM_DOCUMENT_MANAGE');
    const {id, fileId} = req.params;
    const current = await this.applications.detailOr404(id, req.actor);
    const removed = await this.documents.readFile(fileId);
    ensure(removed, 'File not found', 404);
    // a file can be taken back by anyone as long as it was not submitted: a submitted or approved one is locked for everyone
    if (
      (current.documentChecks as any[]).some(d => d.files.some((f: any) => f.id === fileId && f.locked)) ||
      submittedFiles(current.documentChecks || []).has(fileId) ||
      (await this.documents.wasSubmitted(this.db.pool, fileId))
    ) {
      throw new Problem(409, 'The file is submitted or approved, so it cannot be deleted.', [], undefined, 'LOCKED');
    }
    if (removed.checklistId) {
      const row = await this.documents.checklistRow(this.db.pool, id, removed.checklistId);
      if (row && (row.approval_status === 'IN_APPROVAL' || (row.code === FAP_DOCUMENT_CODE && (await this.documents.comparisonRunning(id))) || (row.code === PA_DOCUMENT && (await this.documents.comparisonRunning(id, undefined, PA_DOCUMENT))))) {
        throw new Problem(409, 'The document is in approval, so its file cannot be deleted.', [], undefined, 'LOCKED');
      }
      if (removed.approvalStatus === 'APPROVED') {
        throw new Problem(409, 'An approved file cannot be deleted.', [], undefined, 'LOCKED');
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
    await this.signed.forget(fileId);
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
    const actorLabel = req.actor.name || req.actor.username || 'Team member';
    await notifyApplicationOwners(
      id,
      req.actor,
      {
        applicationId: id,
        stageCode: owner?.stageCode || current.workflowStage?.code || null,
        type: owner?.documentCode === 'FAP' ? 'COMPARISON' : 'DOCUMENT',
        action: 'DELETED',
        title: `${owner?.documentName || owner?.documentCode || 'Document'} file deleted`,
        message: `${current.companyName ? `${current.companyName} - ` : ''}${removed?.fileName ?? fileId}, deleted by ${actorLabel}`,
      },
      [removed?.uploadedById],
      undefined,
      {includeActor: true},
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
    requireAuthority(req.actor, 'CRM_DOCUMENT_CHECKLIST_VIEW');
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

  /** The file, when this user may open it now: checked for the link and again when the link is used (access can be removed in between). */
  private async viewableFile(req: ApiRequest) {
    requireAuthority(
      req.actor,
      'CRM_DOCUMENT_CHECKLIST_VIEW',
      'CRM_DOCUMENT_COMPARISON_VIEW',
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
    return file;
  }

  /** A short-lived link to a file: inline for the preview, or `?download=1` to save it. */
  @Get('files/:id/url')
  async fileUrl(@ApiReq() req: ApiRequest, @Res() res: ApiResponse) {
    const file = await this.viewableFile(req);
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
    const file = await this.viewableFile(req);
    const allowInline = isPdfFile(file.fileName, file.mimeType) || isImageDocumentFile(file.fileName, file.mimeType);
    const disposition = req.query.download === '1' || !allowInline ? 'attachment' : 'inline';
    res.removeHeader('Content-Security-Policy');
    res
      .setHeader('X-Content-Type-Options', 'nosniff')
      .setHeader('Content-Type', file.mimeType)
      // a private document is never kept in the browser cache (BUG-004)
      .setHeader('Cache-Control', 'no-store')
      .setHeader(
        'Content-Disposition',
        `${disposition}; filename*=UTF-8''${encodeURIComponent(file.fileName)}`,
      );
    return res.send(await this.storage.read(file.storagePath));
  }
}
