/** User-management API: the shared api() helper with the /um prefix (it redirects to login on an expired session), and a date formatter. */
import {api} from '@/shared/lib/api';

export function call(path: string, method = 'GET', body?: unknown) {
  return api(`/um${path}`, method, body);
}

// id-ID text (day/month/year with dots in the time) is kept: it is what the tables show today
export const fmt = (value: unknown) => (value ? new Date(String(value)).toLocaleString('id-ID') : '-');
