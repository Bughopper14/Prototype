/**
 * Browser-side logging. Everything the browser does that matters is sent to the backend in small batches, which writes it to
 * apps/frontend/logs/frontend-YYYY-MM-DD.log in the same line format as the backend's own log:
 *   - every request to the API (/api, /documents): method, endpoint, status, how long it took, and why it failed
 *   - page changes, and how long the first page took to load
 *   - JavaScript errors, unhandled promise rejections, resources that failed to load, console.error / console.warn
 * Each request carries an X-Request-Id header; the API logs the same id, so one request can be followed across both files.
 * Nothing here may break the app: every failure is swallowed, and the upload of the log is never logged itself.
 */

const UPLOAD_URL = '/api/v1/client-logs';
const API_PREFIX = '/api/v1';
const SLOW_MS = 2000;
const FLUSH_AFTER_MS = 3000;
const FLUSH_AT = 20;
const MAX_QUEUE = 500;
const SECRET_QUERY = /([?&](?:token|password|secret|key|code|signature)=)[^&]*/gi;

type Level = 'DEBUG' | 'INFO' | 'WARN' | 'ERROR';
type Service = 'API' | 'JS' | 'NAV' | 'CONS';
type Entry = {
  time: number;
  service: Service;
  level: Level;
  tookMs?: number;
  status?: number;
  method?: string;
  endpoint?: string;
  reqId?: string;
  /** file:line of the code that made the call (the first frame outside this file and the API helper) */
  handler?: string;
  message: string;
  detail?: string;
  /** how many times in a row this same entry happened */
  repeat?: number;
};

const nativeFetch = window.fetch.bind(window);
const queue: Entry[] = [];
let timer: ReturnType<typeof setTimeout> | null = null;

function flush(beacon = false) {
  if (timer) clearTimeout(timer);
  timer = null;
  if (!queue.length) return;
  const events = queue.splice(0, 100).map(({repeat, ...e}) => (repeat ? {...e, message: `${e.message} (repeated ${repeat}x)`} : e));
  const body = JSON.stringify({events});
  try {
    if (beacon && navigator.sendBeacon) {
      navigator.sendBeacon(UPLOAD_URL, new Blob([body], {type: 'application/json'}));
    } else {
      nativeFetch(UPLOAD_URL, {
        method: 'POST',
        headers: {'Content-Type': 'application/json'},
        body,
        keepalive: true,
        credentials: 'same-origin',
      }).catch(() => undefined);
    }
  } catch {
    /* the log is lost, the app goes on */
  }
  if (queue.length) timer = setTimeout(() => flush(), FLUSH_AFTER_MS);
}

function log(entry: Omit<Entry, 'time' | 'repeat'>) {
  // the same message again right after itself (a render loop, a polling error) is one line with a count, not hundreds
  const last = queue[queue.length - 1];
  if (
    last &&
    !entry.reqId &&
    last.service === entry.service &&
    last.level === entry.level &&
    last.method === entry.method &&
    last.endpoint === entry.endpoint &&
    last.message === entry.message
  ) {
    last.repeat = (last.repeat ?? 1) + 1;
    return;
  }
  queue.push({time: Date.now(), ...entry});
  if (queue.length > MAX_QUEUE) queue.shift();
  if (queue.length >= FLUSH_AT) flush();
  else if (!timer) timer = setTimeout(() => flush(), FLUSH_AFTER_MS);
}

/** Text with query parameters that may hold secrets (token, password, code ...) masked. */
const maskSecrets = (text: string) => text.replace(SECRET_QUERY, '$1***');

/** The page address for the log: the query string is never sent, only its presence. */
const here = () => location.pathname + (location.search ? '?***' : '');

/** file:line of the first place in our own code in a stack, skipping this file, the API helper and libraries: "useApplicationWorkspace.tsx:152". */
function callerOf(stack: string | undefined): string | undefined {
  for (const line of (stack ?? '').split('\n')) {
    if (/client-log|\/lib\/api\.ts|node_modules|\.vite\/deps/.test(line)) continue;
    const m = /([^\/\\\s()]+\.(?:tsx?|jsx?|mjs)):(\d+)(?::\d+)?/.exec(line.replace(/\?[^:\s)]*/g, ''));
    if (m) return `${m[1]}:${m[2]}`;
  }
  return undefined;
}
const newId = () =>
  Array.from(crypto.getRandomValues(new Uint8Array(4)), b => b.toString(16).padStart(2, '0')).join('');

