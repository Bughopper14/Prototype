import {HttpException} from '@nestjs/common';
import type {Response} from 'express';
import {ERROR_CODE_OF_STATUS, type ErrorCode} from '@liugong/shared';
import {z} from 'zod';
import {Problem} from '../domain';
import {whereThrown} from '../logging/app-logger';

/** Thrown by SessionGuard; answered with 401 + a cleared session cookie (see ProblemFilter). */
export class SessionRequired extends Error {
  constructor(public reason: string, public reasonCode?: string) {
    super(reason);
  }
}

const UNPROCESSABLE_MYSQL = new Set([
  'ER_BAD_NULL_ERROR',
  'ER_DATA_TOO_LONG',
  'WARN_DATA_TRUNCATED',
  'ER_TRUNCATED_WRONG_VALUE',
  'ER_TRUNCATED_WRONG_VALUE_FOR_FIELD',
  'ER_WARN_DATA_OUT_OF_RANGE',
  'ER_DATA_OUT_OF_RANGE',
]);

/** Maps any thrown error to the status and error body the frontend expects. Server errors never expose details. */
export function toProblem(error: any): {status: number; body: Record<string, unknown>} {
  let status: number = error instanceof HttpException ? error.getStatus() : error?.status || 500;
  let message: string = error?.message || 'Request failed';
  let errors = error?.errors || [];
  const missing = error?.missing;
  // only a Problem's own code: error.code of a MySQL or file error is not meant for the screen
  const code = error instanceof Problem && error.code ? error.code : undefined;
  if (error instanceof z.ZodError) {
    status = 422;
    message = 'Validation failed';
    errors = error.issues.map(x => ({field: x.path.join('.'), detail: x.message}));
  } else if (error?.code === 'ER_DUP_ENTRY') {
    status = 409;
    const key = String(error?.sqlMessage || error?.message || '');
    // an approval round that is already there (a double click) reads differently from a duplicate value
    message = /uk_app_apstep_round/.test(key)
      ? 'This approval has already been started. Reload the page to see its current state.'
      : 'This record already exists, or another request is saving it right now. Reload the page and try again.';
  } else if (UNPROCESSABLE_MYSQL.has(error?.code)) {
    status = 422;
    message = 'One or more fields contain an invalid value';
  } else if (error?.code === 'ER_NO_REFERENCED_ROW_2') {
    status = 422;
    message = 'Referenced record was not found';
  } else if (error?.code === 'EBUSY') {
    // Windows: a file the OCR reader holds open cannot be moved or deleted until the read ends
    status = 409;
    message = 'The file is being read right now, so it cannot be changed yet. Try again in a moment.';
  } else if (error?.code === 'ER_LOCK_WAIT_TIMEOUT' || error?.code === 'ER_LOCK_DEADLOCK') {
    status = 409;
    message = 'Another change to this record is still running. Try again in a moment.';
  } else if (error?.code === 'ER_ROW_IS_REFERENCED_2') {
    status = 409;
    message = 'This record is used by other data, so it cannot be deleted.';
  }
  // 503 (the scanner is busy) and 504 (a read took too long) are answers the user can act on: their own text stays; any other 5xx says nothing about the cause
  const speaks = error instanceof Problem && (status === 503 || status === 504);
  if (status >= 500 && !speaks) {
    console.error('API error:', error);
    message = 'An unexpected server error occurred';
  }
  return {status, body: errorBody({statusCode: status, message, code: code ?? (missing ? 'INCOMPLETE' : undefined), errors, missing})};
}

/**
 * For the request log line of a 4xx answer: the real error behind it when the answer text is not that error's own message
 * (a MySQL refusal, a file system error, a body the parser could not read), as "[cause: Error (ER_DUP_ENTRY): Duplicate
 * entry ... at LegalRepository.save legal.repository.ts:412]". A Problem, an HttpException and a validation failure already
 * say their reason in the answer: nothing is added. A 5xx is written with its full stack by the request logger.
 */
export function hiddenCause(error: unknown): string {
  if (!(error instanceof Error) || error instanceof Problem || error instanceof HttpException || error instanceof z.ZodError) return '';
  const e = error as Error & {code?: unknown; sqlMessage?: unknown};
  const code = e.code ? ` (${String(e.code)})` : '';
  const text = String(e.sqlMessage || e.message || '').replace(/\s+/g, ' ').slice(0, 500);
  const where = whereThrown(e);
  return ` [cause: ${e.name}${code}: ${text}${where === 'unknown place' ? '' : ` at ${where}`}]`;
}

/**
 * The one shape of every JSON answer of the API (the HTTP status code stays the real status):
 *   success  {status: 'success', statusCode, data, timestamp}
 *   error    {status: 'error', statusCode, code, message, data?, timestamp}
 * `code` is on every error (the screen acts on it, never on the text of `message`); `data` only when there is something to show:
 * {errors: [{field, detail}]} for a validation failure, {missing: [{target, label, detail}]} for an action that is not complete yet.
 * `statusCode` is the HTTP status (200, 201, 404 ...), repeated in the body so a log or a copied answer still says it.
 * Nothing else builds these bodies: handlers return data, the interceptor wraps it, the filters call errorBody.
 */
export const successBody = (data: unknown, statusCode = 200) => ({status: 'success' as const, statusCode, data: data ?? null, timestamp: new Date().toISOString()});

export const codeForStatus = (status: number): ErrorCode => ERROR_CODE_OF_STATUS[status] ?? (status >= 500 ? 'SERVER_ERROR' : 'BAD_REQUEST');

export function errorBody({statusCode, message, code, errors, missing}: {statusCode: number; message: string; code?: string; errors?: unknown[]; missing?: unknown}): Record<string, unknown> {
  const data = {...(errors?.length ? {errors} : {}), ...(missing ? {missing} : {})};
  return {
    status: 'error',
    statusCode,
    code: code ?? codeForStatus(statusCode),
    message,
    ...(Object.keys(data).length ? {data} : {}),
    timestamp: new Date().toISOString(),
  };
}

/** The session reason of SessionRequired (session.ts) as its error code; the login page maps the code back to its ?reason=. */
const CODE_OF_REASON: Record<string, ErrorCode> = {
  'no-session': 'NO_SESSION',
  expired: 'SESSION_EXPIRED',
  inactive: 'ACCOUNT_INACTIVE',
  'ended-by-admin': 'ENDED_BY_ADMIN',
  'signed-out': 'SIGNED_OUT',
  idle: 'SESSION_IDLE',
};
export const sessionCode = (reasonCode?: string): ErrorCode => CODE_OF_REASON[reasonCode ?? ''] ?? 'SESSION_EXPIRED';

/** The answer for a request without a valid session (the cookie is cleared by the caller). */
export const sessionBody = (message: string, reasonCode?: string) => errorBody({statusCode: 401, message, code: sessionCode(reasonCode)});

/** Sends an error body as the answer (one place for the content type). */
export const sendError = (res: Response, status: number, body: Record<string, unknown>) => res.status(status).json(body);
