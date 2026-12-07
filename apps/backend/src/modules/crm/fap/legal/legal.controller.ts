import {Controller, Post, Put, Res} from '@nestjs/common';
import {z} from 'zod';
import {API_PREFIX, ApiReq, type ApiRequest, type ApiResponse} from '../../../../core/http/api-request';
import {requireAuthority} from '../../../users/auth/session';
import {LegalService} from './legal.service';

@Controller(API_PREFIX)
export class LegalController {
  constructor(private readonly legal: LegalService) {}

  @Put('applications/:id/page-legal') 
  saveLegalDraft(@ApiReq() req: ApiRequest, @Res() res: ApiResponse) {
    requireAuthority(req.actor, 'CRM_LEGAL_EDIT');
    return this.legal.saveDraft(req.params.id, req.body || {}, req.actor);
  }

  @Put('applications/:id/deeds/:deedId/draft')
  saveDeedDraft(@ApiReq() req: ApiRequest, @Res() res: ApiResponse) {
    requireAuthority(req.actor, 'CRM_LEGAL_EDIT');
    return this.legal.saveDeed(req.params.id, req.params.deedId, req.body?.deed, req.actor);
  }

  /** Submit only: for a workflow without an approval for the deeds. Approving and rejecting happen on the workflow's approval steps. */
  @Post('applications/:id/deeds/:deedId/approval')
  submitDeed(@ApiReq() req: ApiRequest, @Res() res: ApiResponse) {
    requireAuthority(req.actor, 'CRM_LEGAL_EDIT');
    const body = z.object({action: z.literal('SUBMIT'), revision: z.number().int().positive()}).parse(req.body);
    return this.legal.submitDeed(req.params.id, req.params.deedId, body, req.actor);
  }
}
