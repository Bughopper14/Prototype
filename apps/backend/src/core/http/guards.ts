import {type CanActivate, type ExecutionContext, Injectable} from '@nestjs/common';
import {Reflector} from '@nestjs/core';
import {SESSION_COOKIE, authenticate, readCookie} from './session-port';
import {Problem} from '../domain';
import {ready} from '../ready';
import {WRITE_METHODS, type HttpRequest} from './api-request';
import {IS_PORTAL, IS_PUBLIC} from './public.decorator';
import {SessionRequired} from './problem';

/**
 * Global guards, registered in this order in AppModule:
 *   OriginGuard → SessionGuard
 */

const trustProxyEnabled = () => {
  const value = (process.env.TRUST_PROXY || '').trim().toLowerCase();
  return value !== '' && value !== 'false' && value !== '0';
};

/** CSRF protection: a write sent by a browser from another origin is refused. */
@Injectable()
export class OriginGuard implements CanActivate {
  canActivate(ctx: ExecutionContext) {
    const req = ctx.switchToHttp().getRequest<HttpRequest>();
    const origin = req.headers.origin;
    if (!origin || !WRITE_METHODS.has(req.method)) return true;
    // X-Forwarded-Host is only believed behind a proxy the operator declared (TRUST_PROXY); otherwise a client could forge it.
    const host = (trustProxyEnabled() && req.headers['x-forwarded-host']) || req.headers.host;
    let originHost: string | null = null;
    try {
      originHost = new URL(origin).host;
    } catch {
      // not a URL (e.g. "null" from a sandboxed page or a redirect): a write from it is refused
      throw new Problem(403, 'Origin is not allowed');
    }
    if (originHost !== host) throw new Problem(403, 'Origin is not allowed');
    return true;
  }
}

/** Checks the database is ready, then requires a valid session unless the route is @Public(). */
@Injectable()
export class SessionGuard implements CanActivate {
  constructor(private readonly reflector: Reflector) {}

  async canActivate(ctx: ExecutionContext) {
    await ready();
    const isPublic = this.reflector.getAllAndOverride<boolean>(IS_PUBLIC, [ctx.getHandler(), ctx.getClass()]);
    if (isPublic) return true;
    const req = ctx.switchToHttp().getRequest<HttpRequest>();
    // the notification badge polls every few seconds: that must not count as the user being active
    const background = req.method === 'GET' && /^\/api\/v1\/notifications\/?(\?|$)/.test(req.originalUrl || req.url || '');
    const check = await authenticate(readCookie(req.headers.cookie, SESSION_COOKIE), {touch: !background});
    if (!check.ok) throw new SessionRequired(check.reason, check.reasonCode);
    const isPortal = this.reflector.getAllAndOverride<boolean>(IS_PORTAL, [ctx.getHandler(), ctx.getClass()]);
    if (!isPortal && !check.actor.crmAccess) throw new Problem(403, 'This account has no role on the CRM Dashboard. Ask the IT admin for one.', [], undefined, 'NO_CRM_ROLE');
    req.actor = check.actor;
    return true;
  }
}
