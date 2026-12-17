import {Controller, Get, Post, Res} from '@nestjs/common';
import {ensure} from '../../../../core/domain';
import {API_PREFIX, ApiReq, type ApiRequest, type ApiResponse} from '../../../../core/http/api-request';
import {requireAuthority} from '../../../users/auth/session';
import {ApplicationsService} from '../../applications/applications.service';
import {PaComparisonService} from './pa-comparison.service';
import {pdfPasswordOf} from '../../documents/pdf-password';

/** The comparison of the signed Pre-analysis document with the Pre-analysis form (same routes and authorities as the FAP comparison). */
@Controller(API_PREFIX)
export class PaComparisonController {
  constructor(
    private readonly comparisons: PaComparisonService,
    private readonly applications: ApplicationsService,
  ) {}

  @Get('applications/:id/pre-analysis-comparison')
  async comparison(@ApiReq() req: ApiRequest, @Res() res: ApiResponse) {
    requireAuthority(req.actor, 'CRM_DOCUMENT_COMPARISON_VIEW', 'CRM_DOCUMENT-DESK_VIEW');
    await this.applications.detailOr404(req.params.id, req.actor);
    return {status: 'success', comparison: await this.comparisons.get(req.params.id, req.actor, req.query?.fileId ? String(req.query.fileId) : undefined)};
  }

  @Post('applications/:id/pre-analysis-comparison/remarks')
  async saveRemarks(@ApiReq() req: ApiRequest, @Res() res: ApiResponse) {
    requireAuthority(req.actor, 'CRM_LEGAL_EDIT');
    const sent = req.body?.remarks;
    ensure(sent === undefined || sent === null || typeof sent === 'string', 'The verification remarks must be text.', 422);
    await this.comparisons.saveRemarks(req.params.id, sent || '', req.actor);
    const comparison: any = await this.comparisons.get(req.params.id, req.actor);
    // what is stored, not an echo of the request
    return {success: true, remarks: comparison?.remarks ?? '', comparison};
  }

  @Post('applications/:id/pre-analysis-comparison/run')
  async run(@ApiReq() req: ApiRequest, @Res() res: ApiResponse) {
    requireAuthority(req.actor, 'CRM_LEGAL_EDIT');
    await this.applications.detailOr404(req.params.id, req.actor);
    // a password-protected file is opened with the password sent (pdfPassword), checked against its hash
    const comparison = await this.comparisons.run(req.params.id, req.actor, req.body?.fileId ? String(req.body.fileId) : undefined, undefined, true, pdfPasswordOf(req.body));
    ensure(comparison, 'No Pre-analysis document has been uploaded yet', 400);
    return {success: true, comparison};
  }

  /** "Submit Pre-analysis Document" for a workflow without an approval for it: closes the review of the current signed file. */
  @Post('applications/:id/pre-analysis-document/submit')
  async submit(@ApiReq() req: ApiRequest, @Res() res: ApiResponse) {
    requireAuthority(req.actor, 'CRM_WORKFLOW_SUBMIT');
    return {success: true, application: await this.applications.submitPaDocument(req.params.id, req.actor)};
  }
}
