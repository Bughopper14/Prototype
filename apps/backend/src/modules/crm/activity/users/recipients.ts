import {pool} from '../../../../core/db/pool';
import {USER_TABLES} from '../../../../core/db/user-tables';
import {placeholders} from '../../../../core/db/placeholders';

/**
 * Read-only bridge to the users tables: which active users hold an authority, and which ids are active. Used to pick
 * notification recipients. This file names only users tables (through USER_TABLES), never a CRM table, and never writes.
 */

/** Active users whose role grants any of the given authority names in the CRM app. */
export async function holdersOf(authorityNames: string[]): Promise<number[]> {
  const names = [...new Set(authorityNames.filter(Boolean))];
  if (!names.length) return [];
  const [rows] = await pool.query<any[]>(
    `SELECT DISTINCT u.id FROM ${USER_TABLES.users} u
     JOIN ${USER_TABLES.user_app_roles} uar ON uar.user_id = u.id
     JOIN ${USER_TABLES.role_authorities} ra ON ra.role_id = uar.role_id
     JOIN ${USER_TABLES.authorities} au ON au.id = ra.authority_id AND au.app_id = uar.app_id
     WHERE u.is_active = 1 AND au.authority_name IN (${placeholders(names.length)})`,
    names,
  );
  return rows.map(r => Number(r.id));
}

/** authority_name -> active holders [{ userId, name }] in the CRM app. */
export async function authorityHoldersMap(
  authorityNames: string[],
): Promise<Map<string, {userId: number; name: string}[]>> {
  const names = [...new Set(authorityNames.map(a => String(a || '').trim()).filter(Boolean))];
  const out = new Map<string, {userId: number; name: string}[]>();
  if (!names.length) return out;
  const [rows] = await pool.query<any[]>(
    `SELECT DISTINCT au.authority_name, u.id,
            COALESCE(NULLIF(TRIM(u.full_name), ''), u.username) AS display_name
     FROM ${USER_TABLES.users} u
     JOIN ${USER_TABLES.user_app_roles} uar ON uar.user_id = u.id
     JOIN ${USER_TABLES.role_authorities} ra ON ra.role_id = uar.role_id
     JOIN ${USER_TABLES.authorities} au ON au.id = ra.authority_id AND au.app_id = uar.app_id
     WHERE u.is_active = 1 AND uar.app_id = 2 AND au.authority_name IN (${names.map(() => '?').join(',')})
     ORDER BY u.id ASC`,
    names,
  );
  for (const r of rows) {
    const auth = String(r.authority_name);
    const item = {userId: Number(r.id), name: String(r.display_name || `User #${r.id}`)};
    out.set(auth, [...(out.get(auth) ?? []), item]);
  }
  return out;
}

/** Active authority names granted to an active user via their CRM app roles. */
export async function authoritiesOfUser(userId: number): Promise<string[]> {
  if (!Number.isInteger(userId) || userId <= 0) return [];
  const [rows] = await pool.query<any[]>(
    `SELECT DISTINCT au.authority_name
     FROM ${USER_TABLES.users} u
     JOIN ${USER_TABLES.user_app_roles} uar ON uar.user_id = u.id
     JOIN ${USER_TABLES.role_authorities} ra ON ra.role_id = uar.role_id
     JOIN ${USER_TABLES.authorities} au ON au.id = ra.authority_id AND au.app_id = uar.app_id
     WHERE u.is_active = 1 AND u.id = ? AND uar.app_id = 2`,
    [userId],
  );
  return rows.map(r => String(r.authority_name)).filter(Boolean);
}

/** Those of the given user ids that belong to an active user. */
export async function activeOf(userIds: number[]): Promise<number[]> {
  const ids = [...new Set(userIds.filter(id => Number.isInteger(id) && id > 0))];
  if (!ids.length) return [];
  const [rows] = await pool.query<any[]>(`SELECT id FROM ${USER_TABLES.users} WHERE is_active = 1 AND id IN (${placeholders(ids.length)})`, ids);
  return rows.map(r => Number(r.id));
}

/** user id -> display name (full name or username) for notification target labels. */
export async function userDisplayNames(userIds: number[]): Promise<Map<number, string>> {
  const ids = [...new Set(userIds.filter(id => Number.isInteger(id) && id > 0))];
  if (!ids.length) return new Map();
  const [rows] = await pool.query<any[]>(
    `SELECT id, COALESCE(NULLIF(TRIM(full_name), ''), username) AS display_name
     FROM ${USER_TABLES.users} WHERE id IN (${placeholders(ids.length)})`,
    ids,
  );
  return new Map(rows.map(r => [Number(r.id), String(r.display_name || `User #${r.id}`)]));
}
