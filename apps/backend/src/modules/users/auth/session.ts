import crypto from 'node:crypto';
import jwt from 'jsonwebtoken';
import {
  SESSION_COOKIE,
  MAX_LIFETIME_MINUTES,
  ABSOLUTE_LIFETIME_MINUTES,
  sessionCookie,
  readCookie,
  withActor,
  setAuthenticator,
  type Actor,
  type SessionCheck,
  type AuthenticateOptions,
} from '../../../core/http/session-port';
import {pool} from '../../../core/db/pool';
import {USER_TABLES} from '../../../core/db/user-tables';
import {one} from '../../../core/db/query';
import {Problem} from '../../../core/domain';
import {findUser, getAuthoritiesForActor, syncCrmUser} from '../users/users.repository';


const DEV_JWT_SECRET = 'dev-jwt-secret-change-in-production';

/**
 * The signing secret. A missing, default or short (< 32 characters) secret is refused unless NODE_ENV is explicitly
 * 'development' or 'test': a missing NODE_ENV counts as production, because the default secret is public (it is in the source).
 */
export function resolveJwtSecret(env: NodeJS.ProcessEnv = process.env): string {
  const secret = env.JWT_SECRET;
  const dev = env.NODE_ENV === 'development' || env.NODE_ENV === 'test';
  if (!dev && (!secret || secret === DEV_JWT_SECRET || secret.length < 32))
    throw new Error('JWT_SECRET must be set to a random value of at least 32 characters (or set NODE_ENV=development for local work).');
  return secret || DEV_JWT_SECRET;
}
const JWT_SECRET = () => resolveJwtSecret();
/** Called at start-up so a bad secret stops the server with a clear message instead of failing on the first login. */
export const assertJwtSecret = () => void resolveJwtSecret();
/** Default idle timeout in minutes (env SESSION_INACTIVITY_MINUTES; 15 when it is not set). A user can have their own in User Management. */
const INACTIVITY_MINUTES = () => Number(process.env.SESSION_INACTIVITY_MINUTES || 15);
/** How long a session row stays in the session log after its last activity (env SESSION_LOG_KEEP_DAYS, default 30). */
const LOG_KEEP_DAYS = () => Math.max(1, Math.floor(Number(process.env.SESSION_LOG_KEEP_DAYS) || 30));
let lastPrune = 0;

/** Removes session rows that have been idle for more than LOG_KEEP_DAYS (every token is long expired by then). At most once an hour. */
function pruneSessionLog() {
  if (Date.now() - lastPrune < 60 * 60 * 1000) return;
  lastPrune = Date.now();
  pool
    .execute(`DELETE FROM ${USER_TABLES.session_logs} WHERE COALESCE(last_activity, login_time) < NOW() - INTERVAL ? DAY`, [LOG_KEEP_DAYS()])
    .catch(() => {});
}

export type CrmRole = {role: string; displayRole: string; isAdmin: boolean; hasAccess: boolean};

const ROLE_NAME_TO_CODE: Record<string, string> = {
  'Super Admin': 'ADMIN',
  'Marketing (MKT)': 'MKT',
  'Business Support (BS)': 'BS',
  'Credit Analyst (CA)': 'CA',
  'Legal Officer (LEGAL)': 'LEGAL',
  'Credit Committee': 'COMMITTEE',
  'Quality Assurance (QA)': 'QA',
  Finance: 'FINANCE',
  'Legal Approval': 'LEGAL_APPROVAL',
};

const SESSION_AUDIENCE = 'session';
const FILE_AUDIENCE = 'file';

/** Every session token expires: users with an inactivity timeout after the max lifetime, "unlimited" users after the (long) absolute lifetime. */
export const signSession = (uid: number, sid: string, unlimited = false) =>
  jwt.sign({uid, sid}, JWT_SECRET(), {
    expiresIn: `${unlimited ? ABSOLUTE_LIFETIME_MINUTES() : Math.max(MAX_LIFETIME_MINUTES(), 60)}m`,
    audience: SESSION_AUDIENCE,
  });

export const verifySession = (token: string) =>
  jwt.verify(token, JWT_SECRET(), {audience: SESSION_AUDIENCE}) as {uid: number; sid: string; iat?: number};

export const signFileToken = (fileId: string, userId: string) =>
  jwt.sign({fileId, userId}, JWT_SECRET(), {expiresIn: '15m', audience: FILE_AUDIENCE});

export const verifyFileToken = (token: string) =>
  jwt.verify(token, JWT_SECRET(), {audience: FILE_AUDIENCE}) as {fileId: string; userId: string};

