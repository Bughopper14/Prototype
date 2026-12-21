import crypto from 'node:crypto';
import {Injectable} from '@nestjs/common';
import type {PoolConnection} from 'mysql2/promise';
import {companyNameKey} from '@liugong/shared';
import {CrmDatabase} from '../../../core/db/crm-database';
import {Problem} from '../../../core/domain';
import {uniqueCode} from '../../../core/domain/code';
import {CRM} from '../../../core/db/crm-tables';
import {actorHasApplicationAdminView, visibleApplicationSql} from '../applications/application-visibility';
import {APPLICATION_NUMBER_LOCK} from '../applications/constants';
import {clean, CompanyRecordMapper, upsertRow} from '../applications/repositories/company-record';
import {MasterIdLookup} from '../applications/repositories/master-ids';
import {type UserId} from '../../../core/db/user-id';
import type {Actor} from '../../../core/http/session-port';

type Conn = Pick<PoolConnection, 'query' | 'execute'>;

/** The customer golden record (crm_master_business_partners): one row per company, shared by its applications. */
@Injectable()
export class BusinessPartnersRepository {
  constructor(
    private readonly db: CrmDatabase,
    private readonly ids: MasterIdLookup,
    private readonly companies: CompanyRecordMapper,
  ) {}

  /**
   * The customer directory with the date of each customer's first application. A customer is visible with
   * CRM_CUSTOMER_VIEW_ALL or CRM_APPLICATION_VIEW_ALL, to the user who created it, or when the actor can see at least one of
   * its applications (the same rule as every application screen: visibleApplicationSql).
   */
  async list(actor?: Actor | null) {
    const canViewAll = !actor || actor.authorities?.includes('CRM_CUSTOMER_VIEW_ALL') || actorHasApplicationAdminView(actor);
    const uid = Number.isInteger(actor?.portalUserId) && Number(actor?.portalUserId) > 0 ? Number(actor!.portalUserId) : null;
    const rule = canViewAll ? null : visibleApplicationSql(actor, 'v');
    const whereClause = canViewAll
      ? 'b.deleted_at IS NULL'
      : `b.deleted_at IS NULL AND (${uid !== null ? 'b.created_by = ? OR ' : ''}EXISTS (SELECT 1 FROM ${CRM.applications} v WHERE v.business_partner_id = b.id AND v.deleted_at IS NULL AND ${rule!.sql}))`;
    const params = canViewAll ? [] : [...(uid !== null ? [uid] : []), ...rule!.params];
    const [rows] = await this.db.pool.query<any[]>(
      `SELECT b.id,b.customer_no,b.company_name,b.business_category_id,
              COALESCE(b.branch_id,MAX(a.branch_id)) AS branch_id,
              b.nib,b.nib_date,b.npwp,
              b.created_at,b.updated_at,MIN(a.application_date) AS first_application_date
       FROM ${CRM.masterBusinessPartners} b
       LEFT JOIN ${CRM.applications} a ON a.business_partner_id=b.id AND a.deleted_at IS NULL
       WHERE ${whereClause}
       GROUP BY b.id ORDER BY b.company_name`,
      params,
    );
    const [categories, branches] = await Promise.all([
      this.ids.codes('businessCategory'),
      this.ids.codes('branch'),
    ]);
    return rows.map(r => ({
      id: r.id,
      customerNo: r.customer_no ?? null,
      companyName: r.company_name,
      companyType: categories.get(r.business_category_id) ?? null,
      branchCode: branches.get(r.branch_id) ?? null,
      nib: r.nib,
      nibDate: r.nib_date,
      npwp: r.npwp,
      createdAt: r.created_at,
      updatedAt: r.updated_at,
      firstApplicationDate: r.first_application_date,
    }));
  }

  /** One customer in the API shape ({customer, profile}), or null. */
  async get(id: string) {
    const [rows] = await this.db.pool.execute<any[]>(
      `SELECT * FROM ${CRM.masterBusinessPartners} WHERE id=? AND deleted_at IS NULL`,
      [id],
    );
    if (!rows.length) return null;
    const {customer, profile} = await this.companies.fields(rows[0], 'email');
    return {
      id: rows[0].id,
      customer: {...customer, id: rows[0].id},
      profile: {...profile, branchCode: await this.ids.codeOf('branch', rows[0].branch_id)},
    };
  }

