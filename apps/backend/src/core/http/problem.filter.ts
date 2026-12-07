import {type ArgumentsHost, Catch, type ExceptionFilter, NotFoundException} from '@nestjs/common';
import type {Response} from 'express';
import {sessionCookie} from './session-port';
import {Problem} from '../domain';
import {toApiRequest, type HttpRequest} from './api-request';
import {SessionRequired, toProblem} from './problem';

/** Every error becomes an `application/problem+json` response (or the session-expired answer). */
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
      res
        .status(401)
        .setHeader('Set-Cookie', sessionCookie(null, toApiRequest(req).headers))
        .setHeader('Cache-Control', 'no-store')
        .json({error: error.reason, code: 'SESSION_TIMEOUT', reason: error.reasonCode});
      return;
    }

    const cause = error instanceof NotFoundException ? new Problem(404, 'Endpoint not found') : error;
    const {status, body} = toProblem(cause);
    // the real error behind a generic answer (a 500 says only "unexpected error") goes to the log, not to the browser
    res.locals.logError = cause;
    // the request log line says why the request failed
    const fields = (Array.isArray(body.errors) ? body.errors : [])
      .map((e: {field?: string; detail?: string}) => (e.field ? `${e.field}: ${e.detail}` : String(e.detail ?? '')))
      .filter(text => text && !String(body.message ?? '').includes(text.replace(/^[^:]*: /, '')))
      .slice(0, 5);
    res.locals.logMessage = String(body.message ?? body.title ?? '') + (fields.length ? ` (${fields.join('; ')})` : '');
    res.status(status).type('application/problem+json').send(JSON.stringify(body));
  }
}
