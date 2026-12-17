/**
 * Every `code` an API error can carry, used by the backend (what it sends) and the frontend (what a screen acts on).
 * A screen decides on the code, never on the text of `message`. Without a specific code the answer carries the one of its HTTP
 * status (BAD_REQUEST, FORBIDDEN, NOT_FOUND, CONFLICT ... see ERROR_CODE_OF_STATUS).
 */
export const ERROR_CODES = {
  // by HTTP status
  BAD_REQUEST: 'BAD_REQUEST',
  UNAUTHORIZED: 'UNAUTHORIZED',
  FORBIDDEN: 'FORBIDDEN',
  NOT_FOUND: 'NOT_FOUND',
  CONFLICT: 'CONFLICT',
  PAYLOAD_TOO_LARGE: 'PAYLOAD_TOO_LARGE',
  VALIDATION_FAILED: 'VALIDATION_FAILED',
  RATE_LIMITED: 'RATE_LIMITED',
  SERVER_ERROR: 'SERVER_ERROR',
  SERVICE_UNAVAILABLE: 'SERVICE_UNAVAILABLE',
  TIMEOUT: 'TIMEOUT',
  // the session (401): the login page shows its own text for each
  NO_SESSION: 'NO_SESSION',
  SESSION_EXPIRED: 'SESSION_EXPIRED',
  SESSION_IDLE: 'SESSION_IDLE',
  ACCOUNT_INACTIVE: 'ACCOUNT_INACTIVE',
  ENDED_BY_ADMIN: 'ENDED_BY_ADMIN',
  SIGNED_OUT: 'SIGNED_OUT',
  // more specific than the status
  NO_CRM_ROLE: 'NO_CRM_ROLE', // 403: signed in, but the account has no role on the CRM Dashboard
  APPLICATION_ACCESS_DENIED: 'APPLICATION_ACCESS_DENIED', // 403: the role allows the screen, but this application is outside the user's visibility
  INCOMPLETE: 'INCOMPLETE', // 409/422: the action needs more first; `data.missing` lists what
  LOCKED: 'LOCKED', // 409: the record is submitted, in approval or approved, so it cannot be changed
  STALE_DATA: 'STALE_DATA', // 409: someone else changed it after it was opened; reload and try again
  DUPLICATE: 'DUPLICATE', // 409: it already exists
  WRONG_DOCUMENT_TYPE: 'WRONG_DOCUMENT_TYPE', // 422: the scan shows another kind of document than the one asked for
  OCR_BUSY: 'OCR_BUSY', // 503: the scanner is busy
  PDF_PASSWORD_REQUIRED: 'PDF_PASSWORD_REQUIRED', // 422: the PDF has a password; send it (pdfPassword) to open the file
  PDF_PASSWORD_WRONG: 'PDF_PASSWORD_WRONG', // 422: the password sent does not open the PDF
} as const;

export type ErrorCode = (typeof ERROR_CODES)[keyof typeof ERROR_CODES];

/** The code an error carries when the thrower gave none: it follows the HTTP status. */
export const ERROR_CODE_OF_STATUS: Record<number, ErrorCode> = {
  400: 'BAD_REQUEST',
  401: 'UNAUTHORIZED',
  403: 'FORBIDDEN',
  404: 'NOT_FOUND',
  409: 'CONFLICT',
  413: 'PAYLOAD_TOO_LARGE',
  422: 'VALIDATION_FAILED',
  429: 'RATE_LIMITED',
  503: 'SERVICE_UNAVAILABLE',
  504: 'TIMEOUT',
};

/** The login page's ?reason= for each session code (the page words each one itself). */
export const SESSION_REASON_OF_CODE: Partial<Record<ErrorCode, string>> = {
  NO_SESSION: 'no-session',
  SESSION_EXPIRED: 'expired',
  SESSION_IDLE: 'idle',
  ACCOUNT_INACTIVE: 'inactive',
  ENDED_BY_ADMIN: 'ended-by-admin',
  SIGNED_OUT: 'signed-out',
};
