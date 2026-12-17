import {Controller, Delete, Get, Patch, Post, Put, Res} from '@nestjs/common';
import {Problem, ensure} from '../../../core/domain';
import {API_PREFIX, ApiReq, type ApiRequest, type ApiResponse} from '../../../core/http/api-request';
import {ApplicationsService} from '../applications/applications.service';
import {requireAuthority} from '../../users/auth/session';
import {ACTIVITY_ITEM, recordActivity} from '../activity/activity-log';
import {footerDateNote} from '../activity/print-note';
import {APPLICATION_VIEW_AUTHORITIES} from '../applications/application-visibility';
import {FapComparisonService} from './fap-comparison.service';
import {FapFreezeRepository} from './fap-freeze.repository';
import {pdfPasswordOf} from '../documents/pdf-password';

const ARCHIVE_PATHS = ['applications/:id/fap-archive', 'fap-archive/:archiveId'];

const immutable = () => {
  throw new Problem(
    403,
    'FAP submission archive data is permanent and cannot be changed or deleted (immutable).',
  );
};

@Controller(API_PREFIX)
export class FapController {
  constructor(
    private readonly comparisons: FapComparisonService,
    private readonly applications: ApplicationsService,
    private readonly freezes: FapFreezeRepository,
  ) {}

  @Get('applications/:id/fap-comparison')
  async comparison(@ApiReq() req: ApiRequest, @Res() res: ApiResponse) {
    requireAuthority(req.actor, 'CRM_DOCUMENT_COMPARISON_VIEW', 'CRM_DOCUMENT-DESK_VIEW');
    await this.applications.detailOr404(req.params.id, req.actor);
    return {status: 'success', comparison: await this.comparisons.get(req.params.id, req.actor, req.query?.fileId ? String(req.query.fileId) : undefined)};
  }

  @Post('applications/:id/fap-comparison/remarks')
  async saveRemarks(@ApiReq() req: ApiRequest, @Res() res: ApiResponse) {
    requireAuthority(req.actor, 'CRM_LEGAL_EDIT');
    const remarks = String(req.body.remarks || '');
    await this.comparisons.saveRemarks(req.params.id, remarks, req.actor);
    return {success: true, remarks, comparison: await this.comparisons.get(req.params.id, req.actor)};
  }

  @Post('applications/:id/fap-comparison/run')
  async runComparison(@ApiReq() req: ApiRequest, @Res() res: ApiResponse) {
    requireAuthority(req.actor, 'CRM_LEGAL_EDIT');
    await this.applications.detailOr404(req.params.id, req.actor);
    // a password-protected file is opened with the password sent (pdfPassword), checked against its hash
    const comparison = await this.comparisons.run(req.params.id, req.actor, req.body?.fileId ? String(req.body.fileId) : undefined, undefined, true, pdfPasswordOf(req.body));
    ensure(comparison, 'No FAP document has been uploaded yet', 400);
    return {success: true, comparison};
  }

  /** The FAP form is printed: an entry of the Activity tab. Everyone who can see the application can print it. */
  @Post('applications/:id/fap-print')
  async print(@ApiReq() req: ApiRequest, @Res() res: ApiResponse) {
    requireAuthority(req.actor, ...APPLICATION_VIEW_AUTHORITIES);
    const app: any = await this.applications.detailOr404(req.params.id, req.actor);
    await recordActivity(
      {
        applicationId: req.params.id,
        ...ACTIVITY_ITEM.form,
        actionType: 'PRINT',
        title: `FAP ${app.fapNumber || ''}`.trim() + ' printed',
        details: footerDateNote(req.body?.footerDate),
      },
      req.actor!,
    );
    return {success: true};
  }

  /** Every FAP freeze of the application (crm_frozen_fap_*), newest first. */
  @Get('applications/:id/fap-archive')
  async archives(@ApiReq() req: ApiRequest, @Res() res: ApiResponse) {
    requireAuthority(req.actor, 'CRM_DOCUMENT_COMPARISON_VIEW', 'CRM_DOCUMENT-DESK_VIEW');
    await this.applications.detailOr404(req.params.id, req.actor);
    return {success: true, archives: await this.freezes.list(req.params.id)};
  }

  /* A freeze is immutable: every write to it is refused. */
  @Put(ARCHIVE_PATHS)
  replaceArchive() {
    return immutable();
  }

  @Post(ARCHIVE_PATHS)
  writeArchive() {
    return immutable();
  }

  @Patch(ARCHIVE_PATHS)
  updateArchive() {
    return immutable();
  }

  @Delete(ARCHIVE_PATHS)
  deleteArchive() {
    return immutable();
  }
}
