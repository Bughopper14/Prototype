import type {PoolConnection} from 'mysql2/promise';
import {pool} from './pool';
import {USER_TABLES} from './user-tables';

/**
 * Read-only bridge to the users tables, which belong to the users module: the name behind a user id the CRM tables keep, for what the screens
 * show. This file names only users tables (through USER_TABLES), never a CRM table, and never writes.
 */
type Reader = Pick<PoolConnection, 'query'>;

/** Looks the ids up once and returns a Map of "id → full name (else username)". Inside a transaction pass its connection. */
export async function userNameMap(ids: Iterable<unknown>, conn: Reader = pool): Promise<Map<number, string>> {
  const wanted = [...new Set([...ids].map(Number).filter(n => Number.isInteger(n) && n > 0))];
  const names = new Map<number, string>();
  if (wanted.length) {
    const [rows] = await conn.query<any[]>(
      `SELECT id, username, full_name FROM ${USER_TABLES.users} WHERE id IN (${wanted.map(() => '?').join(',')})`,
      wanted,
    );
    for (const r of rows) names.set(Number(r.id), String(r.full_name || r.username));
  }
  return names;
}

/** Looks the ids up once and returns "id → full name (else username)"; no id gives null. Inside a transaction pass its connection. */
export async function userNames(ids: Iterable<unknown>, conn: Reader = pool): Promise<(id: unknown) => string | null> {
  const names = await userNameMap(ids, conn);
  return id => (id === null || id === undefined ? null : names.get(Number(id)) ?? `User ${id}`);
}

export const userName = async (id: unknown, conn?: Reader) => (await userNames([id], conn))(id);
