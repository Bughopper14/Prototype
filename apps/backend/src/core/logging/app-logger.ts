import {AsyncLocalStorage} from 'node:async_hooks';
import {randomBytes} from 'node:crypto';
import path from 'node:path';
import {format} from 'node:util';
import type {NextFunction, Request, Response} from 'express';
import {DailyLog} from './daily-log';
import {formatLogLine, type LogEvent, type LogLevel} from './log-format';

/**
 * Logging for the whole backend. Two daily files, one line format (see log-format.ts):
 *   apps/backend/logs/backend-YYYY-MM-DD.log   every request to the API, the OCR engine, console output, crashes
 *   apps/frontend/logs/frontend-YYYY-MM-DD.log what the browser reports (requests it made, errors, page changes)
 * Folders: LOG_DIR and FRONTEND_LOG_DIR in .env (relative to apps/backend). Files are never deleted by the app.
 */

const backendLog = new DailyLog(path.resolve(process.env.LOG_DIR?.trim() || './logs'), 'backend');
const frontendLog = new DailyLog(path.resolve(process.env.FRONTEND_LOG_DIR?.trim() || '../frontend/logs'), 'frontend');

/** A request slower than this is logged as WARN. */
const SLOW_MS = Number(process.env.LOG_SLOW_MS) || 2000;
/** Polled by the screens every few seconds: only logged when they fail or are slow. LOG_QUIET_PATHS (comma separated) replaces the list. */
const QUIET_PATHS = new Set(
  (process.env.LOG_QUIET_PATHS ?? '/health,/mysql/health,/notifications,/inbox')
    .split(',')
    .map(p => p.trim())
    .filter(Boolean),
);
/** Request and response sizes are written from this size up. */
const SIZE_NOTED_BYTES = 100 * 1024;
const formatBytes = (n: number) => (n >= 1048576 ? `${(n / 1048576).toFixed(1)} MB` : `${Math.round(n / 1024)} KB`);

/** What a log line written while a request runs is tied to. */
type RequestContext = {reqId: string; req: Request};
const requestContext = new AsyncLocalStorage<RequestContext>();

const userOf = (req?: Request) => {
  const actor = (req as any)?.actor;
  // the id does not change when a username does; the username is what a person recognises: "5:angel"
  return actor ? `${actor.id ?? '?'}:${actor.username ?? '?'}` : undefined;
};

/** Writes one event to the backend file. Inside a request it gets that request's id and user. */
export function logBackend(event: LogEvent) {
  const ctx = requestContext.getStore();
  const full: LogEvent = {reqId: ctx?.reqId, user: userOf(ctx?.req), handler: (ctx?.req as any)?.res?.locals?.handler, ...event};
  backendLog.write(formatLogLine(full), full.time);
}

/** Writes one event the browser reported to the frontend file. */
export function logFrontend(event: LogEvent) {
  frontendLog.write(formatLogLine(event), event.time);
}

/** Convenience for backend code: `appLog.warn('...')`, `appLog.error('...', error)`, `appLog.ocr(ms, '...')`. */
export const appLog = {
  info: (message: string) => logBackend({level: 'INFO', service: 'APP', message}),
  warn: (message: string) => logBackend({level: 'WARN', service: 'APP', message}),
  error: (message: string, error?: unknown) =>
    logBackend({level: 'ERROR', service: 'APP', message, reason: error instanceof Error ? errorReason(error) : error ? String(error) : undefined, detail: errorStack(error)}),
  /** One OCR job: how long it took and what it was. */
  ocr: (level: LogLevel, tookMs: number, message: string) => logBackend({level, service: 'OCR', tookMs, message}),
};

/** What the Python worker reports about one document: how the time was spent. */
export type OcrTiming = {
  type: string;
  file: string;
  status: string;
  pages?: number;
  boxes?: number;
  total_ms: number;
  ocr_ms: number;
  render_ms: number;
  other_ms: number;
  error?: string;
  /** Only when the scan was refused as the wrong document: what was read and which markers the checks found. */
  refused?: {mismatch?: string; boxes?: number; markers?: Record<string, boolean>; text?: string};
};

/** The `[ocr-timing]` line the worker writes after every document (JSON), or null for any other line. */
export function parseOcrTiming(line: string): OcrTiming | null {
  if (!line.startsWith('[ocr-timing]')) return null;
  try {
    return JSON.parse(line.slice('[ocr-timing]'.length));
  } catch {
    return null;
  }
}

