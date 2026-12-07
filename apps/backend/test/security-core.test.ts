import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import {describe, it} from 'node:test';
import jwt from 'jsonwebtoken';
import {readCookie, sessionCookie} from '../src/core/http/session-port';
import {isLargeJsonRoute, isPublicApiPath} from '../src/core/http/body-parsers';
import {parseId} from '../src/core/http/parse-id';
import {createWindowCounter, rateLimitPerMinute} from '../src/core/http/rate-limit';
import {hashPassword, verifyPassword} from '../src/modules/users/auth/password';

process.env.JWT_SECRET = 'x'.repeat(40);
process.env.NODE_ENV = 'test';
// session.ts imports the database pool; load it lazily after the environment is set
const session = () => import('../src/modules/users/auth/session');

describe('JWT secret', () => {
  it('refuses a missing, default or short secret outside development and test', async () => {
    const {resolveJwtSecret} = await session();
    assert.throws(() => resolveJwtSecret({}));
    assert.throws(() => resolveJwtSecret({NODE_ENV: 'production'}));
    assert.throws(() => resolveJwtSecret({JWT_SECRET: 'dev-jwt-secret-change-in-production', NODE_ENV: 'production'}));
    assert.throws(() => resolveJwtSecret({JWT_SECRET: 'short', NODE_ENV: 'staging'}));
    assert.throws(() => resolveJwtSecret({JWT_SECRET: 'dev-jwt-secret-change-in-production'})); // no NODE_ENV = production-like
  });
  it('accepts a long secret, and the dev fallback only in development or test', async () => {
    const {resolveJwtSecret} = await session();
    assert.equal(resolveJwtSecret({JWT_SECRET: 'y'.repeat(32)}), 'y'.repeat(32));
    assert.ok(resolveJwtSecret({NODE_ENV: 'development'}));
    assert.ok(resolveJwtSecret({NODE_ENV: 'test', JWT_SECRET: 'short'}));
  });
});

describe('session and file tokens', () => {
  it('every session token expires, also for unlimited users', async () => {
    const {signSession, verifySession} = await session();
    for (const unlimited of [false, true]) {
      const payload = jwt.decode(signSession(1, 'sid', unlimited)) as any;
      assert.ok(payload.exp > payload.iat);
      assert.equal(verifySession(signSession(1, 'sid', unlimited)).uid, 1);
    }
  });
  it('a session token is not a file token and the other way round', async () => {
    const {signSession, signFileToken, verifyFileToken, verifySession} = await session();
    assert.throws(() => verifyFileToken(signSession(1, 'sid')));
    assert.throws(() => verifySession(signFileToken('f', 'u')));
    assert.equal(verifyFileToken(signFileToken('f1', 'u1')).fileId, 'f1');
    // a token signed without an audience is refused by both
    const bare = jwt.sign({fileId: 'f', userId: 'u'}, process.env.JWT_SECRET!);
    assert.throws(() => verifyFileToken(bare));
    assert.throws(() => verifySession(bare));
  });
});

describe('readCookie', () => {
  it('returns null instead of throwing on a malformed escape', () => {
    assert.equal(readCookie('los_session=%zz', 'los_session'), null);
    assert.equal(readCookie('a=1; los_session=ab%20c', 'los_session'), 'ab c');
    assert.equal(readCookie(undefined, 'x'), null);
  });
  it('gives every cookie a Max-Age, also for unlimited sessions', () => {
    assert.match(sessionCookie('t', undefined, true), /Max-Age=\d+/);
    assert.match(sessionCookie('t'), /Max-Age=\d+/);
    assert.match(sessionCookie(null), /Max-Age=0/);
  });
});

describe('password hashing', () => {
  it('verifies a hash made with the old synchronous format', async () => {
    const salt = 'abcdefgh12345678';
    const n = 32768;
    const old = `scrypt:${n}:8:1$${salt}$${crypto.scryptSync('secret-pw', salt, 64, {N: n, r: 8, p: 1, maxmem: 132 * n * 8}).toString('hex')}`;
    assert.equal(await verifyPassword('secret-pw', old), true);
    assert.equal(await verifyPassword('other', old), false);
    const pb = `pbkdf2:sha256:1000$${salt}$${crypto.pbkdf2Sync('pw', salt, 1000, 32, 'sha256').toString('hex')}`;
    assert.equal(await verifyPassword('pw', pb), true);
  });
  it('round-trips a new hash and rejects garbage', async () => {
    const h = await hashPassword('another-pw');
    assert.match(h, /^scrypt:32768:8:1\$/);
    assert.equal(await verifyPassword('another-pw', h), true);
    assert.equal(await verifyPassword('x', 'garbage'), false);
  });
});

describe('rate limiter', () => {
  it('refuses above the limit and starts again in the next window', () => {
    let t = 0;
    const c = createWindowCounter(3, 1000, 10, () => t);
    assert.deepEqual([c.hit('a'), c.hit('a'), c.hit('a'), c.hit('a')], [true, true, true, false]);
    assert.equal(c.hit('b'), true);
    t = 1000;
    assert.equal(c.hit('a'), true);
  });
  it('limit 0 disables it and old keys are pruned', () => {
    assert.equal(createWindowCounter(0).hit('x'), true);
    let t = 0;
    const c = createWindowCounter(5, 1000, 3, () => t);
    for (const k of ['a', 'b', 'c']) c.hit(k);
    t = 5000;
    c.hit('d');
    assert.equal(c.size(), 1);
  });
  it('reads RATE_LIMIT_PER_MINUTE with a default of 600', () => {
    assert.equal(rateLimitPerMinute({}), 600);
    assert.equal(rateLimitPerMinute({RATE_LIMIT_PER_MINUTE: '0'}), 0);
    assert.equal(rateLimitPerMinute({RATE_LIMIT_PER_MINUTE: '50'}), 50);
    assert.equal(rateLimitPerMinute({RATE_LIMIT_PER_MINUTE: 'abc'}), 600);
  });
});

describe('body parser routing and ids', () => {
  it('allows the big JSON body only on the pre-analysis save', () => {
    assert.equal(isLargeJsonRoute('PUT', '/v1/applications/A-001-26-00001/pre-analysis'), true);
    assert.equal(isLargeJsonRoute('POST', '/v1/applications/A-001-26-00001/pre-analysis'), false);
    assert.equal(isLargeJsonRoute('PUT', '/v1/applications/x/customers'), false);
    assert.equal(isPublicApiPath('/auth/login'), true);
    assert.equal(isPublicApiPath('/v1/client-logs'), true);
    assert.equal(isPublicApiPath('/v1/applications'), false);
  });
  it('parseId accepts positive integers only', () => {
    assert.equal(parseId('12'), 12);
    for (const bad of ['abc', '1.5', '-3', '0', '', undefined, '1e3']) assert.throws(() => parseId(bad));
  });
});
