import {Global, Injectable, Module} from '@nestjs/common';
import type {Pool, PoolConnection} from 'mysql2/promise';
import {pool} from './pool';
import {ensure} from '../domain';

/** MySQL gives up one of two transactions that wait for each other (ER_LOCK_DEADLOCK); that one is run again. */
const DEADLOCK = 1213;
const ATTEMPTS = 4;

/**
 * Database access for CRM providers. CRM repositories inject this instead of importing the pool, so a test can hand
 * them a different pool. Table names come from crm-tables.ts (CRM.*). Users / auth code does not use this.
 */
@Injectable()
export class CrmDatabase {
  readonly pool: Pool = pool;

  /** Runs `fn` on the connection of a transaction that is already open (the caller commits), or in a transaction of its own when there is none. */
  within<T>(conn: PoolConnection | undefined, fn: (conn: PoolConnection) => Promise<T>): Promise<T> {
    return conn ? fn(conn) : this.transaction(fn);
  }

  /**
   * Runs `fn` while this connection holds the MySQL named lock `name` (GET_LOCK with `timeoutSeconds`). When the lock
   * is not free in time, `busyMessage` is answered with 409. The lock is released in `finally`; `fn` gets the lock
   * connection (work done on it is not part of any transaction unless `fn` opens one).
   */
  async withNamedLock<T>(name: string, fn: (conn: PoolConnection) => Promise<T>, busyMessage = 'Another request is running. Try again.', timeoutSeconds = 10): Promise<T> {
    const conn = await this.pool.getConnection();
    try {
      const [rows] = await conn.query<any[]>('SELECT GET_LOCK(?, ?) AS ok', [name, timeoutSeconds]);
      ensure(Number(rows[0]?.ok) === 1, busyMessage, 409);
      try {
        return await fn(conn);
      } finally {
        await conn.query('SELECT RELEASE_LOCK(?)', [name]);
      }
    } finally {
      conn.release();
    }
  }

  /**
   * Runs `fn` in one transaction: commit on success, rollback on error. When MySQL picks the transaction as the victim
   * of a deadlock (two users saving at the same moment), it is rolled back and run again from the start, so `fn`
   * must only work on the database through `conn`.
   */
  async transaction<T>(fn: (conn: PoolConnection) => Promise<T>): Promise<T> {
    for (let attempt = 1; ; attempt++) {
      const conn = await this.pool.getConnection();
      try {
        await conn.beginTransaction();
        const result = await fn(conn);
        await conn.commit();
        return result;
      } catch (e: any) {
        await conn.rollback().catch(() => undefined);
        if (e?.errno !== DEADLOCK || attempt >= ATTEMPTS) throw e;
      } finally {
        conn.release();
      }
      await new Promise(r => setTimeout(r, 20 + Math.random() * 80 * attempt));
    }
  }
}

@Global()
@Module({providers: [CrmDatabase], exports: [CrmDatabase]})
export class CrmDatabaseModule {}
