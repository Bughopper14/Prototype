import {type CallHandler, type ExecutionContext, Injectable, type NestInterceptor} from '@nestjs/common';
import {mergeMap} from 'rxjs';
import {ApplicationsService} from './applications.service';

/** After anything that changes an application (upload, submit, decision, deed ...), the stored status of its checklist rows is brought up to date. */
@Injectable()
export class ChecklistStatusInterceptor implements NestInterceptor {
  constructor(private readonly applications: ApplicationsService) {}

  intercept(context: ExecutionContext, next: CallHandler) {
    const req = context.switchToHttp().getRequest();
    const id = String(req.params?.id || '');
    const path = String(req.path || req.url);
    // notes change no document and no approval
    if (req.method === 'GET' || !id || !/\/applications\/[^/]+\//.test(path) || /\/(activity|fap-comparison\/remarks|pre-analysis-comparison\/remarks)\/?$/.test(path.split('?')[0])) return next.handle();
    return next.handle().pipe(
      mergeMap(async result => {
        await this.applications.syncChecklistStatus(id, result && typeof result === 'object' && (result as any).id === id ? (result as any) : undefined);
        return result;
      }),
    );
  }
}
