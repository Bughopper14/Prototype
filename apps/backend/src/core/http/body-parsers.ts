import express, {type ErrorRequestHandler, type RequestHandler} from 'express';
import multer from 'multer';
import {Problem} from '../domain';
import {sendError, sessionBody, toProblem} from './problem';
import {WRITE_METHODS, type HttpRequest} from './api-request';
import {SESSION_COOKIE, authenticate, readCookie, sessionCookie} from './session-port';
import {ready} from '../ready';
import {
  configuredMaxDocumentFileSizeBytes,
  configuredMaxDocumentFileSizeMb,
} from '../../modules/crm/documents/document-file-validation';

let cachedMultipartBytes = -1;
let cachedMultipart: RequestHandler | null = null;

/** Multipart: text fields go to req.body, the (last) file to req.uploadedFile. Size limit comes from MAX_DOCUMENT_FILE_SIZE_MB in .env. */
const multipart: RequestHandler = (req, res, next) => {
  const maxBytes = configuredMaxDocumentFileSizeBytes();
  if (!cachedMultipart || cachedMultipartBytes !== maxBytes) {
    cachedMultipartBytes = maxBytes;
    cachedMultipart = multer({
      storage: multer.memoryStorage(),
      // browsers send the file name as UTF-8: without this a name with an accent or a special character is stored as garbage
      defParamCharset: 'utf8',
      limits: {fileSize: maxBytes, files: 5, fields: 50, parts: 60, fieldSize: 1024 * 1024},
    }).any();
  }
  return cachedMultipart(req, res, next);
};
const keepUploadedFile: RequestHandler = (req, _res, next) => {
  const files = (req as any).files as Express.Multer.File[] | undefined;
  const file = files?.[files.length - 1];
  if (file) {
    (req as HttpRequest).uploadedFile = {
      buffer: file.buffer,
      mimetype: file.mimetype,
      originalname: file.originalname,
      size: file.size,
    };
  }
  next();
};

/** Routes that need no session: the login family and the browser's error log. Their bodies are small. */
export const isPublicApiPath = (path: string) => path.startsWith('/auth/') || path === '/v1/client-logs';

/**
 * The only JSON bodies that may be big: the Pre-Analysis form carries its attachments as base64 data URLs
 * (`PUT /v1/applications/:id/pre-analysis`). Everything else is capped at 1 MB.
 */
export const isLargeJsonRoute = (method: string, path: string) =>
  method === 'PUT' && /^\/v1\/applications\/[^/]+\/pre-analysis\/?$/.test(path);

const JSON_LIMIT = '1mb';
const smallJson = express.json({limit: JSON_LIMIT});
let cachedLargeJsonLimit = -1;
let cachedLargeJson: RequestHandler | null = null;
const largeJson: RequestHandler = (req, res, next) => {
  const limitBytes = Math.max(30 * 1024 * 1024, Math.ceil(configuredMaxDocumentFileSizeBytes() * 1.45) + 5 * 1024 * 1024);
  if (!cachedLargeJson || cachedLargeJsonLimit !== limitBytes) {
    cachedLargeJsonLimit = limitBytes;
    cachedLargeJson = express.json({limit: limitBytes});
  }
  return cachedLargeJson(req, res, next);
};

const sessionExpired = (req: HttpRequest, res: Parameters<RequestHandler>[1]) => {
  const proto = req.headers['x-forwarded-proto'];
  res.setHeader('Set-Cookie', sessionCookie(null, new Headers(proto ? {'x-forwarded-proto': String(proto)} : {}))).setHeader('Cache-Control', 'no-store');
  sendError(res, 401, sessionBody('Please sign in first.', 'no-session'));
};

/**
 * A write from a signed-out client is answered 401 before any body is read, so an anonymous request cannot make the
 * server buffer or parse a big body. The big-JSON route additionally needs a valid session (not just a cookie).
 */
const guardBodies: RequestHandler = async (req, res, next) => {
  try {
    if (!WRITE_METHODS.has(req.method) || isPublicApiPath(req.path)) return next();
    const token = readCookie(req.headers.cookie, SESSION_COOKIE);
    if (!token) return sessionExpired(req as HttpRequest, res);
    if (isLargeJsonRoute(req.method, req.path)) {
      await ready();
      if (!(await authenticate(token)).ok) return sessionExpired(req as HttpRequest, res);
    }
    next();
  } catch (e) {
    next(e);
  }
};

const jsonBody: RequestHandler = (req, res, next) =>
  (isLargeJsonRoute(req.method, req.path) ? largeJson : smallJson)(req, res, next);

/** Body parsing for /api (Nest's built-in parser is off): JSON, HTML form posts and multipart uploads. */
export const bodyParsers: RequestHandler[] = [
  guardBodies,
  jsonBody,
  express.urlencoded({extended: false, limit: '1mb'}),
  multipart,
  keepUploadedFile,
];

/** Turns body-parser and upload errors into problem responses (malformed JSON → 400, file too large → 422). */
export const bodyParserErrors: ErrorRequestHandler = (error, _req, res, next) => {
  if (res.headersSent) return next(error);
  let problem = error;
  if (error?.type === 'entity.parse.failed') problem = new Problem(400, 'Request body is not valid JSON');
  else if (error?.type === 'entity.too.large') problem = new Problem(413, 'Request body is too large');
  else if (error?.code === 'LIMIT_FILE_SIZE') problem = new Problem(422, `File exceeds the ${configuredMaxDocumentFileSizeMb()} MB limit`);
  else if (['LIMIT_FILE_COUNT', 'LIMIT_FIELD_COUNT', 'LIMIT_PART_COUNT', 'LIMIT_FIELD_VALUE'].includes(error?.code)) problem = new Problem(413, 'The upload has too many parts or fields');
  else if (error instanceof multer.MulterError) problem = new Problem(400, error.message);
  // a multipart body the parser cannot read (broken headers, cut off, no boundary) is the client's fault
  else if (/^(Malformed part header|Unexpected end of form|Multipart: |Unexpected end of multipart|Malformed urlencoded)/i.test(String(error?.message ?? ''))) problem = new Problem(400, 'The upload is not a valid multipart request');
  const {status, body} = toProblem(problem);
  // the request log line says why the request failed (this answer does not pass the error filter)
  res.locals.logMessage = String(body.message ?? '');
  res.locals.logError = problem;
  sendError(res, status, body);
};
