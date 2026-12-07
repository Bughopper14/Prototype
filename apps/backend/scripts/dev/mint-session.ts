/**
 * Dev/test helper: opens a real session for an existing portal user and prints the cookie,
 * so the API can be exercised with curl without knowing the password.
 *
 * It needs the database of the .env (it writes a session row) and opens a session without a password: a development tool only, never run it
 * against a production database. It is not part of the build (the build covers src only).
 *
 * Usage: tsx --import ./src/config/load-env.ts scripts/dev/mint-session.ts <username>
 */
import {pool} from '../../src/core/db/pool';
import {USER_TABLES} from '../../src/core/db/user-tables';
import {createSessionRecord, isAdminUser, signSession, SESSION_COOKIE} from '../../src/modules/users/auth/session';

async function main() {
  const username = process.argv[2];
  if (!username) throw new Error('Usage: mint-session.ts <username>');
  const [rows] = await pool.query<any[]>(`SELECT id, username FROM ${USER_TABLES.users} WHERE username = ? AND is_active = 1`, [
    username,
  ]);
  if (!rows[0]) throw new Error(`No active user "${username}"`);
  const {sid} = await createSessionRecord(rows[0].id, '127.0.0.1', 'dev-mint', 'CRM Dashboard');
  console.log(`${SESSION_COOKIE}=${signSession(rows[0].id, sid)}`);
  await pool.end();
}

main().catch(e => {
  console.error(e.message || e);
  process.exit(1);
});
