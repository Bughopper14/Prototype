import fs from 'node:fs/promises';
import path from 'node:path';
import {Controller, Get, Req, Res} from '@nestjs/common';
import type {Response} from 'express';
import {CrmDatabase} from '../../../core/db/crm-database';
import {Problem} from '../../../core/domain';
import type {HttpRequest} from '../../../core/http/api-request';
import {StorageService} from '../../../core/storage';
import {requireAuthority} from '../../users/auth/session';
import {assertCanViewApplication} from '../applications/application-visibility';
import {applicationOfStoredFile} from './stored-document-owner';

const CONTENT_TYPES: Record<string, string> = {
  '.pdf': 'application/pdf',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.webp': 'image/webp',
  '.heic': 'image/heic',
  '.heif': 'image/heif',
  '.gif': 'image/gif',
  '.bmp': 'image/bmp',
  '.tif': 'image/tiff',
  '.tiff': 'image/tiff',
  '.avif': 'image/avif',
  '.doc': 'application/msword',
  '.docx': 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  '.xls': 'application/vnd.ms-excel',
  '.xlsx': 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  '.csv': 'text/csv; charset=utf-8',
  '.ppt': 'application/vnd.ms-powerpoint',
  '.pptx': 'application/vnd.openxmlformats-officedocument.presentationml.presentation',
  '.txt': 'text/plain; charset=utf-8',
  '.rtf': 'application/rtf',
  '.odt': 'application/vnd.oasis.opendocument.text',
  '.ods': 'application/vnd.oasis.opendocument.spreadsheet',
  '.odp': 'application/vnd.oasis.opendocument.presentation',
  '.zip': 'application/zip',
  '.rar': 'application/vnd.rar',
  '.7z': 'application/x-7z-compressed',
  '.xml': 'application/xml',
  '.json': 'application/json',
};

const INLINE_PREVIEW_EXTS = new Set(['.pdf', '.png', '.jpg', '.jpeg', '.webp', '.heic', '.heif', '.avif', '.gif', '.bmp']);

/** GET /documents/crm/<application number>/<file>: a stored CRM file, for signed-in users with a document authority who may also see its application. */
@Controller('documents')
export class StoredDocumentsController {
  constructor(
    private readonly storage: StorageService,
    private readonly db: CrmDatabase,
  ) {}

  @Get('*path')
  async file(@Req() req: HttpRequest, @Res() res: Response) {
    requireAuthority(
      req.actor!,
      'CRM_STAKEHOLDER_VIEW',
      'CRM_LEGAL_VIEW',
      'CRM_DOCUMENT_CHECKLIST_VIEW',
      'CRM_DOCUMENT_COMPARISON_VIEW',
      'CRM_DOCUMENT-DESK_VIEW',
      'CRM_STAKEHOLDER_EDIT',
      'CRM_LEGAL_EDIT',
    );
    const file = this.storage.documentPath(([] as string[]).concat((req.params as any).path ?? []));
    if (!file) throw new Problem(404, 'Document not found');
    // the authority alone is not enough: the file's application must be one the user may see, as on the application page (BUG-001)
    const key = path.relative(this.storage.rootDir, file).split(path.sep).join('/');
    const app = await applicationOfStoredFile(this.db.pool, key);
    if (!app) throw new Problem(404, 'Document not found');
    await assertCanViewApplication(this.db.pool, req.actor, app);
    try {
      const body = await fs.readFile(file);
      const ext = path.extname(file).toLowerCase();
      const contentType = CONTENT_TYPES[ext] || 'application/octet-stream';
      const baseName = path.basename(file);

      const disposition = INLINE_PREVIEW_EXTS.has(ext) ? 'inline' : 'attachment';
      res.removeHeader('Content-Security-Policy');
      res
        .setHeader('X-Content-Type-Options', 'nosniff')
        .setHeader('Content-Type', contentType)
        .setHeader('Content-Disposition', `${disposition}; filename="${encodeURIComponent(baseName)}"`)
        .setHeader('Cache-Control', 'no-store')
        .send(body);
    } catch {
      throw new Problem(404, 'The file is missing from storage');
    }
  }
}
