import {SESSION_REASON_OF_CODE, type ErrorCode} from '@liugong/shared';

export const API_BASE = '/api/v1';
const LOGIN_URL = '/login';
const DEDUPE_WINDOW_MS = 1500;

let isRedirecting = false;
/** Why the last request was answered 401 (a login reason code), so the session gate can show the real reason. */
let lastSessionReason: string | null = null;
export const takeSessionReason = () => {
  const reason = lastSessionReason;
  lastSessionReason = null;
  return reason;
};

function redirectToLogin(reason: string): Promise<never> {
  if (typeof window !== 'undefined' && !isRedirecting) {
    isRedirecting = true;
    const current = window.location.pathname + window.location.search;
    const nextParam = current && current !== '/login' ? `&next=${encodeURIComponent(current)}` : '';
    window.location.replace(`${LOGIN_URL}?reason=${encodeURIComponent(reason)}${nextParam}`);
  }
  return new Promise<never>(() => {});
}

/**
 * Every answer of the API has one shape: success {status:'success', statusCode, data, timestamp}, error {status:'error', statusCode, code, message, data?, timestamp}
 * (data of an error: {errors:[{field,detail}]} or {missing:[...]}).
 * This is the only place that reads it: callers get `data`, or a thrown Error with message, code, missing and status.
 * `auth` is for /api/auth/*: a 401 there is an answer ("wrong password"), not an expired session.
 */
async function request(path: string, method: string, body?: unknown, auth = false) {
  const isForm = body instanceof FormData;
  let response: Response;
  try {
    response = await fetch((auth ? '/api/auth' : API_BASE) + path, {
      method,
      credentials: 'same-origin',
      headers: body && !isForm ? {'Content-Type': 'application/json'} : {},
      body: body ? (isForm ? (body as FormData) : JSON.stringify(body)) : undefined,
    });
  } catch {
    throw new Error('Cannot connect to the server. Please try again.');
  }

  const text = await response.text();
  let data: any;
  try {
    data = JSON.parse(text);
  } catch {
    if (response.status === 401 && !auth) {
      lastSessionReason = null;
      if (path.startsWith('/auth/')) return null;
      return redirectToLogin('expired');
    }
    throw Object.assign(new Error('The server is temporarily unavailable. Please try again.'), {status: response.status});
  }

  if (response.status === 401 && !auth) {
    lastSessionReason = SESSION_REASON_OF_CODE[data?.code as ErrorCode] ?? null;
    // the session check itself (/auth/me) only reports that nobody is signed in: the session gate sends the user to the login page
    if (path.startsWith('/auth/')) return null;
    return redirectToLogin(lastSessionReason || 'expired');
  }

  if (!response.ok) {
    const fieldErrors = data.data?.errors?.length ? readableErrors(data.data.errors) : '';
    throw Object.assign(new Error(fieldErrors || data.message || 'Request failed'), {
      code: data?.code,
      missing: data?.data?.missing,
      status: response.status,
      requestId: response.headers.get('x-request-id'),
    });
  }
  return data?.status === 'success' ? data.data : data;
}

/**
 * Several components ask for the same resource (for example /notifications) while a page is rendering.
 * Identical GET requests made within a short window share one network call; any write clears the sharing.
 */
const recentReads = new Map<string, {startedAt: number; pending: boolean; result: Promise<any>}>();

/** "0.currentAssets: Invalid" becomes "Row 1 - Current assets: not a valid value". The same problem is shown once. */
function readableErrors(errors: {field?: string; detail?: string}[]) {
  const words = (key: string) => {
    const text = key.replace(/([a-z0-9])([A-Z])/g, '$1 $2').toLowerCase();
    return text.charAt(0).toUpperCase() + text.slice(1);
  };
  const lines = errors.map(e => {
    const parts = String(e.field || '').split('.').filter(Boolean);
    const label = parts.map(part => (/^\d+$/.test(part) ? `Row ${Number(part) + 1}` : words(part))).join(' - ');
    const detail = !e.detail || e.detail === 'Invalid' ? 'not a valid value' : e.detail;
    return label ? `${label}: ${detail}` : detail;
  });
  return [...new Set(lines)].join('\n');
}

export function api(path: string, method = 'GET', body?: unknown): Promise<any> {
  if (method !== 'GET') {
    recentReads.clear();
    return request(path, method, body);
  }

  const recent = recentReads.get(path);
  // a request that is still in flight is always shared, however slow it is; a finished one is shared for a short window
  if (recent && (recent.pending || Date.now() - recent.startedAt < DEDUPE_WINDOW_MS)) return recent.result;

  const result = request(path, method);
  const entry = {startedAt: Date.now(), pending: true, result};
  recentReads.set(path, entry);
  const settle = () => {
    entry.pending = false;
  };
  result.then(settle, () => {
    settle();
    if (recentReads.get(path) === entry) recentReads.delete(path);
  });
  return result;
}

/** The sign-in, sign-out and change-password calls (/api/auth/*): the same answer shape and the same thrown Error as api(). */
export const authApi = (path: string, method = 'POST', body?: unknown): Promise<any> => request(path, method, body, true);
