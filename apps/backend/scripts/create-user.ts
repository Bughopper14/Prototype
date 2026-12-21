/**
 * Creates a portal user (the same `users` table the login page checks).
 *
 * Usage: pnpm user:create -- <username> <password> "<Full Name>" [--role "<Role Name>"]
 * --role gives the user the role of that name on every application that has it. What the user may do comes from the authorities
 * of that role; no role name is special (user 2026-12-21).
 */
import {pool} from '../src/core/db/pool';
import {USER_TABLES} from '../src/core/db/user-tables';
import {hashPassword} from '../src/modules/users/auth/password';

async function main() {
  const args = process.argv.slice(2);
  const roleAt = args.indexOf('--role');
  const roleName = roleAt >= 0 ? String(args[roleAt + 1] || '').trim() : '';
  if (roleAt >= 0 && !roleName) throw new Error('--role needs a role name.');
  const [username, password, fullName] = args.filter((arg, i) => !arg.startsWith('--') && !(roleAt >= 0 && i === roleAt + 1));
  if (!username || !password || !fullName) {
    throw new Error('Usage: pnpm user:create -- <username> <password> "<Full Name>" [--role "<Role Name>"]');
  }
  const [result] = await pool.execute<any>(
    `INSERT INTO ${USER_TABLES.users} (username, password_hash, full_name, is_active) VALUES (?, ?, ?, 1)`,
    [username, await hashPassword(password), fullName],
  );
  const userId = result.insertId;
  let roles = 0;
  if (roleName) {
    const [granted] = await pool.execute<any>(
      `INSERT IGNORE INTO ${USER_TABLES.user_app_roles} (user_id, app_id, role_id)
       SELECT ?, r.app_id, r.id FROM ${USER_TABLES.roles} r WHERE r.role_name = ?`,
      [userId, roleName],
    );
    roles = granted.affectedRows;
    if (!roles) console.warn(`no role named "${roleName}" was found; the user has no role yet`);
  }
  console.log(`created user #${userId} (${username})${roles ? ` with the role "${roleName}" on ${roles} application(s)` : ''}`);
  await pool.end();
}

main().catch(error => {
  console.error(error.message || error);
  process.exit(1);
});