/** "3 page(s), 95 text boxes; render 0ms, OCR 2030ms, other 47ms": where the time of one scan went. */
export function describeOcrTiming(t: OcrTiming) {
  const boxes = t.boxes ?? t.refused?.boxes;
  const timing = `${t.pages ?? '?'} page(s), ${boxes ?? '?'} text boxes; render ${t.render_ms}ms, OCR ${t.ocr_ms}ms, other ${t.other_ms}ms`;
  return t.refused ? `${timing}; ${describeRefusal(t.refused)}` : timing;
}

/** `refused not_ktp; found: nik_number; missing: nik_label, ...; read: "PROVINSI DKI JAKARTA ~ ..."`: why a scan was refused. */
function describeRefusal(r: NonNullable<OcrTiming['refused']>) {
  const markers = Object.entries(r.markers || {});
  const found = markers.filter(([, v]) => v).map(([k]) => k);
  const missing = markers.filter(([, v]) => !v).map(([k]) => k);
  const text = String(r.text || '').replace(/\s+/g, ' ').trim();
  return `refused ${r.mismatch || '?'}; found: ${found.join(', ') || 'none'}; missing: ${missing.join(', ') || 'none'}; read: "${text}"`;
}

/** OCR scans take seconds by nature: they are only marked slow after this long. */
export const OCR_SLOW_MS = 10_000;

/**
 * Any other line the Python OCR worker wrote to stderr. Only warnings and errors are kept: the engine's progress chatter
 * (model loading, session setup) is not worth a line, and the timing of each scan is written with its request instead.
 */
