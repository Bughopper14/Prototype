import {spawn, type ChildProcessWithoutNullStreams} from 'node:child_process';
import {existsSync} from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {Injectable, type OnModuleDestroy} from '@nestjs/common';
import {MAX_UPLOAD_BYTES} from '../../../core/upload-limit';
import {CRM_PREFIX} from '../../../core/db/crm-tables';
import {Problem} from '../../../core/domain';
import {appLog, describeOcrTiming, logOcrWorkerLine, OCR_SLOW_MS, parseOcrTiming, type OcrTiming} from '../../../core/logging/app-logger';

/**
 * Client for the Python OCR workers (apps/backend/src/modules/crm/ocr/python/ocr_worker.py).
 *
 * Loading the OCR models takes a long time, so the worker processes are started once (warmUp, or the first use) and then reused. A worker
 * handles one document at a time, so several processes run side by side (a pool of OCR_WORKERS, default 2) and every request goes to the least
 * busy one. When more than OCR_MAX_QUEUE requests are already waiting, a new one is refused with OcrBusyError (503) instead of waiting for minutes.
 * A request that exceeds its timeout kills its worker only; it is started again on the next call.
 */

let ocrDirWarned = false;

function resolveOcrDir(): string {
  if (process.env.OCR_DIR) {
    const custom = path.resolve(process.env.OCR_DIR);
    if (existsSync(path.join(custom, 'ocr_worker.py'))) return custom;
  }
  const candidates = [
    path.resolve(__dirname, 'python'),
    path.resolve(process.cwd(), 'src/modules/crm/ocr/python'),
    path.resolve(__dirname, '../../../../../src/modules/crm/ocr/python'),
    path.resolve(__dirname, '../../../../src/modules/crm/ocr/python'),
    path.resolve(__dirname, '../../../../../../../apps/backend/src/modules/crm/ocr/python'),
  ];
  for (const dir of candidates) {
    if (existsSync(path.join(dir, 'ocr_worker.py'))) return dir;
  }
  const fallback = path.resolve(process.env.OCR_DIR || 'src/modules/crm/ocr/python');
  if (!ocrDirWarned) {
    ocrDirWarned = true;
    console.warn(
      `OCR folder not found: ocr_worker.py was not in OCR_DIR, the working folder or the usual places. Falling back to ${fallback}; OCR will fail until OCR_DIR points to the folder that holds ocr_worker.py.`,
    );
  }
  return fallback;
}

/**
 * The environment the Python worker gets: only what it needs (the system variables Windows and Python rely on, OCR_*, the database login for the
 * address lookup, the table prefix). Secrets of the API that the worker never reads (session keys, mail, Lark and so on) stay out.
 */
const WORKER_ENV_ALLOWED =
  /^(PATH|PATHEXT|SYSTEMROOT|SYSTEMDRIVE|WINDIR|COMSPEC|TEMP|TMP|TMPDIR|HOME|USERPROFILE|APPDATA|LOCALAPPDATA|PROGRAMDATA|PROGRAMFILES(\(X86\))?|PROGRAMW6432|COMMONPROGRAMFILES(\(X86\))?|NUMBER_OF_PROCESSORS|PROCESSOR_\w+|OS|LANG|LANGUAGE|LC_\w+|TZ|VIRTUAL_ENV|DB_(HOST|PORT|USER|PASSWORD|NAME)|OCR_\w+|TESSERACT_CMD|TESSDATA_PREFIX|OMP_\w+)$/i;

function workerEnv(): NodeJS.ProcessEnv {
  const env: NodeJS.ProcessEnv = {};
  for (const [key, value] of Object.entries(process.env)) if (value !== undefined && WORKER_ENV_ALLOWED.test(key)) env[key] = value;
  return env;
}

