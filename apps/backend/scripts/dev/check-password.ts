/** Dev check: Werkzeug-compatible hashing round-trips, and a stored portal hash is parsed without error. */
import {pool} from '../../src/core/db/pool';
import {USER_TABLES} from '../../src/core/db/user-tables';
import {hashPassword, verifyPassword} from '../../src/modules/users/auth/password';

async function main() {
  const hash = await hashPassword('s3cret-test');
  console.log(
    'roundtrip ok:',
    await verifyPassword('s3cret-test', hash),
    '| wrong rejected:',
    !(await verifyPassword('nope', hash)),
  );
  const [rows] = await pool.query<any[]>(`SELECT username, password_hash FROM ${USER_TABLES.users}`);
  for (const u of rows)
    console.log(
      `${u.username}: format=${String(u.password_hash).split('$')[0]} parsed-without-error=${(await verifyPassword('definitely-wrong', u.password_hash)) === false}`,
    );
  await pool.end();
}
main();