/** "/api/v1/applications/1?x=1" becomes "/applications/1?x=1"; null for what is not a request to our backend. */
function endpointOf(url: string): string | null {
  let u: URL;
  try {
    u = new URL(url, location.href);
  } catch {
    return null;
  }
  if (u.origin !== location.origin) return null;
  if (!u.pathname.startsWith('/api/') && !u.pathname.startsWith('/documents/')) return null;
  if (u.pathname.startsWith(UPLOAD_URL)) return null;
  const path = (u.pathname + u.search).replace(SECRET_QUERY, '$1***');
  return path.startsWith(API_PREFIX) ? path.slice(API_PREFIX.length) || '/' : path;
}

/** Why a failed request failed, from the problem answer of the API. */
function reasonOf(text: string) {
  try {
    const data = JSON.parse(text);
    return String(data.message || '').slice(0, 300);
  } catch {
    return text.slice(0, 120).replace(/\s+/g, ' ');
  }
}

function patchFetch() {
  window.fetch = async (input: RequestInfo | URL, init?: RequestInit) => {
    const url = typeof input === 'string' ? input : input instanceof URL ? input.href : input.url;
    const endpoint = endpointOf(url);
    if (!endpoint) return nativeFetch(input, init);

    const method = (init?.method || (input instanceof Request ? input.method : 'GET')).toUpperCase();
    const reqId = newId();
    const handler = callerOf(new Error().stack);
    const started = performance.now();
    let call: Promise<Response>;
    try {
      const headers = new Headers(init?.headers ?? (input instanceof Request ? input.headers : undefined));
      headers.set('X-Request-Id', reqId);
      call =
        input instanceof Request && !init
          ? nativeFetch(new Request(input, {headers}))
          : nativeFetch(input, {...init, headers});
    } catch {
      return nativeFetch(input, init);
    }
    try {
      const res = await call;
      const tookMs = performance.now() - started;
      const base = {tookMs, status: res.status, method, endpoint, reqId, handler};
      if (res.ok) {
        // A request that worked is already in the backend log under the same id; here it is only worth a line when the browser waited long
        if (tookMs > SLOW_MS) log({...base, service: 'API', level: 'WARN', message: `slow request (page ${here()})`});
      } else {
        const level: Level = res.status >= 500 ? 'ERROR' : 'WARN';
        res
          .clone()
          .text()
          .then(text =>
            log({...base, service: 'API', level, message: `${reasonOf(text) || res.statusText || 'request failed'} (page ${here()})`}),
          )
          .catch(() => log({...base, service: 'API', level, message: `request failed (page ${here()})`}));
      }
      return res;
    } catch (error: any) {
      // a request the page cancelled itself (leaving the screen, a newer request) is normal, not worth a line
      if (error?.name !== 'AbortError') {
        log({
          service: 'API',
          level: 'ERROR',
          tookMs: performance.now() - started,
          status: 0,
          method,
          endpoint,
          reqId,
          handler,
          message: `no answer from the server: ${error?.message ?? error} (page ${here()})`,
        });
      }
      throw error;
    }
  };
}

/** Pure helper: what of a console argument may be logged. Strings stay (secrets masked), errors give name and message, objects only their keys or constructor name. */
export function describeConsoleArg(a: unknown): string {
  if (a instanceof Error) return `${a.name}: ${maskSecrets(a.message)}`;
  if (typeof a === 'string') return maskSecrets(a);
  if (a === null || a === undefined || typeof a === 'number' || typeof a === 'boolean') return String(a);
  if (typeof a === 'function') return '[function]';
  if (Array.isArray(a)) return `[array(${a.length})]`;
  if (typeof a === 'object') {
    const name = (a as object).constructor?.name;
    if (name && name !== 'Object') return `[${name}]`;
    return `{${Object.keys(a as object).slice(0, 12).join(', ')}}`;
  }
  return `[${typeof a}]`;
}

