import {Controller, Delete, Get, Patch, Post, Put, Res} from '@nestjs/common';
import {Problem, ensure} from '../../../core/domain';
import {API_PREFIX, ApiReq, type ApiRequest, type ApiResponse} from '../../../core/http/api-request';
import {requireAuthority} from '../../users/auth/session';
import {APPLICATION_VIEW_AUTHORITIES} from '../applications/application-visibility';
import {ApplicationsService} from '../applications/applications.service';
import {PreAnalysisFreezeRepository} from './pre-analysis-freeze.repository';
import {PreAnalysisService} from './pre-analysis.service';

const ARCHIVE_PATHS = ['applications/:id/pre-analysis-archive', 'applications/:id/pre-analysis-archive/:archiveId'];
const immutable = () => {
  throw new Problem(403, 'Pre-analysis submission archive data is permanent and cannot be changed or deleted (immutable).');
};

@Controller(API_PREFIX)
export class PreAnalysisController {
  constructor(
    private readonly preAnalysis: PreAnalysisService,
    private readonly applications: ApplicationsService,
    private readonly freezes: PreAnalysisFreezeRepository,
  ) {}

  @Get('applications/:id/pre-analysis')
  async get(@ApiReq() req: ApiRequest, @Res() res: ApiResponse) {
    requireAuthority(req.actor, ...APPLICATION_VIEW_AUTHORITIES);
    return {success: true, ...(await this.preAnalysis.get(req.params.id, req.actor))};
  }

  /** `?version=` is the version the screen loaded; a form someone else changed since is refused (409). */
  @Put('applications/:id/pre-analysis')
  async save(@ApiReq() req: ApiRequest, @Res() res: ApiResponse) {
    requireAuthority(req.actor, 'CRM_FINANCING-UNIT_EDIT', 'CRM_FINANCIAL_EDIT', 'CRM_WORKFLOW_START-REVIEW');
    return {success: true, ...(await this.preAnalysis.save(req.params.id, req.body, req.actor, req.query.version))};
  }

  /** Makes the Pre-Analysis number (it is not made when the form is opened or saved). */
  @Post('applications/:id/pre-analysis-number')
  async generateNumber(@ApiReq() req: ApiRequest, @Res() res: ApiResponse) {
    requireAuthority(req.actor, 'CRM_FINANCING-UNIT_EDIT', 'CRM_FINANCIAL_EDIT', 'CRM_WORKFLOW_START-REVIEW');
    return {success: true, ...(await this.preAnalysis.generateNumber(req.params.id, req.actor))};
  }

  /**
   * The form is printed: the signature dates that were not chosen are fixed and the print is written to the activity log. Everyone who can see
   * the application can print it, so also someone who cannot edit the form (user, 2026-12-17).
   */
  @Post('applications/:id/pre-analysis-print')
  async print(@ApiReq() req: ApiRequest, @Res() res: ApiResponse) {
    requireAuthority(req.actor, ...APPLICATION_VIEW_AUTHORITIES);
    return {success: true, ...(await this.preAnalysis.print(req.params.id, req.actor, req.body?.footerDate))};
  }

  /** Every Pre-analysis freeze of the application (crm_frozen_preanalysis_*), newest first, each with its signed file, differences and frozen form. */
  @Get('applications/:id/pre-analysis-archive')
  async archives(@ApiReq() req: ApiRequest, @Res() res: ApiResponse) {
    requireAuthority(req.actor, 'CRM_DOCUMENT_COMPARISON_VIEW', 'CRM_DOCUMENT-DESK_VIEW');
    await this.applications.detailOr404(req.params.id, req.actor);
    return {success: true, archives: await this.freezes.list(req.params.id)};
  }

  @Get('applications/:id/pre-analysis-archive/:archiveId')
  async archive(@ApiReq() req: ApiRequest, @Res() res: ApiResponse) {
    requireAuthority(req.actor, 'CRM_DOCUMENT_COMPARISON_VIEW', 'CRM_DOCUMENT-DESK_VIEW');
    await this.applications.detailOr404(req.params.id, req.actor);
    const archive = await this.freezes.one(req.params.id, req.params.archiveId);
    ensure(archive, 'This Pre-analysis version was not found.', 404);
    return {success: true, archive};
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