  /**
   * Creates a customer from the "new debtor" form, or returns the existing one with the same NPWP (the design keeps
   * NPWP unique through the backend). Registration numbers may still be blank on a draft.
   */
  async create(input: Record<string, any>, by: UserId) {
    const companyName = clean(input.companyName);
    if (!companyName) throw new Problem(422, 'Company name is required');
    const nib = clean(input.nib) as string | null;
    const npwp = clean(String(input.npwp ?? '').replace(/\D/g, '')) as string | null;
    // how many digits the NIB and NPWP have is a business rule of their fields, checked by the controller before this
    // The table has no unique key on the NPWP, so two requests with the same NPWP are serialised by a named lock.
    return npwp ? this.db.withNamedLock(`crm_customer_npwp_${npwp}`, () => this.createUnlocked(companyName as string, nib, npwp, input, by), 'This NPWP is being saved by another request. Try again.') : this.createUnlocked(companyName as string, nib, npwp, input, by);
  }

  private async createUnlocked(companyName: string, nib: string | null, npwp: string | null, input: Record<string, any>, by: UserId) {
    if (npwp) {
      const [existing] = await this.db.pool.execute<any[]>(
        `SELECT id FROM ${CRM.masterBusinessPartners} WHERE npwp=? AND deleted_at IS NULL LIMIT 1`,
        [npwp],
      );
      if (existing.length) {
        await this.giveNumber(existing[0].id);
        return this.get(existing[0].id);
      }
    }
    const id = crypto.randomUUID();
    const categoryId = await this.ids.idOf('businessCategory', input.companyType);
    // the name check and the insert hold the lock a new application holds too, so two requests never both pass the check
    await this.db.withNamedLock(
      APPLICATION_NUMBER_LOCK,
      async conn => {
        await this.assertNameFree(conn, companyName);
        await conn.query(
          `INSERT INTO ${CRM.masterBusinessPartners}
             (id,company_name,business_category_id,nib,npwp,created_by)
           VALUES (?,?,?,?,?,?)`,
          [id, companyName, categoryId, nib, npwp, by],
        );
        await this.customerNo(conn, id);
      },
      'Another customer is being saved. Try again.',
    );
    return this.get(id);
  }

  /** A new customer may not take the name of a registered one (companyNameKey: case, spaces, dots, commas, Tbk / Persero ignored; user, 21/12). The caller holds APPLICATION_NUMBER_LOCK. */
  async assertNameFree(conn: Conn, companyName: string) {
    const key = companyNameKey(companyName);
    const [rows] = await conn.query<any[]>(`SELECT company_name FROM ${CRM.masterBusinessPartners} WHERE deleted_at IS NULL`);
    if (rows.some(r => companyNameKey(r.company_name) === key))
      throw new Problem(422, 'Already registered. Use the existing customer to continue.');
  }

  /** A customer gets its number when it is made, also before it has an application (user, 17/12). Under the lock of the application number, so two never share one. */
  private giveNumber(id: string) {
    return this.db.withNamedLock(APPLICATION_NUMBER_LOCK, conn => this.customerNo(conn, id), 'Another customer is being numbered. Try again.');
  }

  /** The customer number (the 3 digits of an application number): 1 for the first customer, +1 for every next one; given when the customer is made, kept once given. The caller holds the number lock. */
  async customerNo(conn: Conn, id: string): Promise<number> {
    const [[row]] = await conn.query<any[]>(`SELECT customer_no FROM ${CRM.masterBusinessPartners} WHERE id=?`, [id]);
    if (row?.customer_no) return Number(row.customer_no);
    const [[max]] = await conn.query<any[]>(`SELECT COALESCE(MAX(customer_no),0) AS n FROM ${CRM.masterBusinessPartners}`);
    const next = Number(max.n) + 1;
    await conn.query(`UPDATE ${CRM.masterBusinessPartners} SET customer_no=? WHERE id=?`, [next, id]);
    return next;
  }

  /** Keeps the golden record in step with an application's customer and profile data. */
  async saveFromApplication(
    conn: Conn,
    id: string,
    customer: Record<string, any>,
    profile: Record<string, any>,
    by: UserId,
  ) {
    const values: Record<string, any> = {
      ...(await this.companies.columns(customer, profile, conn, 'email')),
      branch_id: await this.ids.idOf('branch', profile.branchCode, conn),
    };
    if (!values.company_name) throw new Problem(422, 'Company name is required');
    // The backend builds the code from the company name (kept once it exists)
    const [stored] = await conn.query<any[]>(`SELECT code FROM ${CRM.masterBusinessPartners} WHERE id=?`, [id]);
    if (!stored[0]?.code)
      values.code = await uniqueCode(values.company_name, async c => (await conn.query<any[]>(`SELECT 1 FROM ${CRM.masterBusinessPartners} WHERE code=? AND id<>?`, [c, id]))[0].length > 0);
    return upsertRow(conn, CRM.masterBusinessPartners, id, values, by);
  }
}
