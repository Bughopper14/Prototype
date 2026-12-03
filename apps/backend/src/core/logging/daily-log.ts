import {createWriteStream, existsSync, mkdirSync, statSync, type WriteStream} from 'node:fs';
import path from 'node:path';
import {formatDay, logHeader} from './log-format';

/**
 * Appends lines to one file per day (`<prefix>-YYYY-MM-DD.log`) in a folder that is created when needed. Old files are
 * never deleted: housekeeping is done by hand. Writing is asynchronous, so logging never slows a request down, and a
 * failure to write is reported once on the console instead of breaking the request.
 */
export class DailyLog {
  private stream: WriteStream | null = null;
  private day = '';
  private failed = false;
  private file = '';
  private checkedAt = 0;

  constructor(
    private readonly dir: string,
    private readonly prefix: string,
  ) {}

  /** The file today's lines go to. */
  fileFor(time: number) {
    return path.join(this.dir, `${this.prefix}-${formatDay(time)}.log`);
  }

  write(text: string, time = Date.now()) {
    try {
      const day = formatDay(time);
      // A file deleted by hand (housekeeping) while the backend runs would keep receiving lines nobody can read:
      // once a second it is checked, and a missing file is started again (with its header).
      const now = Date.now();
      if (this.stream && now - this.checkedAt > 1000) {
        this.checkedAt = now;
        if (!existsSync(this.file)) {
          this.stream.end();
          this.stream = null;
        }
      }
      if (!this.stream || day !== this.day) {
        this.stream?.end();
        mkdirSync(this.dir, {recursive: true});
        const file = this.fileFor(time);
        this.file = file;
        this.checkedAt = Date.now(); // the file appears when the stream has opened it: the first look for it comes later
        // a new file starts with the column names (an existing one already has them)
        const isNew = !existsSync(file) || statSync(file).size === 0;
        const stream = createWriteStream(file, {flags: 'a', encoding: 'utf8'});
        stream.on('error', error => this.report(error));
        if (isNew) stream.write(`${logHeader()}\n`);
        this.stream = stream;
        this.day = day;
      }
      this.stream.write(text);
    } catch (error) {
      this.report(error);
    }
  }

  private report(error: unknown) {
    if (this.failed) return;
    this.failed = true;
    process.stderr.write(`[log] cannot write to ${this.dir}: ${(error as Error)?.message ?? error}\n`);
  }
}
