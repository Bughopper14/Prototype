import {Injectable} from '@nestjs/common';
import type {PoolConnection} from 'mysql2/promise';
import {CrmDatabase} from '../../../core/db/crm-database';
import {USER_TABLES} from '../../../core/db/user-tables';
import {userNameMap} from '../../../core/db/user-names';

/**
 * Read-only bridge to the users tables, which belong to the users module: the names of users (to show who decided) and which
 * authority names exist (so the workflow editor can tell an administrator that an authority still has to be created).
 *
 * This file names only users tables (through USER_TABLES), never a CRM table, and never writes. The users tables live in the same
 * database as the CRM tables.
 */
@Injectable()
export class UsersNamesLookup {
  constructor(private readonly db: CrmDatabase) {}

  /** user id → full name (or username). Inside a transaction pass its `conn`: asking the pool for a second connection there can hang every request. */
  names(ids: number[], conn: Pick<PoolConnection, 'query'> = this.db.pool): Promise<Map<number, string>> {
    return userNameMap(ids, conn);
  }

  /**
   * The authorities a master approval level can use: the CRM authorities (the name starts with CRM_, because User Management holds the authorities of many applications) whose name ends with APPROVE, APPROVAL or APPROVER, with the application
   * they belong to (a level keeps both). Free text is made in User Management; the Master approval tab only picks from these.
   */
  async approvalAuthorities(): Promise<{appId: number; name: string; description: string}[]> {
    const [rows] = await this.db.pool.query<any[]>(
      `SELECT a.app_id, a.authority_name, a.description FROM ${USER_TABLES.authorities} a
       JOIN ${USER_TABLES.applications} ap ON ap.id = a.app_id
       WHERE ap.app_name LIKE 'CRM%' AND a.authority_name LIKE 'CRM\\_%' AND a.authority_name REGEXP '(APPROVE|APPROVAL|APPROVER)$' ORDER BY a.authority_name`,
    );
    return rows.map(r => ({appId: Number(r.app_id), name: String(r.authority_name), description: String(r.description ?? '')}));
  }
}
