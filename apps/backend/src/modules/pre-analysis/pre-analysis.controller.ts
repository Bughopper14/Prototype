import {Controller, Get, Post, Put, Res} from '@nestjs/common';
import {API_PREFIX, ApiReq, type ApiRequest, type ApiResponse} from '../../core/http/api-request';
import {requireAuthority} from '../auth/session';
import {APPLICATION_VIEW_AUTHORITIES} from '../applications/application-visibility';
import {PreAnalysisService} from './pre-analysis.service';

@Controller(API_PREFIX)
export class PreAnalysisController {
  constructor(private readonly preAnalysis: PreAnalysisService) {}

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
}
