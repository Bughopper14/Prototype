import {type CallHandler, type ExecutionContext, Injectable, type NestInterceptor} from '@nestjs/common';
import type {Response} from 'express';
import {map} from 'rxjs';
import {successBody} from './problem';

/**
 * Sends every handler's return value wrapped in the one success body (successBody) unless the handler already answered.
 *
 * Handlers take `@Res()`, so Nest never writes the response itself: a status a handler set (201, 304, 400 …) is kept,
 * and API responses default to `Cache-Control: no-store` unless the handler chose another policy.
 */
@Injectable()
export class ApiResultInterceptor implements NestInterceptor {
  intercept(ctx: ExecutionContext, next: CallHandler) {
    const res = ctx.switchToHttp().getResponse<Response>();
    // Nest pre-sets 201 for POST; the API answers 200 unless the handler chooses another status (e.g. 201 on create).
    res.status(200).setHeader('Cache-Control', 'no-store');
    // the request log says which controller method answered
    res.locals.handler = `${ctx.getClass().name}.${ctx.getHandler().name}`;

    return next.handle().pipe(
      map(result => {
        if (res.headersSent || res.writableEnded) return;
        res.json(successBody(result, res.statusCode));
      }),
    );
  }
}
