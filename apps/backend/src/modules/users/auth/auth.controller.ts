import {Controller, Post, Res} from '@nestjs/common';
import {z} from 'zod';
import {Problem} from '../../../core/domain';
import {pool} from '../../../core/db/pool';
import {USER_TABLES} from '../../../core/db/user-tables';
import {ApiReq, type ApiRequest, type ApiResponse} from '../../../core/http/api-request';
import {Public} from '../../../core/http/public.decorator';
import {MAX_PASSWORD_LENGTH, MIN_PASSWORD_LENGTH, hashPassword, verifyPassword} from './password';
import {
  createSessionRecord,
  endSession,
  isAdminUser,
  logAudit,
  sessionCookie,
  signSession,
  userTimeoutMinutes,
  endOtherSessions,
} from './session';
import {clientIp, currentActor} from './current-actor';

/**
 * Failed logins, counted twice: per client address (a bot on one machine) and per username AND address (so a stranger
 * cannot lock someone else's account from another machine). Counts live in memory and fade after LOCK_MS.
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
    // Browser form post fallback answers with redirects instead of JSON; a JSON request gets the problem answer every API error has.
    const fail = (message: string, status: number) => {
      if (isForm) return res.redirect(303, `/login?reason=${encodeURIComponent(message)}`);
      throw new Problem(status, message);
    };

    const ip = clientIp(req);
    const ipKey = `ip:${ip || 'local'}`;
    if (locked(ipKey, MAX_ATTEMPTS_PER_IP)) {
      return fail('Too many login attempts. Try again in 15 minutes.', 429);
    }

    const parsed = z
      .object({username: z.string().min(1).max(100), password: z.string().min(1).max(MAX_PASSWORD_LENGTH), next: z.string().max(2048).optional()})
      .safeParse(req.body);
    if (!parsed.success) return fail('Enter username and password', 422);
    const {username, password, next} = parsed.data;
    const userKey = `user:${ip || 'local'}:${username.trim().toLowerCase()}`;
    if (locked(userKey, MAX_ATTEMPTS_PER_USER)) {
      return fail('Too many login attempts. Try again in 15 minutes.', 429);
    }

    const [rows] = await pool.query<any[]>(`SELECT * FROM ${USER_TABLES.users} WHERE username = ? AND is_active = 1`, [
      username.trim(),
    ]);
    const user = rows[0];
    const passwordOk = await verifyPassword(password, user ? user.password_hash : await DUMMY_HASH);
    if (!user || !passwordOk) {
      countFailure(ipKey);
      countFailure(userKey);
      return fail('Invalid username or password', 401);
    }
    attempts.delete(ipKey);
    attempts.delete(userKey);

    const admin = await isAdminUser(user.id);
    const timeout = await userTimeoutMinutes(user.id, admin);
    const unlimited = timeout === 0;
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
    if (!actor) throw new Problem(401, 'Your session is not valid. Please sign in again.');
    const {current_password = '', new_password = ''} = (req.body || {}) as {
      current_password?: string;
      new_password?: string;
    };
    // a refusal is the problem answer every API error has (both screens read `message`)
    const refuse = (status: number, message: string): never => {
      throw new Problem(status, message);
    };
    if (!current_password || !new_password) return refuse(400, 'All fields are required.');
    if (typeof current_password !== 'string' || typeof new_password !== 'string' || new_password.length > MAX_PASSWORD_LENGTH)
      return refuse(400, `The new password must be at most ${MAX_PASSWORD_LENGTH} characters.`);
    if (new_password.length < MIN_PASSWORD_LENGTH)
      return refuse(422, `The new password must be at least ${MIN_PASSWORD_LENGTH} characters.`);

    const [rows] = await pool.query<any[]>(`SELECT password_hash FROM ${USER_TABLES.users} WHERE id = ? AND is_active = 1`, [
      actor.portalUserId,
    ]);
    if (!rows[0]) return refuse(404, 'User not found.');
    if (!(await verifyPassword(current_password.slice(0, MAX_PASSWORD_LENGTH), rows[0].password_hash)))
      return refuse(403, 'The current password is wrong.');

    await pool.query(`UPDATE ${USER_TABLES.users} SET password_hash = ?, updated_at = CURRENT_TIMESTAMP(3) WHERE id = ?`, [
      await hashPassword(new_password),
      actor.portalUserId,
    ]);
    // A changed password ends every other session of the account (a stolen cookie stops working); this one stays.
    await endOtherSessions(actor.portalUserId, actor.sessionId);
    await logAudit(actor.portalUserId, 'Changed Password', clientIp(req), 'Portal Hub');
    return {success: true};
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
