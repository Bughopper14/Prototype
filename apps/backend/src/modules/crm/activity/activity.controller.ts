import {Controller, Get, Patch, Res} from '@nestjs/common';
import {ensure} from '../../../core/domain';
import {API_PREFIX, ApiReq, type ApiRequest, type ApiResponse} from '../../../core/http/api-request';
import {actorHasAuthority, requireAuthority} from '../../users/auth/session';
import {activityFeed} from './activity-log';
import {
  markAllNotificationsRead,
  markNotificationRead,
  markNotificationsRead,
  notificationsOf,
  notificationsOfAll,
} from './notifications';

const hasNotificationAdmin = (actor: ApiRequest['actor']) =>
  actorHasAuthority(actor, 'CRM_NOTIFICATION_ADMIN_VIEW');

@Controller(API_PREFIX)
export class ActivityController {
  /** Activity page: newest entries of applications visible to the signed-in user. */
  @Get('activity')
  activityFeed(@ApiReq() req: ApiRequest, @Res() res: ApiResponse) {
    requireAuthority(req.actor, 'CRM_ACTIVITY_VIEW');
    return activityFeed({limit: 200, actor: req.actor});
  }

  @Get('notifications')
  notifications(@ApiReq() req: ApiRequest, @Res() res: ApiResponse) {
    requireAuthority(req.actor, 'CRM_NOTIFICATION_VIEW', 'CRM_NOTIFICATION_ADMIN_VIEW');
    return hasNotificationAdmin(req.actor) ? notificationsOfAll(req.actor.portalUserId) : notificationsOf(req.actor.portalUserId);
  }

  @Patch('notifications/read-all')
  async markAllRead(@ApiReq() req: ApiRequest, @Res() res: ApiResponse) {
    // Any signed-in CRM user can mark their own notifications as read without needing a special authority.
    await markAllNotificationsRead(req.actor.portalUserId);
    return {ok: true};
  }

  @Patch('notifications/read-batch')
  async markBatchRead(@ApiReq() req: ApiRequest, @Res() res: ApiResponse) {
    requireAuthority(req.actor, 'CRM_NOTIFICATION_VIEW', 'CRM_NOTIFICATION_ADMIN_VIEW');
    const raw = (req.body as any)?.ids;
    const ids = Array.isArray(raw) ? raw.map((x: any) => String(x || '')).filter(Boolean) : [];
    await markNotificationsRead(ids, req.actor.portalUserId);
    return {ok: true};
  }

  @Patch('notifications/:id/read')
  async markNotificationRead(@ApiReq() req: ApiRequest, @Res() res: ApiResponse) {
    requireAuthority(req.actor, 'CRM_NOTIFICATION_VIEW', 'CRM_NOTIFICATION_ADMIN_VIEW');
    ensure(
      await markNotificationRead(req.params.id, req.actor.portalUserId, hasNotificationAdmin(req.actor)),
      'Notification not found.',
      404,
    );
    return {ok: true};
  }
}