/** Portal level administrator (users_users.is_admin or a Super Admin role on any app). It does NOT grant CRM access. */
export async function isAdminUser(userId: number) {
  const row = await one<{ok: number}>(
    `SELECT 1 AS ok
     FROM ${USER_TABLES.users} u
     LEFT JOIN ${USER_TABLES.user_app_roles} uar ON uar.user_id = u.id
     LEFT JOIN ${USER_TABLES.roles} r ON r.id = uar.role_id
     WHERE u.id = ? AND (u.is_admin = 1 OR r.role_name = 'Super Admin')
     LIMIT 1`,
    [userId],
  );
  return Boolean(row?.ok);
}

/** CRM access comes only from a role on the CRM app (app_id 2); no role means no CRM access, even for a portal administrator. */
export async function resolveCrmRole(userId: number): Promise<CrmRole> {
  const row = await one<{role_id: number; role_name: string}>(
    `SELECT r.id AS role_id, r.role_name
     FROM ${USER_TABLES.user_app_roles} uar
     JOIN ${USER_TABLES.roles} r ON r.id = uar.role_id
     WHERE uar.user_id = ? AND uar.app_id = 2
     ORDER BY r.id ASC
     LIMIT 1`,
    [userId],
  );
  if (!row) return {role: 'GUEST', displayRole: 'No CRM Role', isAdmin: false, hasAccess: false};
  const code =
    ROLE_NAME_TO_CODE[row.role_name] ||
    row.role_name
      .toUpperCase()
      .replace(/[^A-Z0-9]+/g, '_')
      .replace(/^_+|_+$/g, '');
  const isAdmin = row.role_name === 'Super Admin' || row.role_id === 2;
  return {role: code, displayRole: row.role_name, isAdmin, hasAccess: true};
}

export async function userTimeoutMinutes(userId: number, admin: boolean) {
  const row = await one<{session_timeout_minutes: number | null}>(
    `SELECT session_timeout_minutes FROM ${USER_TABLES.users} WHERE id = ?`,
    [userId],
  );
  if (row?.session_timeout_minutes !== undefined && row?.session_timeout_minutes !== null) {
    return Number(row.session_timeout_minutes);
  }
  return admin ? 0 : INACTIVITY_MINUTES();
}

export async function createSessionRecord(
  userId: number,
  ip: string | null,
  userAgent: string | null,
  appName = 'CRM Dashboard',
) {
  pruneSessionLog();
  const sid = crypto.randomUUID();
  const admin = await isAdminUser(userId);
  const timeout = await userTimeoutMinutes(userId, admin);
  const expiresSql = timeout > 0 ? 'DATE_ADD(NOW(), INTERVAL ? MINUTE)' : 'NULL';
  const params = timeout > 0 ? [userId, sid, ip, userAgent, appName, timeout] : [userId, sid, ip, userAgent, appName];
  await pool.execute(
    `INSERT INTO ${USER_TABLES.session_logs}
      (user_id, session_id, ip_address, user_agent, app_name, login_time, last_activity, expires_at, is_invalidated)
     VALUES (?, ?, ?, ?, ?, NOW(), NOW(), ${expiresSql}, 0)`,
    params,
  );
  await pool.execute(`UPDATE ${USER_TABLES.users} SET last_login_at = NOW() WHERE id = ?`, [userId]).catch(() => {});
  return {sid, unlimited: timeout === 0};
}

/** Ends every session of a user except `exceptSid` (after a password change). */
export async function endOtherSessions(userId: number, exceptSid?: string) {
  await pool.execute(
    `UPDATE ${USER_TABLES.session_logs} SET is_invalidated = 1, logout_time = COALESCE(logout_time, NOW())
     WHERE user_id = ? AND is_invalidated = 0 AND session_id <> ?`,
    [userId, exceptSid ?? ''],
  );
}

export async function endSession(sid: string) {
  if (!pool || !sid) return;
  await pool.execute(
    `UPDATE ${USER_TABLES.session_logs} SET is_invalidated = 1, logout_time = COALESCE(logout_time, NOW()) WHERE session_id = ?`,
    [sid],
  );
}

export async function logAudit(
  userId: number | null,
  action: string,
  ip: string | null = null,
  appName = 'CRM Dashboard',
) {
  if (!pool) return;
  await pool
    .execute(
      `INSERT INTO ${USER_TABLES.audit_logs} (user_id, action, app_name, ip_address, timestamp) VALUES (?, ?, ?, ?, NOW())`,
      [userId, action, appName, ip],
    )
    .catch(() => {});
}

