import {Controller, Get, Post, Res} from '@nestjs/common';
import {API_PREFIX, ApiReq, type ApiRequest, type ApiResponse} from '../../../core/http/api-request';
import {requireCrmAccess} from '../../users/auth/session';
import {OcrWorkerService} from './ocr-worker.service';

@Controller(API_PREFIX)
export class OcrController {
  constructor(private readonly ocr: OcrWorkerService) {}

  /** Loads the OCR models in the background when the CRM opens, so the first scan is fast. */
  @Post('ocr/warmup')
  warmUp(@ApiReq() req: ApiRequest, @Res() res: ApiResponse) {
    requireCrmAccess(req.actor);
    this.ocr.warmUp();
    return {ok: true};
  }

  /** The OCR pool as it runs (OCR_WORKERS, OCR_THREADS, OCR_MAX_QUEUE and what each worker reports). */
  @Get('ocr/status')
  status(@ApiReq() req: ApiRequest, @Res() res: ApiResponse) {
    requireCrmAccess(req.actor);
    return this.ocr.status();
  }
}
