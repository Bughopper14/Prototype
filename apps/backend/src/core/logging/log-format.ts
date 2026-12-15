/**
 * The one line format of every log file, backend and frontend alike (the backend writes both):
 *
 *   TIMESTAMP               | LEVEL | SERVICE | MODULE | TOOK     | STATUS | METHOD | ENDPOINT                      | USER   | REQ-ID   | MESSAGE | REASON
 *   2026-12-02 16:31:04.512 | INFO  | API     | CRM    |     12ms | 200    | GET    | /applications/A-021-26-00032  | angel  | a1b2c3d4 | ok | -
 *   2026-12-02 16:31:09.020 | WARN  | API     | CRM    |     40ms | 422    | PUT    | /applications/.../page-legal  | angel  | e5f6a7b8 | One or more fields contain an invalid value | Error (ER_BAD_NULL_ERROR): Column 'deed_date' cannot be null at LegalRepository.upsert legal.repository.ts:371
 *
 * MESSAGE is what happened as the user saw it (the answer's text, "ok"); REASON is the real error behind it (its type, code, the
 * database's own text and the first place in our code it passed through), "-" when there is none.
 *
 * One event is one line. The columns are padded and separated by " | " (a value longer than its column pushes the rest right, the
 * bars still mark the columns), so the files read as a table and can be searched with grep (for example `grep ERROR`, or `grep a1b2c3d4` to follow one request from the browser to the API).
 * A "-" means the column does not apply. Extra lines of an event (a stack trace) are indented below it.
 */

export type LogLevel = 'DEBUG' | 'INFO' | 'WARN' | 'ERROR';

/**
 * Backend: API = a request it served, APP = the backend itself (console output, crashes), OCR = the OCR engine.
 * Browser (its own file, frontend-YYYY-MM-DD.log): API = a request the browser made, JS = a script error, NAV = a page change,
 * CONS = console output.
 */
export type LogService = 'API' | 'APP' | 'OCR' | 'JS' | 'NAV' | 'CONS';

/**
 * The app of the Apps Hub the event belongs to: HUB = the hub itself (login, gallery, access), USERS = User Management, CRM = the CRM Dashboard.
 * "-" when the event belongs to none (the backend starting, a request for /health).
 */
export type LogModule = 'HUB' | 'USERS' | 'CRM' | '-';

/** The module of an API path (/um/users) or a page path (/crm-dashboard/applications). A leading /api/v1 is ignored. */
export function moduleOf(endpoint?: string): LogModule {
  const path = (endpoint ?? '').replace(/^\/api(\/v1)?(?=\/)/, '').split('?')[0];
  if (!path || path === '/') return '-';
  if (/^\/(um|user-management)(\/|$)/.test(path)) return 'USERS';
  if (/^\/(auth|portal|login|gallery)(\/|$)/.test(path)) return 'HUB';
  if (/^\/(health|mysql|client-logs)(\/|$)/.test(path)) return '-';
  return 'CRM';
}

export type LogEvent = {
  /** milliseconds since the epoch; now when left out */
  time?: number;
  level: LogLevel;
  service: LogService;
  /** the app it belongs to; worked out from the endpoint when left out (OCR is always CRM) */
  module?: LogModule;
  /** how long it took, in milliseconds */
  tookMs?: number;
  /** HTTP status, 0 when the request never got an answer */
  status?: number;
  /** HTTP method, or NAV / JS for browser events that are not requests */
  method?: string;
  endpoint?: string;
  /** what handled it: the controller method in the backend (ApplicationsController.getOne), file:line of the caller in the browser */
  handler?: string;
  user?: string;
  reqId?: string;
  message: string;
  /** the real error behind the message: "Error (ER_BAD_NULL_ERROR): Column 'deed_date' cannot be null at LegalRepository.upsert legal.repository.ts:371" */
  reason?: string;
  /** more lines (a stack trace), written indented under the event */
  detail?: string;
};

const COLUMNS: [name: string, width: number, right?: boolean][] = [
  ['TIMESTAMP', 23],
  ['LEVEL', 5],
  ['SERVICE', 7],
  ['MODULE', 6],
  ['TOOK', 8, true],
  ['STATUS', 6],
  ['METHOD', 6],
  ['ENDPOINT', 40],
  ['HANDLER', 34],
  ['USER', 16],
  ['REQ-ID', 8],
];

/** The extra lines of an event (a stack) are cut here: the first line of the event already holds the error, its code and where it was thrown. LOG_STACK_LINES changes it. */
const MAX_DETAIL_LINES = Math.max(1, Number(process.env.LOG_STACK_LINES) || 15);

const pad = (text: string, width: number, right = false) => (right ? text.padStart(width) : text.padEnd(width));
const two = (n: number) => String(n).padStart(2, '0');

/** Local time, to the millisecond: 2026-12-02 16:31:04.512 */
export function formatTimestamp(time: number) {
  const d = new Date(time);
  return (
    `${d.getFullYear()}-${two(d.getMonth() + 1)}-${two(d.getDate())} ` +
    `${two(d.getHours())}:${two(d.getMinutes())}:${two(d.getSeconds())}.${String(d.getMilliseconds()).padStart(3, '0')}`
  );
}

/** The local date, which names the daily file: 2026-12-02 */
export function formatDay(time: number) {
  const d = new Date(time);
  return `${d.getFullYear()}-${two(d.getMonth() + 1)}-${two(d.getDate())}`;
}

/** A value that must stay on one line and in one column: no line breaks or control characters, no spaces, limited length. */
const word = (value: string | undefined, max: number) =>
  String(value ?? '')
    .replace(/[\u0000-\u001f\u007f\s]+/g, '_')
    .slice(0, max) || '-';

/** Free text: one line, no control characters, limited length. */
const text = (value: string, max: number) => value.replace(/[\u0000-\u0009\u000b-\u001f\u007f]+/g, ' ').replace(/\s*\n\s*/g, ' ').trim().slice(0, max);

export function logHeader() {
  return `${COLUMNS.map(([name, width, right]) => pad(name, width, right)).join(' | ')} | MESSAGE | REASON`;
}

export function formatLogLine(event: LogEvent) {
  const took = event.tookMs === undefined || !Number.isFinite(event.tookMs) ? '-' : `${Math.max(0, Math.round(event.tookMs))}ms`;
  const cells = [
    formatTimestamp(event.time ?? Date.now()),
    event.level,
    event.service,
    event.module ?? (event.service === 'OCR' ? 'CRM' : moduleOf(event.endpoint)),
    took,
    event.status === undefined ? '-' : String(event.status),
    word(event.method, 6),
    word(event.endpoint, 200),
    word(event.handler, 80),
    word(event.user, 40),
    word(event.reqId, 8),
  ];
  const line = cells.map((cell, i) => pad(cell, COLUMNS[i][1], COLUMNS[i][2])).join(' | ') + ` | ${text(event.message, 2000) || '-'} | ${text(event.reason ?? '', 1000) || '-'}`;
  const detail = (event.detail ?? '')
    .split('\n')
    .map(l => l.replace(/[\u0000-\u0008\u000b-\u001f\u007f]+/g, ' ').trimEnd())
    .filter(Boolean)
    .slice(0, MAX_DETAIL_LINES)
    .map(l => `    ${l.slice(0, 500)}`)
    .join('\n');
  return detail ? `${line}\n${detail}\n` : `${line}\n`;
}
