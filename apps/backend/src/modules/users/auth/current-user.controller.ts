import {Controller, Get, Res} from '@nestjs/common';
import {PortalRoute} from '../../../core/http/public.decorator';
import {API_PREFIX, ApiReq, type ApiRequest, type ApiResponse} from '../../../core/http/api-request';

@PortalRoute()
@Controller(API_PREFIX)
export class CurrentUserController {
  @Get('auth/me')
  me(@ApiReq() req: ApiRequest, @Res() res: ApiResponse) {
    return {...req.actor, sessionId: undefined};
  }
}