/** Replaces absolute file paths in a message with the bare file name, so no folder of the server reaches a client. */
export function scrubFilePaths(message: unknown): string {
  const base = (match: string) => match.replace(/\\/g, '/').replace(/\/+$/, '').split('/').pop() || 'file';
  return String(message ?? '')
    .replace(/[A-Za-z]:[\\/][^\s'"<>|:*?]*/g, base)
    .replace(/(?<![\w:./])\/(?:[^\s/'"<>|]+\/)+[^\s/'"<>|]*/g, base);
}

const POOL_SIZE = Math.max(1, Math.floor(Number(process.env.OCR_WORKERS) || 2));
const MAX_QUEUE = Math.max(0, Math.floor(Number(process.env.OCR_MAX_QUEUE) || 20));
/** Threads per worker: the cores are shared by the pool (logical cores count half, they are hyper-threads), at least 1. */
const OCR_THREADS = Math.max(1, Math.floor(Number(process.env.OCR_THREADS) || os.cpus().length / 2 / POOL_SIZE));
const OCR_DIR = resolveOcrDir();
const STARTUP_TIMEOUT_MS = 120_000;
const DEFAULT_REQUEST_TIMEOUT_MS = 60_000;

type Pending = {resolve: (value: any) => void; reject: (error: Error) => void};

function pythonExecutable() {
  if (process.env.PYTHON_PATH?.trim()) return process.env.PYTHON_PATH.trim();
  const venv =
    process.platform === 'win32'
      ? path.join(OCR_DIR, '.venv', 'Scripts', 'python.exe')
      : path.join(OCR_DIR, '.venv', 'bin', 'python');
  if (existsSync(venv)) return venv;
  if (process.platform === 'win32') {
    const localPython = path.join(process.env.LOCALAPPDATA || '', 'Python', 'bin', 'python.exe');
    if (existsSync(localPython)) return localPython;
  }
  return 'python';
}

type Source = {file: string} | {name: string; data: string};

/** The pool is full: more requests wait than OCR_MAX_QUEUE. */
export class OcrBusyError extends Error {
  constructor() {
    super('OCR is busy right now. Try again in a moment.');
  }
}

/**
 * Maps what the OCR client throws to a Problem for the API: a full pool is 503, a document over the limits of the reader (pages, size, pixels: the messages of
 * ocr/limits.py) is 422 with that message, a timeout is 504, a Problem passes through, anything else is returned as it is.
 */
export function toOcrProblem<E>(err: E): E | Problem {
  if (err instanceof OcrBusyError) return new Problem(503, 'The scanner is busy. Try again in a moment.');
  if (err instanceof Error && !(err instanceof Problem)) {
    if (/most allowed is|too large to read/i.test(err.message)) return new Problem(422, scrubFilePaths(err.message));
    // a password-protected PDF (PyMuPDF: "document closed or encrypted"); the signed FAP and Pre-analysis ask for the password on this code
    if (/closed or encrypted|password/i.test(err.message))
      return new Problem(422, 'The PDF is password-protected. Upload a copy without a password.', [], undefined, 'PDF_PASSWORD_REQUIRED');
    // a file that claims to be a PDF or an image but cannot be opened (a header with something else behind it, a cut-off file);
    // a PDF whose pages cannot be found (PyMuPDF: "page 0 not in document")
    if (/failed to open|cannot open broken|broken document|no objects found|filedataerror|cannot identify image|must be a PDF or an image|contains no pages|not in document/i.test(err.message))
      return new Problem(422, 'The file could not be read. Upload a valid PDF or image.');
    if (/^OCR (request )?timed out/i.test(err.message)) return new Problem(504, 'The document took too long to read. Try a smaller or clearer file.');
  }
  return err;
}

/** Stops a worker and the programs it started (tesseract.exe): on Windows kill() only ends the python.exe itself. */
function killTree(child: ChildProcessWithoutNullStreams) {
  if (process.platform === 'win32' && child.pid) {
    const killer = spawn('taskkill', ['/pid', String(child.pid), '/T', '/F'], {windowsHide: true, stdio: 'ignore'});
    killer.on('error', () => child.kill());
    return;
  }
  child.kill('SIGKILL');
}

/** One Python worker process with its own queue (it reads one document at a time). */
class OcrWorker {
  /** Requests queued or running on this worker. */
  load = 0;
  /** Threads the Python process says it was given (OCR_THREADS), known once it is ready. */
  threads: number | null = null;
  private process: ChildProcessWithoutNullStreams | null = null;
  private starting: Promise<void> | null = null;
  private pending = new Map<number, Pending>();
  private queue: Promise<unknown> = Promise.resolve();
  private nextId = 1;
  private buffer = '';
  private stderrTail = '';

  get pid() {
    return this.process?.pid ?? null;
  }

  get ready() {
    return !!this.process && !this.starting;
  }

  /** Starts the worker if it is not running and resolves once the models are loaded. */
  start(): Promise<void> {
    if (this.process && !this.starting) return Promise.resolve();
    if (this.starting) return this.starting;

    this.starting = new Promise<void>((resolve, reject) => {
      const child = spawn(pythonExecutable(), [path.join(OCR_DIR, 'ocr_worker.py')], {
        cwd: OCR_DIR,
        env: {
          ...workerEnv(),
          CRM_TABLE_PREFIX: CRM_PREFIX,
          // the same upload size limit as the server (MAX_UPLOAD_FILE_MB of .env)
          MAX_UPLOAD_BYTES: String(MAX_UPLOAD_BYTES),
          OCR_THREADS: String(OCR_THREADS),
          OMP_THREAD_LIMIT: String(OCR_THREADS),
          PYTHONIOENCODING: 'utf-8',
          PYTHONUTF8: '1',
          TESSDATA_PREFIX: process.env.TESSDATA_PREFIX || path.join(OCR_DIR, 'tessdata'),
        },
      });
      this.process = child;
      this.buffer = '';
      this.stderrTail = '';

      const startupTimer = setTimeout(() => {
        this.stop(new Error('OCR worker did not become ready in time'));
      }, STARTUP_TIMEOUT_MS);

      child.stdout.setEncoding('utf8');
      child.stdout.on('data', chunk => this.onData(String(chunk), resolve, startupTimer));
      child.stderr.setEncoding('utf8');
      child.stderr.on('data', chunk => {
        this.stderrTail = (this.stderrTail + chunk).slice(-2000);
        this.forwardStderr(String(chunk), child.pid);
      });
      // a worker that died while a request was written to it: the pipe fails (EPIPE), the request must not wait for its timeout
      child.stdin.on('error', error => {
        if (this.process === child) this.stop(new Error(`OCR worker is not reachable: ${scrubFilePaths(error.message)}`));
      });
      child.on('error', error => {
        clearTimeout(startupTimer);
        reject(new Error(`OCR service could not be started: ${scrubFilePaths(error.message)}`));
        if (this.process === child) this.reset(error);
      });
      child.on('exit', code => {
        clearTimeout(startupTimer);
        const detail = this.stderrTail.trim().split('\n').slice(-3).join(' | ');
        const error = new Error(`OCR worker stopped (exit ${code})${detail ? `: ${scrubFilePaths(detail)}` : ''}`);
        reject(error);
        if (this.process === child) this.reset(error); // a worker stopped on purpose was already replaced: its exit must not reset the new one
      });
    });
    this.starting.catch(() => undefined);
    return this.starting;
  }

  private stderrBuffer = '';
  /** What the worker said about the document it just finished (how the time went); taken by the request that waited for it. */
  private lastTiming: OcrTiming | null = null;

  takeTiming() {
    const timing = this.lastTiming;
    this.lastTiming = null;
    return timing;
  }

  /** What the Python worker writes to stderr (timing per document, warnings, errors) goes to the log, line by line. */
  private forwardStderr(chunk: string, pid?: number) {
    this.stderrBuffer += chunk;
    let newline: number;
    while ((newline = this.stderrBuffer.indexOf('\n')) !== -1) {
      const line = this.stderrBuffer.slice(0, newline).trim();
      this.stderrBuffer = this.stderrBuffer.slice(newline + 1);
      if (!line) continue;
      const timing = parseOcrTiming(line);
      if (timing) this.lastTiming = timing;
      else logOcrWorkerLine(line, pid);
    }
    if (this.stderrBuffer.length > 8000) this.stderrBuffer = '';
  }

  /** Queues one request on this worker. */
  enqueue(source: Source, type: string, timeoutMs: number, options?: Record<string, any>): Promise<any> {
    this.load++;
    const job = this.queue.then(async () => {
      await this.start();
      return this.send(source, type, timeoutMs, options);
    });
    this.queue = job.catch(() => undefined);
    return job.finally(() => {
      this.load--;
    });
  }

  private send(source: Source, type: string, timeoutMs: number, options?: Record<string, any>): Promise<any> {
    return new Promise((resolve, reject) => {
      const child = this.process;
      if (!child) return reject(new Error('OCR worker is not running'));
      const id = this.nextId++;
      const timer = setTimeout(() => {
        this.pending.delete(id);
        reject(new Error(`OCR timed out after ${Math.round(timeoutMs / 1000)}s`));
        this.stop(new Error('OCR request timed out'));
      }, timeoutMs);
      this.pending.set(id, {
        resolve: value => {
          clearTimeout(timer);
          resolve(value);
        },
        reject: error => {
          clearTimeout(timer);
          reject(error);
        },
      });
      child.stdin.write(JSON.stringify({id, ...source, type, ...(options ? {options} : {})}) + '\n', error => {
        if (!error) return;
        const waiting = this.pending.get(id);
        this.pending.delete(id);
        waiting?.reject(new Error(`OCR worker did not take the request: ${scrubFilePaths(error.message)}`));
        if (this.process === child) this.stop(new Error('OCR worker is not reachable'));
      });
    });
  }

  private onData(chunk: string, onReady: () => void, startupTimer: NodeJS.Timeout) {
    this.buffer += chunk;
    let newline: number;
    while ((newline = this.buffer.indexOf('\n')) !== -1) {
      const line = this.buffer.slice(0, newline).trim();
      this.buffer = this.buffer.slice(newline + 1);
      if (!line) continue;
      let message: any;
      try {
        message = JSON.parse(line);
      } catch {
        continue;
      }
      if (message.ready) {
        this.threads = Number.isFinite(message.threads) ? Number(message.threads) : null;
        clearTimeout(startupTimer);
        this.starting = null;
        onReady();
      } else if (message.id !== undefined) {
        const waiting = this.pending.get(message.id);
        this.pending.delete(message.id);
        if (message.error) waiting?.reject(new Error(scrubFilePaths(message.error)));
        else waiting?.resolve(message.result);
      }
    }
  }

  stop(reason: Error) {
    const child = this.process;
    this.reset(reason);
    if (child) killTree(child);
  }

  private reset(reason: Error) {
    this.process = null;
    this.starting = null;
    for (const waiting of this.pending.values()) waiting.reject(reason);
    this.pending.clear();
  }
}

@Injectable()
export class OcrWorkerService implements OnModuleDestroy {
  private readonly workers = Array.from({length: POOL_SIZE}, () => new OcrWorker());

  /** Loads the OCR models of every worker in the background so the first real scans are fast. Never throws. */
  warmUp() {
    for (const worker of this.workers) worker.start().catch(error => console.warn('OCR warm-up failed:', error.message));
  }

  onModuleDestroy() {
    for (const worker of this.workers) worker.stop(new Error('Server is shutting down'));
  }

  /** The pool as it runs: the settings that came from the environment and what each worker reports. */
  status() {
    return {
      workers: POOL_SIZE,
      threadsPerWorker: OCR_THREADS,
      maxQueue: MAX_QUEUE,
      pool: this.workers.map((w, index) => ({index, ready: w.ready, pid: w.pid, threads: w.threads, load: w.load})),
    };
  }

  /** Runs one stored document (a path) through a worker. */
  run(file: string, type: string, timeoutMs = DEFAULT_REQUEST_TIMEOUT_MS, options?: Record<string, any>): Promise<any> {
    return this.dispatch({file}, type, timeoutMs, options);
  }

  /** Runs a document that is only in memory (an upload being scanned): nothing is written to disk. */
  runBuffer(name: string, body: Buffer, type: string, timeoutMs = DEFAULT_REQUEST_TIMEOUT_MS, options?: Record<string, any>): Promise<any> {
    return this.dispatch({name, data: body.toString('base64')}, type, timeoutMs, options);
  }

  /** Whether an uploaded PDF has a password, and whether `password` opens it (nothing is read but the file itself). */
  pdfPassword(body: Buffer, password?: string): Promise<{protected: boolean; opens: boolean}> {
    return this.dispatch({name: 'upload.pdf', data: body.toString('base64')}, 'pdf_password', 30_000, password ? {password} : undefined).then(r => ({
      protected: !!r?.protected,
      opens: !!r?.opens,
    }));
  }

  private dispatch(source: Source, type: string, timeoutMs: number, options?: Record<string, any>): Promise<any> {
    const waiting = this.workers.reduce((n, w) => n + Math.max(0, w.load - 1), 0);
    if (waiting >= MAX_QUEUE) return Promise.reject(new OcrBusyError());
    const worker = this.workers.reduce((best, w) => (w.load < best.load ? w : best));
    // every OCR job is written to the log with how long it took (waiting for a free worker included)
    const started = Date.now();
    const what = `${type} ${'file' in source ? path.basename(String(source.file)) : String(source.name)}`;
    return worker.enqueue(source, type, timeoutMs, options).then(
      result => {
        // one line per scan: who asked (the request), how long it took with the waiting, and where the time of the document went
        const took = Date.now() - started;
        const timing = worker.takeTiming();
        appLog.ocr(took > OCR_SLOW_MS ? 'WARN' : 'INFO', took, `scanned ${what}${timing ? `, ${describeOcrTiming(timing)}` : ''}`);
        return result;
      },
      error => {
        worker.takeTiming();
        appLog.ocr('ERROR', Date.now() - started, `failed ${what}: ${error?.message ?? error}`);
        throw error;
      },
    );
  }
}
