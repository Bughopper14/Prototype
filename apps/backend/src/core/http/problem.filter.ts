import {type ArgumentsHost, Catch, type ExceptionFilter, NotFoundException} from '@nestjs/common';
import type {Response} from 'express';
import {sessionCookie} from './session-port';
import {Problem} from '../domain';
import {toApiRequest, type HttpRequest} from './api-request';
import {SessionRequired, hiddenReason, sendError, sessionBody, toProblem} from './problem';

/** Every error becomes the one error body of the API (see errorBody in problem.ts), or the session-expired answer. */
@Catch()
export class ProblemFilter implements ExceptionFilter {
  catch(error: unknown, host: ArgumentsHost) {
    const req = host.switchToHttp().getRequest<HttpRequest>();
    const res = host.switchToHttp().getResponse<Response>();
    if (res.headersSent) {
      console.error('Error after the response was sent:', error);
      if (!res.writableEnded) res.end();
      return;
    }

    if (error instanceof SessionRequired) {
      res.locals.logMessage = error.reason;
      res.setHeader('Set-Cookie', sessionCookie(null, toApiRequest(req).headers)).setHeader('Cache-Control', 'no-store');
      sendError(res, 401, sessionBody(error.reason, error.reasonCode));
      return;
    }

    const cause = error instanceof NotFoundException ? new Problem(404, 'Endpoint not found') : error;
    const {status, body} = toProblem(cause);
    // the real error behind a generic answer (a 500 says only "unexpected error") goes to the log, not to the browser
    res.locals.logError = cause;
    // the request log line says why the request failed
    const fields = ((body.data as {errors?: {field?: string; detail?: string}[]} | undefined)?.errors ?? [])
      .map((e: {field?: string; detail?: string}) => (e.field ? `${e.field}: ${e.detail}` : String(e.detail ?? '')))
      .filter(text => text && !String(body.message ?? '').includes(text.replace(/^[^:]*: /, '')))
      .slice(0, 5);
    res.locals.logMessage = String(body.message ?? '') + (fields.length ? ` (${fields.join('; ')})` : '');
    // a 4xx made from a library or system error (MySQL names the refused column there) keeps that error as the REASON of the line; a 5xx gets its own
    if (status < 500) res.locals.logReason = hiddenReason(cause);
    sendError(res, status, body);
  }
}
