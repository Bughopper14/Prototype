import {DEED_APPROVE_AUTHORITY} from '@liugong/shared';
import type {PoolConnection} from 'mysql2/promise';
import {pool} from '../../../core/db/pool';
import {USER_TABLES} from '../../../core/db/user-tables';
import {exec, many, one} from '../../../core/db/query';
import {hashPassword} from '../auth/password';

export const publicUser = (u: any) => ({
  id: u.id,
  username: u.username,
  full_name: u.full_name,
  position: u.position,
  dept_id: u.dept_id ?? null,
  department_code: u.department_code ?? null,
  department_name: u.department_name ?? null,
  email: u.email,
  phone: u.phone ?? null,
  is_active: Boolean(u.is_active),
  is_admin: Boolean(u.is_admin),
  is_placeholder: Boolean(u.is_placeholder),
  session_timeout_minutes: u.session_timeout_minutes ?? 15,
  force_logout_at: u.force_logout_at ?? null,
  last_login_at: u.last_login_at ?? null,
  created_at: u.created_at,
  updated_at: u.updated_at ?? null,
});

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

export async function userCount() {
  const row = await one<{n: number}>(`SELECT COUNT(*) AS n FROM ${USER_TABLES.users}`);
  return Number(row?.n ?? 0);
}

export async function findUser(login: string, byId = false) {
  return one(
    `SELECT * FROM ${USER_TABLES.users} WHERE ${byId ? 'id = ?' : 'username = ? OR email = ?'} LIMIT 1`,
    byId ? [login] : [login, login],
  );
}

export async function createUser(body: any, bootstrap = false) {
  const result = await exec(
    `INSERT INTO ${USER_TABLES.users}
      (username, password_hash, full_name, position, dept_id, email, phone, is_active, is_admin, session_timeout_minutes)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    [
      body.username,
      await hashPassword(body.password),
      body.full_name || body.username,
      body.position || null,
      body.dept_id ? Number(body.dept_id) : null,
      body.email || null,
      body.phone || null,
      body.is_active === undefined ? 1 : body.is_active ? 1 : 0,
      bootstrap || body.is_admin ? 1 : 0,
      body.session_timeout_minutes ?? 60,
    ],
  );
  if (bootstrap) {
    await exec(
      `INSERT IGNORE INTO ${USER_TABLES.user_app_roles} (user_id, app_id, role_id)
       SELECT ?, r.app_id, r.id FROM ${USER_TABLES.roles} r WHERE r.role_name = 'Super Admin'`,
      [result.insertId],
    );
  }
  return result.insertId;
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

export async function canUserApproveDeed(portalUserId: number): Promise<boolean> {
  const row = await one(
    `SELECT 1 AS ok
     FROM ${USER_TABLES.user_app_roles} uar
     JOIN ${USER_TABLES.role_authorities} ra ON ra.role_id = uar.role_id
     JOIN ${USER_TABLES.authorities} au ON au.id = ra.authority_id
     WHERE uar.user_id = ? AND uar.app_id = 2 AND au.authority_name = ? LIMIT 1`,
    [portalUserId, DEED_APPROVE_AUTHORITY],
  );
  return Boolean(row);
}

/** Normalized schema manages `created_by` / `updated_by` explicitly in repository queries. */
export async function auditTable(_table: string, _conn?: PoolConnection) {
  return;
}

export async function initializeAudit() {
  return;
}
