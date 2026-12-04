import {Controller, Get, Patch, Res} from '@nestjs/common';
import {ensure} from '../../../core/domain';
import {API_PREFIX, ApiReq, type ApiRequest, type ApiResponse} from '../../../core/http/api-request';
import {requireAuthority} from '../../users/auth/session';
import {activityFeed} from './activity-log';
import {markAllNotificationsRead, markNotificationRead, notificationsOf, notificationsOfAll} from './notifications';

const isAdminActor = (actor: ApiRequest['actor']) => Boolean(actor?.isAdmin || actor?.role === 'ADMIN');

@Controller(API_PREFIX)
export class ActivityController {
  /** Activity page: newest entries of every application. */
  @Get('activity')
  activityFeed(@ApiReq() req: ApiRequest, @Res() res: ApiResponse) {
    requireAuthority(req.actor, 'CRM_ACTIVITY_VIEW');
    return activityFeed({limit: 200});
  }

  @Get('notifications')
  notifications(@ApiReq() req: ApiRequest, @Res() res: ApiResponse) {
    requireAuthority(req.actor, 'CRM_NOTIFICATION_VIEW');
    return isAdminActor(req.actor) ? notificationsOfAll() : notificationsOf(req.actor.portalUserId);
  }

  @Patch('notifications/read-all')
  async markAllRead(@ApiReq() req: ApiRequest, @Res() res: ApiResponse) {
    requireAuthority(req.actor, 'CRM_NOTIFICATION_VIEW');
    await markAllNotificationsRead(req.actor.portalUserId);
    return {ok: true};
  }

  @Patch('notifications/:id/read')
  async markNotificationRead(@ApiReq() req: ApiRequest, @Res() res: ApiResponse) {
    requireAuthority(req.actor, 'CRM_NOTIFICATION_VIEW');
    ensure(
      await markNotificationRead(req.params.id, req.actor.portalUserId, isAdminActor(req.actor)),
      'Notification not found.',
      404,
    );
    return {ok: true};
  }
}
