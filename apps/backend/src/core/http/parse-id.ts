import {Problem} from '../domain';

/** A route id (`/users/:id`) as a positive integer; anything else (abc, 1.5, -3, 0, empty) is a 400 instead of a NaN reaching SQL. */
export function parseId(value: unknown, label = 'id'): number {
  const text = String(value ?? '').trim();
  if (!/^\d{1,15}$/.test(text) || Number(text) < 1) throw new Problem(400, `The ${label} in the address is not valid.`);
  return Number(text);
}
