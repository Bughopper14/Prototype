import {Injectable} from '@nestjs/common';

/** One scan of a signed Pre-analysis: 60 seconds and 30 seconds per page (a stretched document has many pages; an image is one page). */
export const paScanTimeout = (fileName: string) => 60_000 + 30_000 * (/\.pdf$/i.test(fileName) ? 8 : 1);

/**
 * The scans (freeze plus comparison) of signed Pre-analysis files that are running in this process. The stage submit asks it before it locks the
 * stage, so a scan that is still running cannot write its result into a stage that was submitted meanwhile.
 */
@Injectable()
export class PaScanTracker {
  private readonly byApplication = new Map<string, Set<Promise<unknown>>>();

  /** Registers a running scan of an application; it leaves the list when it ends, whatever the outcome. */
  track<T>(applicationId: string, task: Promise<T>): Promise<T> {
    const set = this.byApplication.get(applicationId) ?? new Set<Promise<unknown>>();
    this.byApplication.set(applicationId, set);
    const done = task.then(
      () => undefined,
      () => undefined,
    );
    set.add(done);
    void done.then(() => {
      set.delete(done);
      if (!set.size && this.byApplication.get(applicationId) === set) this.byApplication.delete(applicationId);
    });
    return task;
  }

  isBusy(applicationId: string) {
    return !!this.byApplication.get(applicationId)?.size;
  }

  /** Waits until no scan of the application runs; false when one still runs after `ms`. */
  async settle(applicationId: string, ms: number): Promise<boolean> {
    const until = Date.now() + ms;
    while (this.isBusy(applicationId)) {
      const left = until - Date.now();
      if (left <= 0) return false;
      let timer: NodeJS.Timeout | undefined;
      await Promise.race([Promise.all([...(this.byApplication.get(applicationId) ?? [])]), new Promise(resolve => (timer = setTimeout(resolve, left)))]);
      if (timer) clearTimeout(timer);
    }
    return true;
  }
}
