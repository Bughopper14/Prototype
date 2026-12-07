import {mysqlActor} from '../db/audit-context';

/**
 * What the HTTP layer needs to know about a session. The real login / user lookup lives in modules/users/auth/session.ts, which
 * registers `authenticate` here at start-up, so core/ never imports a module.
 */
export const SESSION_COOKIE = 'los_session';

export const MAX_LIFETIME_MINUTES = () => Number(process.env.SESSION_MAX_LIFETIME_MINUTES || 480);
/** Absolute lifetime of a session that has no inactivity timeout (administrators, "unlimited" users): long, but never endless. */
export const ABSOLUTE_LIFETIME_MINUTES = () => Math.max(Number(process.env.SESSION_ABSOLUTE_MINUTES) || 720, 60);

export type Actor = {
  id: string;
  portalUserId: number;
  sessionId?: string;
  username: string;
  name: string;
  email: string;
  role: string;
  displayRole: string;
  isAdmin: boolean;
  /** True when the user holds a role on the CRM app. Without it the session is valid for the portal only. */
  crmAccess: boolean;
  authorities: string[];
  source: 'portal';
};


/** `reasonCode` is the short code the login screen turns into a message: no-session, expired, inactive, ended-by-admin, signed-out, idle. */
export type SessionCheck = {ok: true; actor: Actor} | {ok: false; reason: string; reasonCode?: string};

/** `touch: false` checks the session without counting the request as user activity (background polling must not keep a session alive). */
export type AuthenticateOptions = {touch?: boolean};

export function isHttps(headers?: Headers) {
  if (process.env.COOKIE_SECURE === 'true') return true;
  if (process.env.COOKIE_SECURE === 'false') return false;
  return (headers?.get('x-forwarded-proto') || '').split(',')[0].trim() === 'https';
}

export function sessionCookie(token: string | null, headers?: Headers, unlimited = false) {
  const parts = [`${SESSION_COOKIE}=${token ?? ''}`, 'Path=/', 'HttpOnly', 'SameSite=Lax'];
  if (token === null) parts.push('Max-Age=0');
  else parts.push(`Max-Age=${(unlimited ? ABSOLUTE_LIFETIME_MINUTES() : Math.max(MAX_LIFETIME_MINUTES(), 60)) * 60}`);
  if (isHttps(headers)) parts.push('Secure');
  return parts.join('; ');
}

export function readCookie(header: string | null | undefined, name: string) {
  if (!header) return null;
  for (const part of header.split(';')) {
    const idx = part.indexOf('=');
    if (idx < 0) continue;
    if (part.slice(0, idx).trim() === name) {
      try {
        return decodeURIComponent(part.slice(idx + 1).trim());
      } catch {
        return null; // a malformed escape (%zz) is no cookie
      }
    }
  }
  return null;
}

/** Runs `fn` with the audit actor bound. */
export const withActor = <T>(actor: Actor | null, fn: () => Promise<T>) =>
  mysqlActor.run(actor?.id ?? null, fn);

type Authenticator = (token: string | null, options?: AuthenticateOptions) => Promise<SessionCheck>;
let authenticator: Authenticator | null = null;

/** Called once by modules/users/auth/session.ts. */
export const setAuthenticator = (fn: Authenticator) => {
  authenticator = fn;
};

export async function authenticate(token: string | null, options?: AuthenticateOptions): Promise<SessionCheck> {
  if (!authenticator) throw new Error('No session authenticator is registered (modules/users/auth/session.ts was not loaded).');
  return authenticator(token, options);
}
