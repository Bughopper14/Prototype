/**
 * Creates a portal user (the same `users` table the login page checks).
 *
 * Usage: pnpm user:create -- <username> <password> "<Full Name>" [--admin]
 * --admin grants the Super Admin role on every portal application.
 */
import {pool} from '../src/core/db/pool';
import {USER_TABLES} from '../src/core/db/user-tables';
import {hashPassword} from '../src/modules/users/auth/password';

async function main() {
  const [username, password, fullName] = process.argv.slice(2).filter(arg => !arg.startsWith('--'));
  const admin = process.argv.includes('--admin');
  if (!username || !password || !fullName) {
    throw new Error('Usage: pnpm user:create -- <username> <password> "<Full Name>" [--admin]');
  }
  const [result] = await pool.execute<any>(
    `INSERT INTO ${USER_TABLES.users} (username, password_hash, full_name, is_admin, is_active) VALUES (?, ?, ?, ?, 1)`,
    [username, await hashPassword(password), fullName, admin ? 1 : 0],
  );
  const userId = result.insertId;
  if (admin) {
    await pool.execute(
      `INSERT IGNORE INTO ${USER_TABLES.user_app_roles} (user_id, app_id, role_id)
       SELECT ?, r.app_id, r.id FROM ${USER_TABLES.roles} r WHERE r.role_name = 'Super Admin'`,
      [userId],
    );
  }
  console.log(`created user #${userId} (${username})${admin ? ' as Super Admin' : ''}`);
  await pool.end();
}

main().catch(error => {
  console.error(error.message || error);
  process.exit(1);
});
