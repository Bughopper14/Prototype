/**
 * The error screens of the app: what each kind says and how it looks. Pure data (no React), so the text lives in one place.
 * `errorKindOf` turns a failed API call into one of these kinds (or null when the problem is only a message next to a form field).
 */
export type ErrorKind =
  | 'page-not-found'
  | 'data-not-found'
  | 'access-restricted'
  | 'no-crm-role'
  | 'server-error'
  | 'cannot-connect'
  | 'too-many-requests'
  | 'service-unavailable'
  | 'screen-crashed';

/** The icon: a cross for "not there", an exclamation for "something failed", a shield for "not allowed". */
export type ErrorIcon = 'cross' | 'alert' | 'shield';
/** The colour family: info (blue), warning (amber), danger (red). */
export type ErrorTone = 'info' | 'warning' | 'danger';

export type ErrorPageSpec = {
  code: string;
  icon: ErrorIcon;
  tone: ErrorTone;
  /** `{subject}` is replaced by the thing that was not found (Application, Customer, ...). */
  title: string;
  message: string;
  /** Whether a "Try again" button makes sense for this kind. */
  retry: boolean;
};

export const ERROR_PAGES: Record<ErrorKind, ErrorPageSpec> = {
  'page-not-found': {
    code: '404',
    icon: 'cross',
    tone: 'info',
    title: 'Page not found',
    message: 'This page does not exist, or the link is wrong. Check the address, or go back to where you were.',
    retry: false,
  },
  'data-not-found': {
    code: '404',
    icon: 'cross',
    tone: 'info',
    title: '{subject} not found',
    message: 'It may have been removed, or the link is out of date. Check the number in the address and try again.',
    retry: false,
  },
  'access-restricted': {
    code: '403',
    icon: 'shield',
    tone: 'warning',
    title: 'Access restricted',
    message: 'Your role does not include this screen. If you need it, ask the IT admin to add the access to your role.',
    retry: false,
  },
  'no-crm-role': {
    code: '403',
    icon: 'shield',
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
  },
  'cannot-connect': {
    code: 'Offline',
    icon: 'alert',
    tone: 'warning',
    title: 'Cannot reach the server',
    message: 'Check your network connection. The server may also be restarting. Try again in a moment.',
    retry: true,
  },
  'too-many-requests': {
    code: '429',
    icon: 'alert',
    tone: 'warning',
    title: 'Too many requests',
    message: 'You sent more requests than allowed in a short time. Wait a minute and try again.',
    retry: true,
  },
  'service-unavailable': {
    code: '503',
    icon: 'alert',
    tone: 'warning',
    title: 'The system is not ready',
    message: 'The system is starting up or too busy to take this request. Wait a moment and try again.',
    retry: true,
  },
  'screen-crashed': {
    code: 'Error',
    icon: 'alert',
    tone: 'danger',
    title: 'This screen could not be displayed',
    message: 'An unexpected problem stopped this screen. Reload the page. If it happens again, tell the IT admin.',
    retry: true,
  },
};

/** What api() puts on the errors it throws. */
type ApiError = {status?: number; message?: string; requestId?: string | null};

/** The error screen that fits a failed API call, or null when the failure is not a screen-level problem (a validation message, for example). */
export function errorKindOf(error: unknown): ErrorKind | null {
  const e = (error ?? {}) as ApiError;
  const status = Number(e.status) || 0;
  if (status === 404) return 'data-not-found';
  if (status === 403) return /no role on the CRM/i.test(e.message ?? '') ? 'no-crm-role' : 'access-restricted';
  if (status === 429) return 'too-many-requests';
  if (status === 503) return 'service-unavailable';
  if (status >= 500) return 'server-error';
  if (!status && /^Cannot connect/i.test(e.message ?? '')) return 'cannot-connect';
  if (!status && /server is temporarily unavailable/i.test(e.message ?? '')) return 'service-unavailable';
  return null;
}

/** The support reference of a failed call (the request id the server logged), when there is one. */
export const errorReferenceOf = (error: unknown): string | undefined => ((error ?? {}) as ApiError).requestId || undefined;
