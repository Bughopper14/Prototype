/**
 * The error screens of the app: what each kind says and how it looks. Pure data (no React), so the text lives in one place.
 * `errorKindOf` turns a failed API call into one of these kinds (or null when the problem is only a message next to a form field).
 */
export type ErrorKind =
  | 'page-not-found'
  | 'data-not-found'
  | 'access-restricted'
  | 'application-access-restricted'
  | 'no-crm-role'
  | 'server-error'
  | 'cannot-connect'
  | 'too-many-requests'
  | 'service-unavailable'
  | 'screen-crashed';

/** The icon of the white tile: a magnifier (record not found), a crossed file (page not found), a lock (not allowed), a clock (too many requests), a triangle (something failed), no wifi, a wrench (not ready). */
export type ErrorIcon = 'search' | 'file' | 'lock' | 'clock' | 'alert' | 'offline' | 'wrench';
/** The colour of the icon: navy, info (blue), warning (orange), danger (red). */
export type ErrorTone = 'navy' | 'info' | 'warning' | 'danger';

export type ErrorPageSpec = {
  code: string;
  icon: ErrorIcon;
  tone: ErrorTone;
  /** `{subject}` is replaced by the thing that was not found (Application, Customer, ...). */
  title: string;
  message: string;
  /** Whether a "Try again" button makes sense for this kind. */
  retry: boolean;
  /** Whether the reference code is shown: only where IT needs it to find the failed request in the log. */
  showReference?: boolean;
};

export const ERROR_PAGES: Record<ErrorKind, ErrorPageSpec> = {
  'page-not-found': {
    code: '404',
    icon: 'file',
    tone: 'navy',
    title: 'Page not found',
    message: 'This page does not exist, or the link is wrong. Check the address, or go back to where you were.',
    retry: false,
  },
  'data-not-found': {
    code: '404',
    icon: 'search',
    tone: 'info',
    title: '{subject} not found',
    message: 'It may have been removed, or the link is out of date. Check the number in the address and try again.',
    retry: false,
  },
  'access-restricted': {
    code: '403',
    icon: 'lock',
    tone: 'warning',
    title: 'Access restricted',
    message: 'Your role does not include this screen. If you need it, ask the IT admin to add the access to your role.',
    retry: false,
  },
  'application-access-restricted': {
    code: '403',
    icon: 'lock',
    tone: 'warning',
    title: 'Access restricted',
    message: 'You cannot open this application. Ask its PIC Marketing or an administrator for access.',
    retry: false,
  },
  'no-crm-role': {
    code: '403',
    icon: 'lock',
    tone: 'warning',
    title: 'No access to the CRM Dashboard',
    message: 'You are signed in, but your account has no role on the CRM Dashboard. Ask the IT admin to give you one.',
    retry: false,
  },
  'server-error': {
    code: '500',
    icon: 'alert',
    tone: 'danger',
    title: 'Something went wrong on our side',
    message: 'The server could not finish this request. Try again in a moment. If it keeps happening, tell the IT admin and give the reference below.',
    retry: true,
    showReference: true,
  },
  'cannot-connect': {
    code: 'off',
    icon: 'offline',
    tone: 'navy',
    title: 'Cannot reach the server',
    message: 'Check your network connection. The server may also be restarting. Try again in a moment.',
    retry: true,
  },
  'too-many-requests': {
    code: '429',
    icon: 'clock',
    tone: 'navy',
    title: 'Too many requests',
    message: 'You sent more requests than allowed in a short time. Wait a minute and try again.',
    retry: true,
  },
  'service-unavailable': {
    code: '503',
    icon: 'wrench',
    tone: 'info',
    title: 'Service unavailable',
    message: 'The server is not responding right now, so this page cannot be loaded. Wait a moment and try again. If it keeps happening, contact the IT admin.',
    retry: true,
    showReference: true,
  },
  'screen-crashed': {
    code: 'Error',
    icon: 'alert',
    tone: 'danger',
    title: 'This screen could not be displayed',
    message: 'An unexpected problem stopped this screen. Reload the page. If it happens again, tell the IT admin.',
    retry: true,
    showReference: true,
  },
};

/** What api() puts on the errors it throws. */
type ApiError = {status?: number; code?: string; message?: string; requestId?: string | null};

/** The error screen that fits a failed API call, or null when the failure is not a screen-level problem (a validation message, for example). */
export function errorKindOf(error: unknown): ErrorKind | null {
  const e = (error ?? {}) as ApiError;
  const status = Number(e.status) || 0;
  // an answer that did not come from our API (api.ts), whatever its status: the proxy answers 500, 502 or 504 while the backend is down or restarting
  if (status !== 429 && /server is temporarily unavailable/i.test(e.message ?? '')) return 'service-unavailable';
  if (status === 404) return 'data-not-found';
  if (status === 403) {
    if (e.code === 'NO_CRM_ROLE') return 'no-crm-role';
    if (e.code === 'APPLICATION_ACCESS_DENIED') return 'application-access-restricted';
    return 'access-restricted';
  }
  if (status === 429) return 'too-many-requests';
  if (status === 503) return 'service-unavailable';
  if (status >= 500) return 'server-error';
  if (!status && /^Cannot connect/i.test(e.message ?? '')) return 'cannot-connect';
  return null;
}

/** The support reference of a failed call (the request id the server logged), when there is one. */
export const errorReferenceOf = (error: unknown): string | undefined => ((error ?? {}) as ApiError).requestId || undefined;
