import {SESSION_COOKIE, authenticate, readCookie, type Actor} from './session';
import {ready} from '../../../core/ready';

type WithHeaders = {headers: Headers};

/** For the public /api/auth routes, which answer signed-out users themselves: the actor or null. */
export async function currentActor(request: WithHeaders): Promise<Actor | null> {
  await ready();
  const check = await authenticate(readCookie(request.headers.get('cookie'), SESSION_COOKIE));
  return check.ok ? check.actor : null;
}

/** The client address Express resolved (it only believes X-Forwarded-For from a trusted proxy, see TRUST_PROXY in main.ts). */
export const clientIp = (request: {ip?: string}) => request.ip || null;
