import {Injectable} from '@nestjs/common';
import type {Actor} from '../../users/auth/session';
import {recordPreAnalysisChanges} from './pre-analysis-activity';
import {PreAnalysisRepository} from './pre-analysis.repository';

/** Keeps the Pre-Analysis of an application in step with its FAP while both can still be changed (which fields and when: store/follow-fap.ts). */
@Injectable()
export class PreAnalysisFapSync {
  constructor(private readonly repo: PreAnalysisRepository) {}

  /** `before` and `after` are the application detail around a save of the FAP. The save is committed already: a failure here is only logged. */
  async run(id: string, before: any, after: any, actor: Actor): Promise<void> {
    try {
      if (after.fapFormLocked) return;
      const form = await this.repo.load(id);
      // a form that was never opened is made from the FAP the first time it is
      if (!form || form.locked || !(await this.repo.followFap(id, before, after))) return;
      await recordPreAnalysisChanges(id, after, form.data, (await this.repo.load(id))!.data, actor, 'updated from the FAP');
    } catch (e) {
      console.error(`The Pre-Analysis of ${id} could not follow the FAP:`, e instanceof Error ? e.message : e);
    }
  }
}
