import type {z} from 'zod';
import {Problem} from '../domain';

/** Validates `body` with a zod schema; a failure becomes a 422 Problem that lists each wrong field ("path: message"). */
export function parseOrProblem<S extends z.ZodTypeAny>(schema: S, body: unknown): z.infer<S> {
  const parsed = schema.safeParse(body);
  if (!parsed.success) throw new Problem(422, parsed.error.issues.map(i => `${i.path.join('.')}: ${i.message}`).join('; '));
  return parsed.data;
}
