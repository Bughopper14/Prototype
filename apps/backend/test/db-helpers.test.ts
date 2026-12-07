import assert from 'node:assert/strict';
import test from 'node:test';
import {z} from 'zod';
import {placeholders} from '../src/core/db/placeholders';
import {parseOrProblem} from '../src/core/db/parse-or-problem';
import {CrmDatabase} from '../src/core/db/crm-database';

test('placeholders builds an IN list', () => {
  assert.equal(placeholders(3), '?,?,?');
  assert.equal(placeholders(1), '?');
  assert.equal(placeholders(0), '');
});

test('parseOrProblem answers 422 with path and message', () => {
  const schema = z.object({name: z.string().min(1, 'Give a name')});
  assert.deepEqual(parseOrProblem(schema, {name: 'x'}), {name: 'x'});
  assert.throws(() => parseOrProblem(schema, {name: ''}), (e: any) => e.status === 422 && e.message === 'name: Give a name');
});

function fakeDb(lockResult: number) {
  const calls: string[] = [];
  const conn = {
    query: async (sql: string) => {
      calls.push(sql.split('(')[0].trim());
      return [[{ok: lockResult}]];
    },
    release: () => calls.push('release'),
  };
  const db = new CrmDatabase();
  (db as any).pool = {getConnection: async () => conn};
  return {db, calls};
}

test('withNamedLock takes the lock, runs, releases it and the connection', async () => {
  const {db, calls} = fakeDb(1);
  assert.equal(await db.withNamedLock('x', async () => 'done'), 'done');
  assert.deepEqual(calls, ['SELECT GET_LOCK', 'SELECT RELEASE_LOCK', 'release']);
});

test('withNamedLock releases the lock when fn fails, and answers 409 when the lock is busy', async () => {
  const a = fakeDb(1);
  await assert.rejects(a.db.withNamedLock('x', async () => { throw new Error('boom'); }), /boom/);
  assert.deepEqual(a.calls, ['SELECT GET_LOCK', 'SELECT RELEASE_LOCK', 'release']);
  const b = fakeDb(0);
  await assert.rejects(b.db.withNamedLock('x', async () => 1, 'busy'), (e: any) => e.status === 409 && e.message === 'busy');
  assert.deepEqual(b.calls, ['SELECT GET_LOCK', 'release']);
});
