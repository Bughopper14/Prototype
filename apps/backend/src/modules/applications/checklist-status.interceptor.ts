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
    if (req.method === 'GET' || !id || !/\/applications\/[^/]+\//.test(String(req.path || req.url))) return next.handle();
    return next.handle().pipe(
      mergeMap(async result => {
        await this.applications.syncChecklistStatus(id);
        return result;
      }),
    );
  }
}
