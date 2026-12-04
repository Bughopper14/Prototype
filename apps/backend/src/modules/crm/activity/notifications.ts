import crypto from 'node:crypto';
import {CRM} from '../../../core/db/crm-tables';
import {pool} from '../../../core/db/pool';
import type {ActivityActor} from './activity-log';
import {activeOf, holdersOf, userDisplayNames} from './users/recipients';

export type NewNotification = {
  applicationId: string;
  deedId?: string | null;
  /** Notification category (WORKFLOW_ACTION, DOCUMENT_REJECTED, DEED_APPROVED, PIC_ASSIGNED, etc.). */
  type: string;
  title: string;
  message: string;
  actionUrl?: string | null;
};

/** In-app notifications, one row per recipient (the notifications table). Recipients come from ./users/recipients. */
export async function newNotification(recipientUserIds: number[], n: NewNotification) {
  for (const userId of new Set(recipientUserIds))
    await pool.execute(
      `INSERT INTO ${CRM.applicationNotifications}
         (id,recipient_user_id,application_id,deed_id,notification_type,title,message,action_url) VALUES (?,?,?,?,?,?,?,?)`,
      [
        crypto.randomUUID(),
        userId,
        n.applicationId,
        n.deedId ?? null,
        n.type,
        n.title.slice(0, 255),
        n.message,
        n.actionUrl ? n.actionUrl.slice(0, 500) : null,
      ],
    );
}

/** Notifies every active user holding one of the authorities, except the actor. Never fails the triggering action. */
export async function notifyHolders(authorities: string[], except: ActivityActor, n: NewNotification) {
  try {
    await newNotification((await holdersOf(authorities)).filter(id => id !== Number(except.portalUserId)), n);
  } catch (e) {
    console.error('Notification failed:', (e as Error).message);
  }
}

/** Notifies the given users (by id) who are still active, except the actor. Never fails the triggering action. */
export async function notifyUsers(userIds: number[], except: ActivityActor, n: NewNotification) {
  try {
    await newNotification((await activeOf(userIds)).filter(id => id !== Number(except.portalUserId)), n);
  } catch (e) {
    console.error('Notification failed:', (e as Error).message);
  }
}

export async function notificationsOf(userId: number) {
  const [rows] = await pool.query<any[]>(
    `SELECT n.*,p.company_name,a.application_number
     FROM ${CRM.applicationNotifications} n
     LEFT JOIN ${CRM.applications} a ON a.id=n.application_id
     LEFT JOIN ${CRM.fapApplicationProfiles} p ON p.application_id=n.application_id
     WHERE n.recipient_user_id=?
       AND (a.id IS NULL OR a.deleted_at IS NULL)
     ORDER BY n.created_at DESC LIMIT 200`,
    [userId],
  );
  return rows.map(r => ({
    id: r.id,
    applicationId: r.application_id,
    applicationNumber: r.application_number ?? null,
    deedId: r.deed_id,
    type: r.notification_type,
    companyName: r.company_name || '',
    title: r.title,
    message: r.message,
    actionUrl: r.action_url ?? null,
    isRead: !!r.is_read,
    readAt: r.read_at,
    createdAt: r.created_at,
  }));
}

/** Super Admin overview: returns all notifications across recipients along with who each notification targets. */
export async function notificationsOfAll() {
  const [rows] = await pool.query<any[]>(
    `SELECT n.*,p.company_name,a.application_number
     FROM ${CRM.applicationNotifications} n
     LEFT JOIN ${CRM.applications} a ON a.id=n.application_id
     LEFT JOIN ${CRM.fapApplicationProfiles} p ON p.application_id=n.application_id
     WHERE (a.id IS NULL OR a.deleted_at IS NULL)
     ORDER BY n.created_at DESC LIMIT 200`,
  );
  const names = await userDisplayNames(rows.map(r => Number(r.recipient_user_id)));
  return rows.map(r => {
    const recipientUserId = Number(r.recipient_user_id);
    return {
      id: r.id,
      applicationId: r.application_id,
      applicationNumber: r.application_number ?? null,
      deedId: r.deed_id,
      type: r.notification_type,
      companyName: r.company_name || '',
      recipientUserId,
      targetRecipient: names.get(recipientUserId) ?? `User #${recipientUserId}`,
      title: r.title,
      message: r.message,
      actionUrl: r.action_url ?? null,
      isRead: !!r.is_read,
      readAt: r.read_at,
      createdAt: r.created_at,
    };
  });
}

/** Marks one notification as read for its owner; Super Admin inspecting another user's notification succeeds without mutating that user's DB read state. */
export async function markNotificationRead(id: string, userId: number, allowAdminView = false) {
  if (String(id).startsWith('approval:')) return true;
  const [result] = await pool.execute<any>(
    `UPDATE ${CRM.applicationNotifications} SET is_read=1,read_at=COALESCE(read_at,CURRENT_TIMESTAMP(3))
     WHERE id=? AND recipient_user_id=?`,
    [id, userId],
  );
  if (result.affectedRows > 0) return true;
  if (allowAdminView) {
    const [exists] = await pool.query<any[]>(
      `SELECT id FROM ${CRM.applicationNotifications} WHERE id=? LIMIT 1`,
      [id],
    );
    return exists.length > 0;
  }
  return false;
}

/** Marks all unread notifications of the signed-in user as read in one query. */
export async function markAllNotificationsRead(userId: number) {
  await pool.execute<any>(
    `UPDATE ${CRM.applicationNotifications} SET is_read=1,read_at=COALESCE(read_at,CURRENT_TIMESTAMP(3))
     WHERE recipient_user_id=? AND is_read=0`,
    [userId],
  );
  return true;
}
