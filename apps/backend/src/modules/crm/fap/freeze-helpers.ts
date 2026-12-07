import type {PoolConnection} from 'mysql2/promise';
import type {FreezeActor} from '../freeze/application-freeze.repository';

type Conn = Pick<PoolConnection, 'execute' | 'query'>;

/** Inserts one row (column name -> value); undefined is stored as NULL. */
export async function insert(conn: Conn, table: string, row: Record<string, unknown>) {
  const cols = Object.keys(row);
  await conn.execute(
    `INSERT INTO ${table} (${cols.join(',')}) VALUES (${cols.map(() => '?').join(',')})`,
    cols.map(c => (row[c] === undefined ? null : (row[c] as any))),
  );
}

/** The frozen_by_* columns of a frozen header row: the user who froze (frozen_by_user_id refers to users_users.id, without a foreign key). */
export function frozenBy(actor: FreezeActor) {
  const userId = Number(actor.portalUserId);
  return {
    frozen_by_user_id: Number.isInteger(userId) && userId > 0 ? userId : null,
    frozen_by_name: String(actor.name || actor.username || 'User').slice(0, 150),
    frozen_by_role: (actor.displayRole || actor.role || null)?.slice(0, 30) ?? null,
  };
}