export async function authenticate(token: string | null, options: AuthenticateOptions = {}): Promise<SessionCheck> {
  const touch = options.touch !== false;
  if (!token) return {ok: false, reason: 'Please sign in first.', reasonCode: 'no-session'};
  let payload: {uid: number; sid: string; iat?: number};
  try {
    payload = verifySession(token);
  } catch {
    return {ok: false, reason: 'Your session has ended. Please sign in again.', reasonCode: 'expired'};
  }

  const user = await findUser(String(payload.uid), true);
  if (!user || !user.is_active) {
    return {ok: false, reason: 'This account is inactive or was not found.', reasonCode: 'inactive'};
  }
  if (user.force_logout_at && payload.iat) {
    const forced = Math.floor(new Date(user.force_logout_at).getTime() / 1000);
    if (payload.iat <= forced) {
      return {ok: false, reason: 'Your session was ended by an administrator.', reasonCode: 'ended-by-admin'};
    }
  }

  // A valid session only proves who the user is. CRM routes check `actor.crmAccess` in the SessionGuard.
  const crm = await resolveCrmRole(user.id);

  const s = await one<{
    is_invalidated: number;
    logout_time: Date | null;
    idle: number;
    expired: number;
  }>(
    `SELECT is_invalidated, logout_time,
            TIMESTAMPDIFF(SECOND, COALESCE(last_activity, login_time), NOW()) AS idle,
            IF(expires_at IS NOT NULL AND expires_at < NOW(), 1, 0) AS expired
     FROM ${USER_TABLES.session_logs}
     WHERE session_id = ? AND user_id = ?
     LIMIT 1`,
    [payload.sid, user.id],
  );
  if (!s || s.is_invalidated || s.logout_time) {
    return {ok: false, reason: 'This session is not valid or was signed out.', reasonCode: 'signed-out'};
  }

  const timeout = await userTimeoutMinutes(user.id, await isAdminUser(user.id));
  if (timeout > 0) {
    if (Number(s.expired || 0) === 1 || Number(s.idle || 0) > timeout * 60) {
      await pool.query(
        `UPDATE ${USER_TABLES.session_logs} SET is_invalidated = 1, logout_time = NOW() WHERE session_id = ?`,
        [payload.sid],
      );
      return {
        ok: false,
        reason: `Your session ended after ${timeout} minutes without activity. Please sign in again.`,
        reasonCode: 'idle',
      };
    }
  }

  // Background polling (touch: false) is checked like any request but does not count as activity, or an open tab would never time out.
  if (touch) {
    const expiresUpdate = timeout > 0 ? ', expires_at = DATE_ADD(NOW(), INTERVAL ? MINUTE)' : '';
    const updateParams = timeout > 0 ? [timeout, payload.sid] : [payload.sid];
    await pool.query(`UPDATE ${USER_TABLES.session_logs} SET last_activity = NOW()${expiresUpdate} WHERE session_id = ?`, updateParams);
  }

  const name = user.full_name || user.username;
  const id = await syncCrmUser({
    id: user.id,
    username: user.username,
    email: user.email,
    name,
    role: crm.role,
    isAdmin: crm.isAdmin,
  });
  const authorities = await getAuthoritiesForActor(crm.role, crm.isAdmin, user.id);
  return {
    ok: true,
    actor: {
      id,
      portalUserId: user.id,
      sessionId: payload.sid,
      username: user.username,
      name,
      email: user.email || `${user.username}@portal.local`,
      role: crm.role,
      displayRole: crm.displayRole,
      isAdmin: crm.isAdmin,
      crmAccess: crm.hasAccess,
      authorities,
      source: 'portal',
    },
  };
}

/** True when the actor holds any of the listed authorities from their DB roles. */
export function actorHasAuthority(actor: Actor | null | undefined, ...authorities: string[]) {
  if (!actor) return false;
  return authorities.some(a => (actor.authorities || []).includes(a));
}

/** Allows the action when the actor's DB roles grant any of the authorities. */
export function requireAuthority(actor: Actor, ...authorities: string[]) {
  if (actorHasAuthority(actor, ...authorities)) return;
  throw new Problem(403, 'Your role cannot perform this action');
}

/** Allows the action when the actor holds an active CRM Dashboard role (`crmAccess`). */
export function requireCrmAccess(actor: Actor | null | undefined) {
  if (actor?.crmAccess) return;
  throw new Problem(403, 'This account has no role on the CRM Dashboard. Ask the IT admin for one.', [], undefined, 'NO_CRM_ROLE');
}

// The HTTP layer in core/ knows only the port (core/http/session-port.ts); this is the implementation behind it.
// Everything that used to be defined here is re-exported so the module imports stay as they are.
export {SESSION_COOKIE, sessionCookie, readCookie, withActor, type Actor, type SessionCheck};
setAuthenticator(authenticate);
