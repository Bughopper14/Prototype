import type {RequestHandler} from 'express';
import {Problem} from '../domain';
import {toProblem} from './problem';

/** Counts hits per key in fixed windows, in memory. Old windows are dropped once more than `maxTracked` keys are held. */
export function createWindowCounter(limit: number, windowMs = 60_000, maxTracked = 10_000, now: () => number = Date.now) {
  const slots = new Map<string, {since: number; count: number}>();
  return {
    /** Records a hit; false when the key is over its limit in the current window (limit 0 = never refuse). */
    hit(key: string): boolean {
      if (limit <= 0) return true;
      const t = now();
      const slot = slots.get(key);
      if (!slot || t - slot.since >= windowMs) {
        slots.set(key, {since: t, count: 1});
        if (slots.size > maxTracked) for (const [k, v] of slots) if (t - v.since >= windowMs) slots.delete(k);
        return true;
      }
      return ++slot.count <= limit;
    },
    size: () => slots.size,
  };
}

/** Requests per minute and client address for /api (env RATE_LIMIT_PER_MINUTE, default 600; 0 turns it off). */
export const rateLimitPerMinute = (env: NodeJS.ProcessEnv = process.env) => {
  const value = Number(env.RATE_LIMIT_PER_MINUTE);
  return env.RATE_LIMIT_PER_MINUTE === undefined || env.RATE_LIMIT_PER_MINUTE === '' || !Number.isFinite(value) || value < 0 ? 600 : Math.floor(value);
};

export function rateLimiter(limit = rateLimitPerMinute(), now: () => number = Date.now): RequestHandler {
  const counter = createWindowCounter(limit, 60_000, 10_000, now);
  return (req, res, next) => {
    if (counter.hit(req.ip || 'local')) return next();
    const {status, body} = toProblem(new Problem(429, 'Too many requests. Wait a moment and try again.'));
    res.locals.logMessage = String(body.message);
    res.setHeader('Retry-After', '60');
    res.status(status).type('application/problem+json').send(JSON.stringify(body));
  };
}
