import type {PoolConnection} from 'mysql2/promise';
import {pool} from '../../../../core/db/pool';
import {USER_TABLES} from '../../../../core/db/user-tables';
import {placeholders} from '../../../../core/db/placeholders';

type Db = Pick<PoolConnection, 'query' | 'execute'>;

/**
 * Read-only bridge to the users tables: which active users hold an authority, and which ids are active. Used to pick
 * notification recipients. This file names only users tables (through USER_TABLES), never a CRM table, and never writes.
 */

/** Active users whose role grants any of the given authority names in the CRM app (`app_id = 2`). */
export async function holdersOf(authorityNames: string[], db: Db = pool): Promise<number[]> {
  const names = [...new Set(authorityNames.map(a => String(a || '').trim()).filter(Boolean))];
  if (!names.length) return [];
  const [rows] = await db.query<any[]>(
    `SELECT DISTINCT u.id FROM ${USER_TABLES.users} u
     JOIN ${USER_TABLES.user_app_roles} uar ON uar.user_id = u.id
     JOIN ${USER_TABLES.role_authorities} ra ON ra.role_id = uar.role_id
     JOIN ${USER_TABLES.authorities} au ON au.id = ra.authority_id AND au.app_id = uar.app_id
     WHERE u.is_active = 1 AND uar.app_id = 2 AND au.authority_name IN (${placeholders(names.length)})
     ORDER BY u.id ASC`,
    names,
  );
  return rows.map(r => Number(r.id));
}

/** Those of the given user ids that belong to an active user. */
export async function activeOf(userIds: number[], db: Db = pool): Promise<number[]> {
  const ids = [...new Set(userIds.filter(id => Number.isInteger(id) && id > 0))];
  if (!ids.length) return [];
  const [rows] = await db.query<any[]>(
    `SELECT id FROM ${USER_TABLES.users} WHERE is_active = 1 AND id IN (${placeholders(ids.length)})`,
    ids,
  );
  return rows.map(r => Number(r.id));
}

/** user id -> display name (full name or username) for notification target labels. */
export async function userDisplayNames(userIds: number[], db: Db = pool): Promise<Map<number, string>> {
  const ids = [...new Set(userIds.filter(id => Number.isInteger(id) && id > 0))];
  if (!ids.length) return new Map();
  const [rows] = await db.query<any[]>(
    `SELECT id, COALESCE(NULLIF(TRIM(full_name), ''), username) AS display_name
     FROM ${USER_TABLES.users} WHERE id IN (${placeholders(ids.length)})`,
    ids,
  );
  return new Map(rows.map(r => [Number(r.id), String(r.display_name || `User #${r.id}`)]));
}
