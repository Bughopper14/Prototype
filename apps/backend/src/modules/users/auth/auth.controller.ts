import {Controller, Post, Res} from '@nestjs/common';
import {z} from 'zod';
import {pool} from '../../../core/db/pool';
import {USER_TABLES} from '../../../core/db/user-tables';
import {ApiReq, type ApiRequest, type ApiResponse} from '../../../core/http/api-request';
import {Public} from '../../../core/http/public.decorator';
import {hashPassword, verifyPassword} from './password';
import {
  createSessionRecord,
  endSession,
  isAdminUser,
  logAudit,
  sessionCookie,
  signSession,
  userTimeoutMinutes,
} from './session';
import {clientIp, currentActor} from './current-actor';

/**
 * Failed logins, counted twice: per client address (a bot on one machine) and per username (a bot that rotates
 * addresses against one account). Counts live in memory and fade after LOCK_MS.
 */
const attempts = new Map<string, {count: number; until: number}>();
const MAX_ATTEMPTS_PER_IP = 10;
const MAX_ATTEMPTS_PER_USER = 20;
const LOCK_MS = 15 * 60 * 1000;
const MAX_TRACKED = 5000;

const locked = (key: string, max: number) => {
  const e = attempts.get(key);
  return !!e && e.until > Date.now() && e.count >= max;
};
const countFailure = (key: string) => {
  const e = attempts.get(key);
  attempts.set(key, {count: (e && e.until > Date.now() ? e.count : 0) + 1, until: Date.now() + LOCK_MS});
  if (attempts.size > MAX_TRACKED) for (const [k, v] of attempts) if (v.until <= Date.now()) attempts.delete(k);
};

/** A real hash to check against when the username does not exist, so a missing user costs the same time as a wrong password. */
const DUMMY_HASH = hashPassword('no-such-user');

/** Only same-site relative paths may be used as a post-login destination. */
const safeNext = (next?: string | null) =>
  next && /^\/(?![/\x5c])/.test(next) && !/[\r\n]/.test(next) ? next : '/gallery';

/**
 * /api/auth/*: login, logout, change-password. All public: each one answers signed-out users itself
 * (login works without a session; the others reply 401 or simply clear the cookie).
 */
@Public()
@Controller('api/auth')
export class AuthController {
  @Post('login')
  async login(@ApiReq() req: ApiRequest, @Res() res: ApiResponse) {
    const isForm = (req.headers.get('content-type') || '').includes('application/x-www-form-urlencoded');
    // Browser form post fallback answers with redirects instead of JSON.
    const fail = (message: string, status: number) =>
      isForm
        ? res.redirect(303, `/login?reason=${encodeURIComponent(message)}`)
        : res.status(status).json({error: message});

    const ip = clientIp(req);
    const ipKey = `ip:${ip || 'local'}`;
    if (locked(ipKey, MAX_ATTEMPTS_PER_IP)) {
      return fail('Too many login attempts. Try again in 15 minutes.', 429);
    }

    const parsed = z
      .object({username: z.string().min(1).max(100), password: z.string().min(1).max(512), next: z.string().max(2048).optional()})
      .safeParse(req.body);
    if (!parsed.success) return fail('Enter username and password', 422);
    const {username, password, next} = parsed.data;
    const userKey = `user:${username.trim().toLowerCase()}`;
    if (locked(userKey, MAX_ATTEMPTS_PER_USER)) {
      return fail('Too many login attempts. Try again in 15 minutes.', 429);
    }

    const [rows] = await pool.query<any[]>(`SELECT * FROM ${USER_TABLES.users} WHERE username = ? AND is_active = 1`, [
      username.trim(),
    ]);
    const user = rows[0];
    const passwordOk = verifyPassword(password, user ? user.password_hash : DUMMY_HASH);
    if (!user || !passwordOk) {
      countFailure(ipKey);
      countFailure(userKey);
      return fail('Invalid username or password', 401);
    }
    attempts.delete(ipKey);
    attempts.delete(userKey);

    const admin = await isAdminUser(user.id);
    const timeout = await userTimeoutMinutes(user.id, admin);
    const unlimited = timeout === 0 || admin;
    const {sid} = await createSessionRecord(
      user.id,
      ip,
      req.headers.get('user-agent') || null,
      'Portal Hub',
    );
    await logAudit(user.id, 'User Login', ip, 'Portal Hub');
    res.setHeader('Set-Cookie', sessionCookie(signSession(user.id, sid, unlimited), req.headers, unlimited));
    return isForm ? res.redirect(303, safeNext(next)) : {ok: true, redirect: safeNext(next)};
  }

  @Post('logout')
  async logout(@ApiReq() req: ApiRequest, @Res() res: ApiResponse) {
    await this.endCurrentSession(req, res);
    return {ok: true};
  }

  @Post('change-password')
  async changePassword(@ApiReq() req: ApiRequest, @Res() res: ApiResponse) {
    const actor = await currentActor(req);
    if (!actor)
      return res.status(401).json({success: false, error: 'Your session is not valid. Please sign in again.'});
    const {current_password = '', new_password = ''} = (req.body || {}) as {
      current_password?: string;
      new_password?: string;
    };
    if (!current_password || !new_password) return {success: false, error: 'All fields are required.'};
    if (String(new_password).length < 6) return {success: false, error: 'The new password must be at least 6 characters.'};

    const [rows] = await pool.query<any[]>(`SELECT password_hash FROM ${USER_TABLES.users} WHERE id = ? AND is_active = 1`, [
      actor.portalUserId,
    ]);
    if (!rows[0]) return {success: false, error: 'User not found.'};
    if (!verifyPassword(current_password, rows[0].password_hash))
      return {success: false, error: 'Password saat ini salah.'};

    await pool.query(`UPDATE ${USER_TABLES.users} SET password_hash = ?, updated_at = CURRENT_TIMESTAMP(3) WHERE id = ?`, [
      hashPassword(new_password),
      actor.portalUserId,
    ]);
    await logAudit(actor.portalUserId, 'Changed Password', clientIp(req), 'Portal Hub');
    return {success: true};
  }

  @Post('heartbeat')
  async heartbeat(@ApiReq() req: ApiRequest, @Res() res: ApiResponse) {
    const actor = await currentActor(req);
    if (!actor) return res.status(401).json({status: 'expired', message: 'No session found'});
    const timeout = await userTimeoutMinutes(actor.portalUserId, actor.isAdmin);
    return {
      status: 'active',
      user: actor.username,
      isAdmin: actor.isAdmin,
      inactivity_timeout_minutes: timeout,
    };
  }
  private async endCurrentSession(req: ApiRequest, res: ApiResponse) {
    const actor = await currentActor(req);
    if (actor) {
      if (actor.sessionId) await endSession(actor.sessionId);
      await logAudit(actor.portalUserId, 'User Logout', clientIp(req), 'Portal Hub');
    }
    res.setHeader('Set-Cookie', sessionCookie(null, req.headers));
  }
}
