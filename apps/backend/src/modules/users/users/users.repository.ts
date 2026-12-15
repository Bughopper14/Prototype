import {pool} from '../../../core/db/pool';
import {USER_TABLES} from '../../../core/db/user-tables';
import {many, one} from '../../../core/db/query';

export async function getAuthoritiesForActor(
  _role: string,
  _isAdmin: boolean,
  portalUserId?: number,
): Promise<string[]> {
  if (!pool || !portalUserId) return [];
  const rows = await many<{authority_name: string}>(
    `SELECT DISTINCT a.authority_name
     FROM ${USER_TABLES.user_app_roles} uar
     JOIN ${USER_TABLES.role_authorities} ra ON ra.role_id = uar.role_id
     JOIN ${USER_TABLES.authorities} a ON a.id = ra.authority_id
     WHERE uar.user_id = ? AND uar.app_id = 2`,
    [portalUserId],
  );
  return rows.map(r => r.authority_name);
}

export async function findUser(login: string, byId = false) {
  return one(
    `SELECT * FROM ${USER_TABLES.users} WHERE ${byId ? 'id = ?' : 'username = ? OR email = ?'} LIMIT 1`,
    byId ? [login] : [login, login],
  );
}

export async function syncCrmUser(input: {
  id: number;
  username: string;
  email?: string | null;
  name: string;
  role: string;
  isAdmin: boolean;
}) {
  if (pool && input.id) {
    await pool
      .execute(
        `UPDATE ${USER_TABLES.users}
         SET last_login_at = COALESCE(last_login_at, NOW()),
             is_admin = IF(? = 1 OR EXISTS (
               SELECT 1 FROM ${USER_TABLES.user_app_roles} uar
               JOIN ${USER_TABLES.roles} r ON r.id = uar.role_id
               WHERE uar.user_id = ${USER_TABLES.users}.id AND r.role_name = 'Super Admin'), 1, 0),
             updated_at = CURRENT_TIMESTAMP(3)
         WHERE id = ?`,
        [input.isAdmin ? 1 : 0, input.id],
      )
      .catch(() => {});
  }
  return `portal-${input.id}`;
}
