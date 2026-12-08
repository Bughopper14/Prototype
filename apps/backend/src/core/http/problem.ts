import {HttpException} from '@nestjs/common';
import {z} from 'zod';
import {Problem} from '../domain';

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

/** Maps any thrown error to the RFC 7807 problem payload the frontend expects. Server errors never expose details. */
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
  return {
    status,
    body: {
      type: 'about:blank',
      title: message,
      status,
      statusCode: status,
      error: status === 422 ? 'Unprocessable Entity' : message,
      message,
      errors,
      ...(missing ? {missing} : {}),
      ...(code ? {code} : {}),
      timestamp: new Date().toISOString(),
    },
  };
}
