import {pool} from '../../../core/db/pool';
import {USER_TABLES} from '../../../core/db/user-tables';
import {many, one} from '../../../core/db/query';

/** What a user may do on the CRM: the authorities of their CRM roles, nothing else (a role name never counts). */
export async function getAuthoritiesForActor(portalUserId?: number): Promise<string[]> {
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