export function logOcrWorkerLine(line: string, pid?: number) {
  const text = line.replace(/^\[ocr\]\s*/, '');
  if (!text.trim() || /^\s*warnings\.warn\(/.test(text)) return;
  const level: LogLevel = /\b(error|exception|traceback|failed)\b/i.test(text)
    ? 'ERROR'
    : /\b(warn|warning|skipped|could not|note)\b/i.test(text)
      ? 'WARN'
      : 'INFO';
  if (level === 'INFO') return;
  // not tied to the request that happened to start the worker
  logBackend({
    level,
    service: 'OCR',
    reqId: undefined,
    user: undefined,
    handler: undefined,
    message: `${pid ? `worker ${pid}` : 'worker'}: ${text}`.slice(0, 600),
  });
}

/** "ApplicationsService.save applications.service.js:512": the first place in our own code the error passed through. */
export function whereThrown(error: Error) {
  for (const line of (error.stack ?? '').split('\n').slice(1)) {
    if (/node_modules|node:/.test(line)) continue;
    // "at Class.method (C:\path\file.js:12:5)" or "at C:\path\file.js:12:5"
    const named = /at (?:async )?(\S+) \((?:.*[\\/])?([^\\/]+:\d+):\d+\)/.exec(line);
    if (named) return `${named[1]} ${named[2]}`;
    const bare = /at (?:.*[\\/])?([^\\/]+:\d+):\d+/.exec(line);
    if (bare) return bare[1];
  }
  return 'unknown place';
}

/** The REASON of a log line: "Error (ER_BAD_NULL_ERROR): Column 'deed_date' cannot be null at LegalRepository.upsert legal.repository.ts:371". */
export function errorReason(error: Error) {
  const e = error as Error & {code?: unknown; sqlMessage?: unknown};
  const code = e.code ? ` (${String(e.code)})` : '';
  const text = String(e.sqlMessage || e.message || '').replace(/\s+/g, ' ');
  const where = whereThrown(e);
  return `${e.name}${code}: ${text}${where === 'unknown place' ? '' : ` at ${where}`}`;
}
/**
 * Everything that helps to fix an error, as the extra lines of its log entry: the error code, the SQL of a database error,
 * the stack (where it was thrown and who called that) and, when there is one, the error it was caused by.
 */
function errorStack(error?: unknown) {
  if (!(error instanceof Error)) return undefined;
  const e = error as Error & {code?: unknown; sql?: unknown; sqlMessage?: unknown; cause?: unknown};
  const lines: string[] = [];
  if (e.code) lines.push(`code: ${String(e.code)}`);
  if (e.sqlMessage && e.sqlMessage !== e.message) lines.push(`database said: ${String(e.sqlMessage)}`);
  if (e.sql) lines.push(`SQL: ${String(e.sql).replace(/\s+/g, ' ').slice(0, 400)}`);
  lines.push(...ownFrames(e.stack));
  if (e.cause instanceof Error) {
    lines.push(`caused by ${e.cause.name}: ${e.cause.message}`, ...ownFrames(e.cause.stack));
  }
  return lines.join('\n');
}

/** The repository folder, cut from the front of every path so a frame reads "apps\backend\src\...". */
const REPO_ROOT = path.resolve(process.cwd(), '..', '..') + path.sep;

/**
 * The stack frames in our own code. Frames of libraries (Nest, rxjs, mysql2) and of Node itself are the same for every error and
 * only bury the useful lines: they are left out, with one line saying how many.
 */
function ownFrames(stack?: string) {
  const frames = (stack ?? '').split('\n').slice(1);
  const own = frames.filter(line => !/node_modules|node:internal|node:async_hooks/.test(line));
  const hidden = frames.length - own.length;
  const shown = own.map(line => line.split(REPO_ROOT).join('').trim());
  return hidden > 0 ? [...shown, `(${hidden} frames of libraries hidden)`] : shown;
}

const SECRET_QUERY = /([?&](?:token|password|secret|key|code|signature)=)[^&]*/gi;

/** Path of a request relative to /api/v1, with secrets in the query string hidden. */
function endpointOf(req: Request) {
  const url = (req.originalUrl || req.url || '').replace(SECRET_QUERY, '$1***');
  return url.replace(/^\/api\/v1(?=\/|$|\?)/, '') || '/';
}

/**
 * Express middleware: logs every request when it finishes (status, how long it took, who, how big) and gives it an id.
 * The id comes from the browser's X-Request-Id header when it sent one, so a browser line and the API line of the same
 * request share it. The browser's own log uploads are not logged (they would log themselves forever).
 */
export function requestLogger(req: Request, res: Response, next: NextFunction) {
  const incoming = String(req.headers['x-request-id'] || '');
  const reqId = /^[A-Za-z0-9-]{4,40}$/.test(incoming) ? incoming.slice(0, 8) : randomBytes(4).toString('hex');
  res.setHeader('X-Request-Id', reqId);
  const started = process.hrtime.bigint();
  // Bytes of the answer as they go out (compressed, when it is): counted as they are written, because a streamed or gzipped answer has no content-length.
  let sentBytes = 0;
  const write = res.write.bind(res) as (...args: any[]) => boolean;
  const end = res.end.bind(res) as (...args: any[]) => Response;
  const sizeOf = (chunk: unknown) =>
    typeof chunk === 'string' ? Buffer.byteLength(chunk) : chunk instanceof Uint8Array ? chunk.byteLength : 0;
  // An error answer that did not pass the error filter (the login, for one) still says why in its body: kept (the start of it) to be read in the log.
  let errorBody = '';
  const keepErrorBody = (chunk: unknown) => {
    if (res.statusCode < 400 || errorBody.length > 2000 || !chunk || typeof chunk === 'function') return;
    errorBody += typeof chunk === 'string' ? chunk : chunk instanceof Uint8Array ? Buffer.from(chunk).toString('utf8') : '';
  };
  (res as any).write = (chunk: unknown, ...rest: any[]) => {
    sentBytes += sizeOf(chunk);
    keepErrorBody(chunk);
    return write(chunk, ...rest);
  };
  (res as any).end = (chunk?: unknown, ...rest: any[]) => {
    sentBytes += sizeOf(chunk);
    keepErrorBody(chunk);
    return end(chunk, ...rest);
  };

  res.on('finish', () => {
    const endpoint = endpointOf(req);
    if (endpoint.startsWith('/client-logs')) return;
    const tookMs = Number(process.hrtime.bigint() - started) / 1e6;
    const status = res.statusCode;
    // an OCR scan takes seconds by nature: it is only slow after a longer time
    const slow = tookMs > (endpoint.startsWith('/ocr/') ? Math.max(SLOW_MS, OCR_SLOW_MS) : SLOW_MS);
    const level: LogLevel = status >= 500 ? 'ERROR' : status >= 400 || slow ? 'WARN' : 'INFO';
    // Screens ask these every few seconds just to stay up to date: a line each would bury the rest. They are logged when they go wrong or slow.
    if (level === 'INFO' && QUIET_PATHS.has(endpoint.split('?')[0])) return;
    let failure = res.locals.logMessage as string | undefined;
    if (!failure && status >= 400 && errorBody) {
      try {
        const parsed = JSON.parse(errorBody);
        failure = String(parsed.message ?? '') || undefined;
      } catch {
        /* not JSON: no reason to show */
      }
    }
    const thrown = res.locals.logError as unknown;
    // a server error: what really went wrong and where (the browser only got "unexpected error")
    const cause = status >= 500 && thrown instanceof Error ? thrown : undefined;
    // sizes are only worth a word when they are big: an upload (in) or a large answer (out), which is often why a request is slow
    const received = Number(req.headers['content-length']) || 0;
    const parts = [
      failure || (cause ? 'An unexpected server error occurred' : slow ? '' : 'ok'),
      slow ? 'slow request' : '',
      received >= SIZE_NOTED_BYTES ? `in ${formatBytes(received)}` : '',
      sentBytes >= SIZE_NOTED_BYTES ? `out ${formatBytes(sentBytes)}` : '',
    ].filter(Boolean);
    logBackend({
      time: Date.now(),
      level,
      service: 'API',
      tookMs,
      status,
      method: req.method,
      endpoint,
      handler: res.locals.handler,
      user: userOf(req),
      reqId,
      message: parts.join(', ') || 'ok',
      // why it failed for real: the error of a server error, or the library / system error behind a general 4xx answer (see hiddenReason in problem.ts)
      reason: cause ? errorReason(cause) : (res.locals.logReason as string | undefined),
      detail: cause ? errorStack(cause) : undefined,
    });
  });
  res.on('close', () => {
    // the browser left before the answer was finished
    if (res.writableFinished) return;
    const endpoint = endpointOf(req);
    if (endpoint.startsWith('/client-logs')) return;
    logBackend({
      level: 'WARN',
      service: 'API',
      tookMs: Number(process.hrtime.bigint() - started) / 1e6,
      status: 0,
      method: req.method,
      endpoint,
      user: userOf(req),
      reqId,
      message: 'connection closed before the response was sent',
    });
  });

  requestContext.run({reqId, req}, next);
}

/**
 * Console output (the backend and the libraries it uses) also goes to the backend file, as service APP, with the
 * request id when it was written during a request. Uncaught errors (and unhandled rejections) are written too.
 * The terminal output stays as it was.
 */
export function installLogging() {
  const levels: [keyof Console, LogLevel][] = [
    ['log', 'INFO'],
    ['info', 'INFO'],
    ['debug', 'DEBUG'],
    ['warn', 'WARN'],
    ['error', 'ERROR'],
  ];
  // console.* ends in process.stdout / stderr: while it runs, the stream hook below skips what it writes (it is logged here, with its level)
  let insideConsole = false;
  for (const [method, level] of levels) {
    const original = (console[method] as (...args: unknown[]) => void).bind(console);
    (console as any)[method] = (...args: unknown[]) => {
      insideConsole = true;
      try {
        original(...args);
      } finally {
        insideConsole = false;
      }
      try {
        // a banner that starts with a blank line is logged from its first text line
        const [first, ...rest] = format(...args).replace(/^\s*\n+/, '').split('\n');
        if (!first.trim() && !rest.join('').trim()) return; // an empty console.log (a blank line) is not an event
        // a failed request is already written with its cause by the request log line: not again as console output
        if (first.startsWith('API error:')) return;
        logBackend({level, service: 'APP', message: first, detail: rest.join('\n') || undefined});
      } catch {
        /* logging must never break the code that logs */
      }
    };
  }
  // Everything else that reaches the terminal (Nest's own startup and error lines, Node warnings, libraries that write directly)
  // is logged too, so the file holds what the terminal showed. The level comes from the text when it names one (Nest prints it).
  const ansi = /\u001b\[[0-9;]*m/g;
  // Nest lists every module and every route (hundreds of lines) each time it starts: that is not worth a line each
  const nestStartupNoise = /\[(RoutesResolver|RouterExplorer|InstanceLoader)\]/;
  const levelOfLine = (line: string, fallback: LogLevel): LogLevel => {
    if (/\s(ERROR|FATAL)\s|\b(error|exception)\b/i.test(line)) return 'ERROR';
    if (/\sWARN\s|\bwarning\b/i.test(line)) return 'WARN';
    if (/\s(DEBUG|VERBOSE)\s/.test(line)) return 'DEBUG';
    return fallback;
  };
  for (const [stream, fallback] of [
    [process.stdout, 'INFO'],
    [process.stderr, 'WARN'],
  ] as const) {
    const write = stream.write.bind(stream) as (...args: any[]) => boolean;
    (stream as any).write = (chunk: any, ...rest: any[]) => {
      if (!insideConsole) {
        try {
          for (const line of String(chunk).replace(ansi, '').split('\n')) {
            if (line.trim() && !nestStartupNoise.test(line)) logBackend({level: levelOfLine(line, fallback), service: 'APP', message: line.trim()});
          }
        } catch {
          /* logging must never break the output it copies */
        }
      }
      return write(chunk, ...rest);
    };
  }
  // Monitor only: the process still ends on an uncaught error as it always did, the error is just written down first.
  // (A rejected promise nobody handled reaches here too, because Node turns it into an uncaught error.)
  process.on('uncaughtExceptionMonitor', (error, origin) => {
    appLog.error(`uncaught ${origin === 'unhandledRejection' ? 'promise rejection' : 'exception'}`, error);
  });
  logBackend({level: 'INFO', service: 'APP', message: `backend started (pid ${process.pid}, node ${process.version})`});
}
