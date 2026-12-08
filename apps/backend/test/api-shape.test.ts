/** Guard for the one answer shape of the API: success {status, data, timestamp}, error {status, message, code?, errors, missing?, timestamp}. */
import {test} from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import {Problem} from '../src/core/domain';
import {errorBody, sessionBody, successBody, toProblem} from '../src/core/http/problem';

const SRC = path.join(__dirname, '..', 'src');
const files = (dir: string): string[] =>
  fs.readdirSync(dir, {withFileTypes: true}).flatMap(e => (e.isDirectory() ? files(path.join(dir, e.name)) : e.name.endsWith('.ts') ? [path.join(dir, e.name)] : []));

const WRITES = /\b(res|response)\s*\.\s*(json|send)\s*\(|\)\s*\.\s*(json|send)\s*\(|\.type\(\s*['"]application\/(problem\+)?json/;

/** The only places that may write a response body themselves, each with its reason. Everything else returns data or throws. */
const ALLOWED: Record<string, string> = {
  'core/http/problem.ts': 'sendError: the one writer of an error body',
  'core/http/api-result.interceptor.ts': 'the one writer of a success body',
  'modules/crm/documents/documents.controller.ts': 'file bytes: the ZIP and a single file download',
  'modules/crm/documents/stored-documents.controller.ts': 'file bytes: a stored document',
  'modules/crm/master-data/master-data.controller.ts': 'gzipped success body (wrapped by MasterDataService.gzip)',
};

test('no file writes a response body outside the allowed places', () => {
  const offenders = files(SRC)
    .map(f => path.relative(SRC, f).replace(/\\/g, '/'))
    .filter(rel => !ALLOWED[rel])
    .filter(rel => WRITES.test(fs.readFileSync(path.join(SRC, rel), 'utf8')));
  assert.deepEqual(offenders, [], 'these files answer on their own: return the data (or throw a Problem) instead, or list the file in ALLOWED with its reason');
});

test('success body has exactly status, statusCode, data and timestamp', () => {
  const body = successBody({id: 1});
  assert.deepEqual(Object.keys(body).sort(), ['data', 'status', 'statusCode', 'timestamp']);
  assert.equal(body.status, 'success');
  assert.deepEqual(body.data, {id: 1});
  assert.equal(body.statusCode, 200);
  assert.equal(successBody({}, 201).statusCode, 201);
  assert.equal(successBody(undefined).data, null);
  assert.ok(!Number.isNaN(Date.parse(body.timestamp)));
});

test('error body has status, statusCode, code, message and timestamp, and data only when there is something', () => {
  assert.deepEqual(Object.keys(errorBody({statusCode: 400, message: 'x'})).sort(), ['code', 'message', 'status', 'statusCode', 'timestamp']);
  const full = errorBody({statusCode: 422, message: 'x', code: 'C', errors: [{field: 'a', detail: 'b'}], missing: ['m']});
  assert.deepEqual(Object.keys(full).sort(), ['code', 'data', 'message', 'status', 'statusCode', 'timestamp']);
  assert.equal(full.status, 'error');
  assert.deepEqual(full.data, {errors: [{field: 'a', detail: 'b'}], missing: ['m']});
  assert.equal(errorBody({statusCode: 404, message: 'x'}).code, 'NOT_FOUND');
  assert.equal(errorBody({statusCode: 500, message: 'x'}).code, 'SERVER_ERROR');
});

test('every thrown error becomes that error body, and a 5xx hides its cause', () => {
  const notFound = toProblem(new Problem(404, 'Document not found'));
  assert.equal(notFound.status, 404);
  assert.deepEqual(Object.keys(notFound.body).sort(), ['code', 'message', 'status', 'statusCode', 'timestamp']);
  assert.equal(notFound.body.code, 'NOT_FOUND');
  assert.equal(notFound.body.message, 'Document not found');
  assert.equal(notFound.body.statusCode, 404);
  assert.equal(toProblem(new Problem(422, 'Wrong type', [], undefined, 'WRONG_DOCUMENT_TYPE')).body.code, 'WRONG_DOCUMENT_TYPE');
  const original = console.error;
  console.error = () => undefined;
  try {
    const crash = toProblem(new Error('connect ECONNREFUSED 10.0.0.1'));
    assert.equal(crash.status, 500);
    assert.equal(crash.body.message, 'An unexpected server error occurred');
    assert.equal(crash.body.statusCode, 500);
  } finally {
    console.error = original;
  }
});

test('a session answer carries the code the login page maps to its text', () => {
  const codes = {'no-session': 'NO_SESSION', expired: 'SESSION_EXPIRED', inactive: 'ACCOUNT_INACTIVE', 'ended-by-admin': 'ENDED_BY_ADMIN', 'signed-out': 'SIGNED_OUT', idle: 'SESSION_IDLE'};
  for (const [reason, code] of Object.entries(codes)) assert.equal(sessionBody('m', reason).code, code);
});

test('every code is in the shared catalog, ensure() lists a field only when it is given', async () => {
  const {ERROR_CODES, ERROR_CODE_OF_STATUS, SESSION_REASON_OF_CODE} = await import('@liugong/shared');
  const known = new Set<string>(Object.values(ERROR_CODES));
  for (const code of Object.values(ERROR_CODE_OF_STATUS)) assert.ok(known.has(code), code);
  for (const code of Object.keys(SESSION_REASON_OF_CODE)) assert.ok(known.has(code), code);
  const {ensure} = await import('../src/core/domain');
  const plain = (() => { try { ensure(false, 'Nope', 409, undefined, 'LOCKED'); } catch (e) { return toProblem(e); } })()!;
  assert.equal(plain.body.code, 'LOCKED');
  assert.equal(plain.body.data, undefined);
  const field = (() => { try { ensure(false, 'Required', 422, 'name'); } catch (e) { return toProblem(e); } })()!;
  assert.deepEqual(field.body.data, {errors: [{field: 'name', detail: 'Required'}]});
  assert.equal(field.body.code, 'VALIDATION_FAILED');
});
