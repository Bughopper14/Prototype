import {Controller, Post} from '@nestjs/common';
import {API_PREFIX, ApiReq, type ApiRequest} from '../../core/http/api-request';
import {Public} from '../../core/http/public.decorator';
import {Problem} from '../../core/domain';
import {logFrontend} from '../../core/logging/app-logger';
import type {LogLevel, LogService} from '../../core/logging/log-format';
import {SESSION_COOKIE, authenticate, readCookie} from '../auth/session';

const LEVELS = new Set<LogLevel>(['DEBUG', 'INFO', 'WARN', 'ERROR']);
const SERVICES = new Set<LogService>(['API', 'JS', 'NAV', 'CONS']);
const MAX_EVENTS = 100;
/** The browser sends its log in small batches; more than this many batches a minute from one address is refused. */
const MAX_BATCHES_PER_MINUTE = 120;
const batches = new Map<string, {since: number; count: number}>();

const str = (v: unknown, max: number) => (typeof v === 'string' ? v.slice(0, max) : undefined);
const num = (v: unknown) => (typeof v === 'number' && Number.isFinite(v) ? v : undefined);

/**
 * Receives what the browser logged (the requests it made, errors, page changes) and writes it to the frontend log file
 * in the same line format as the backend's own log. Reachable without a session (errors also happen on the login page);
 * the user column is filled when the browser has a valid session.
 */
@Controller(API_PREFIX)
export class ClientLogsController {
  @Public()
  @Post('client-logs')
  async receive(@ApiReq() req: ApiRequest) {
    const ip = req.headers.get('x-forwarded-for') || 'local';
    const now = Date.now();
    const slot = batches.get(ip);
    if (!slot || now - slot.since > 60_000) batches.set(ip, {since: now, count: 1});
    else if (++slot.count > MAX_BATCHES_PER_MINUTE) throw new Problem(429, 'Too many log uploads');

    const events = Array.isArray(req.body?.events) ? req.body.events.slice(0, MAX_EVENTS) : [];
    if (!events.length) return;
    let user: string | undefined;
    try {
      const check = await authenticate(readCookie(req.headers.get('cookie'), SESSION_COOKIE));
      if (check.ok) user = `${check.actor.id}:${check.actor.username}`; // the same "id:username" as the backend log
    } catch {
      /* no session: the user column stays empty */
    }
    for (const e of events) {
      if (!e || typeof e !== 'object') continue;
      const time = num(e.time);
      logFrontend({
        // the browser's clock is trusted only when it is close to the server's
        time: time && Math.abs(time - now) < 24 * 3600 * 1000 ? time : now,
        level: LEVELS.has(e.level) ? e.level : 'INFO',
        service: SERVICES.has(e.service) ? e.service : 'JS',
        tookMs: num(e.tookMs),
        status: num(e.status),
        method: str(e.method, 6),
        endpoint: str(e.endpoint, 300),
        handler: str(e.handler, 80),
        user,
        reqId: str(e.reqId, 8),
        message: str(e.message, 1000) || '-',
        detail: str(e.detail, 4000),
      });
    }
  }
}
