import {Injectable} from '@nestjs/common';
import {CrmDatabase} from '../../../core/db/crm-database';
import {USER_TABLES} from '../../../core/db/user-tables';
import {placeholders} from '../../../core/db/placeholders';
import {holdersOf} from '../activity/users/recipients';

/** Who may change the PIC Marketing: any one of these is enough. */
export const CHANGE_PIC_AUTHORITIES = ['CRM_APPLICATION_EDIT', 'CRM_APPLICATION_CREATE'];

/** Who may be chosen as the new PIC Marketing in a bulk change. */
export const PIC_CANDIDATE_AUTHORITIES = ['CRM_APPLICATION_EDIT'];

/**
 * Read-only bridge to the users tables, which belong to the users module: the name of the PIC Marketing of an application (crm_applications.mkt_pic_id
 * holds a user id). This file names only users tables (through USER_TABLES), never a CRM table, and never writes.
 */
@Injectable()
export class MktPicLookup {
  constructor(private readonly db: CrmDatabase) {}

  /** Active users who may edit applications: the choices of the bulk Change PIC. */
  async candidates(): Promise<{id: number; name: string; username: string}[]> {
    const ids = await holdersOf(PIC_CANDIDATE_AUTHORITIES, this.db.pool);
    if (!ids.length) return [];
    const [rows] = await this.db.pool.query<any[]>(
      `SELECT id, username, full_name FROM ${USER_TABLES.users} WHERE id IN (${placeholders(ids.length)}) ORDER BY COALESCE(NULLIF(full_name, ''), username)`,
      ids,
    );
    return rows.map(r => ({id: Number(r.id), name: String(r.full_name || r.username || ''), username: String(r.username || '')}));
  }

  /** The name (full name, else username) of each user id; ids that do not exist are left out. */
  async names(ids: Iterable<number | null | undefined>): Promise<Map<number, {name: string; username: string; deptId?: number; deptCode?: string; deptName?: string}>> {
    const wanted = [...new Set([...ids].map(Number).filter(n => Number.isInteger(n) && n > 0))];
    if (!wanted.length) return new Map();
    const [rows] = await this.db.pool.query<any[]>(
      `SELECT u.id, u.username, u.full_name, u.dept_id, d.department_code, d.department_name
       FROM ${USER_TABLES.users} u
       LEFT JOIN ${USER_TABLES.departments} d ON d.dept_id = u.dept_id
       WHERE u.id IN (${placeholders(wanted.length)})`,
      wanted,
    );
    return new Map(
      rows.map(r => [
        Number(r.id),
        {
          name: String(r.full_name || r.username || ''),
          username: String(r.username || ''),
          deptId: r.dept_id ? Number(r.dept_id) : undefined,
          deptCode: r.department_code || undefined,
          deptName: r.department_name || undefined,
        },
      ]),
    );
  }

  /** Every active user with their department (PIC Marketing pickers). */
  async directory() {
    const [rows] = await this.db.pool.query<any[]>(
      `SELECT u.id, u.username, u.full_name, d.department_name, d.department_code
       FROM ${USER_TABLES.users} u
       LEFT JOIN ${USER_TABLES.departments} d ON d.dept_id = u.dept_id
       WHERE u.is_active = 1
       ORDER BY u.full_name, u.username`,
    );
    return rows.map((u: any) => ({
      id: Number(u.id),
      username: u.username,
      fullName: u.full_name || null,
      departmentName: u.department_name || null,
      departmentCode: u.department_code || null,
    }));
  }

  /** Every active user with department and role, and the active departments. */
  async usersAndDepartments() {
    const [users] = await this.db.pool.query<any[]>(
      `SELECT u.id, u.username, u.full_name, u.dept_id, d.department_name, d.department_code,
              (SELECT r.role_name FROM ${USER_TABLES.user_app_roles} ur JOIN ${USER_TABLES.roles} r ON r.id = ur.role_id WHERE ur.user_id = u.id LIMIT 1) AS role_name
       FROM ${USER_TABLES.users} u
       LEFT JOIN ${USER_TABLES.departments} d ON d.dept_id = u.dept_id
       WHERE u.is_active = 1
       ORDER BY COALESCE(NULLIF(u.full_name, ''), u.username)`,
    );
    const [departments] = await this.db.pool.query<any[]>(
      `SELECT dept_id, department_code, department_name
       FROM ${USER_TABLES.departments}
       WHERE is_active = 1
       ORDER BY dept_id`,
    );
    return {
      users: users.map((u: any) => ({
        id: Number(u.id),
        username: u.username,
        fullName: u.full_name || null,
        deptId: u.dept_id ? Number(u.dept_id) : null,
        departmentName: u.department_name || null,
        departmentCode: u.department_code || null,
        roleName: u.role_name || null,
      })),
      departments: departments.map((d: any) => ({
        id: Number(d.dept_id),
        code: d.department_code,
        name: d.department_name,
      })),
    };
  }
}