function patchConsole() {
  const asText = describeConsoleArg;
  // everything the browser console shows is logged too, so it can be traced afterwards
  for (const [method, level] of [
    ['log', 'INFO'],
    ['info', 'INFO'],
    ['warn', 'WARN'],
    ['error', 'ERROR'],
  ] as const) {
    const original = console[method].bind(console);
    console[method] = (...args: unknown[]) => {
      original(...args);
      try {
        const text = args.map(asText).join(' ');
        const error = args.find(a => a instanceof Error) as Error | undefined;
        log({
          service: 'CONS',
          level,
          handler: callerOf(new Error().stack),
          endpoint: here(),
          message: `console.${method}: ${text}`.slice(0, 900),
          detail: error?.stack ? maskSecrets(error.stack.split('\n').slice(1, 12).join('\n')) : undefined,
        });
      } catch {
        /* an argument that cannot be turned into text is skipped */
      }
    };
  }
}

function watchErrors() {
  window.addEventListener(
    'error',
    event => {
      const target = event.target as (HTMLElement & {src?: string; href?: string}) | null;
      if (target && target !== (window as unknown) && target.tagName) {
        const address = (target.src || target.href || '').replace(SECRET_QUERY, '$1***').slice(0, 200);
        log({
          service: 'JS',
          level: 'ERROR',
          endpoint: here(),
          message: `resource failed to load: <${target.tagName.toLowerCase()}> ${address}`,
        });
        return;
      }
      log({
        service: 'JS',
        level: 'ERROR',
        endpoint: here(),
        handler: callerOf(`at ${event.filename || ''}:${event.lineno}:${event.colno}`) ?? callerOf((event.error as Error | undefined)?.stack),
        message: maskSecrets(`${event.message || 'script error'} at ${event.filename || '?'}:${event.lineno}:${event.colno}`),
        detail: (event.error as Error | undefined)?.stack ? maskSecrets((event.error as Error).stack!.split('\n').slice(0, 12).join('\n')) : undefined,
      });
    },
    true,
  );
  window.addEventListener('unhandledrejection', event => {
    const reason = event.reason;
    log({
      service: 'JS',
      level: 'ERROR',
      endpoint: here(),
      handler: reason instanceof Error ? callerOf(reason.stack) : undefined,
      message: maskSecrets(`unhandled promise rejection: ${describeConsoleArg(reason)}`).slice(0, 900),
      detail: reason instanceof Error && reason.stack ? maskSecrets(reason.stack.split('\n').slice(1, 12).join('\n')) : undefined,
    });
  });
}

function watchPages() {
  let last = here();
  const changed = () => {
    if (here() === last) return;
    last = here();
    log({service: 'NAV', level: 'INFO', endpoint: last, message: 'page change'});
  };
  for (const name of ['pushState', 'replaceState'] as const) {
    const original = history[name].bind(history);
    history[name] = (...args: Parameters<History['pushState']>) => {
      original(...args);
      changed();
    };
  }
  window.addEventListener('popstate', changed);
  window.addEventListener('load', () => {
    setTimeout(() => {
      const nav = performance.getEntriesByType('navigation')[0] as PerformanceNavigationTiming | undefined;
      log({service: 'NAV', level: 'INFO', tookMs: nav?.duration, endpoint: here(), message: 'page loaded'});
    }, 0);
  });
}

/** Call once, before the app renders. */
export function installClientLog() {
  if ((window as unknown as {__clientLogInstalled?: boolean}).__clientLogInstalled) return;
  (window as unknown as {__clientLogInstalled?: boolean}).__clientLogInstalled = true;
  try {
    patchFetch();
    patchConsole();
    watchErrors();
    watchPages();
    // what is still waiting goes out when the tab is hidden or closed
    document.addEventListener('visibilitychange', () => document.visibilityState === 'hidden' && flush(true));
    window.addEventListener('pagehide', () => flush(true));
  } catch {
    /* logging is optional */
  }
}
