import crypto from 'node:crypto';
import {Injectable} from '@nestjs/common';
import type {PoolConnection} from 'mysql2/promise';
import {CrmDatabase} from '../../../core/db/crm-database';
import {Problem} from '../../../core/domain';
import {uniqueCode} from '../../../core/domain/code';
import {CRM} from '../../../core/db/crm-tables';
import {clean, CompanyRecordMapper, upsertRow} from '../applications/repositories/company-record';
import {MasterIdLookup} from '../applications/repositories/master-ids';
import {type UserId} from '../../../core/db/user-id';
import type {Actor} from '../../../core/http/session-port';
import {filterVisibleApplications} from '../applications/application-visibility';

type Conn = Pick<PoolConnection, 'query' | 'execute'>;

/** The customer golden record (crm_master_business_partners): one row per company, shared by its applications. */
@Injectable()
export class BusinessPartnersRepository {
  constructor(
    private readonly db: CrmDatabase,
    private readonly ids: MasterIdLookup,
    private readonly companies: CompanyRecordMapper,
  ) {}

  /** The customer directory with the date of each customer's first application (aligned with application visibility unless CRM_CUSTOMER_VIEW_ALL). */
  async list(actor?: Actor | null) {
    const canViewAll = !actor || Boolean(actor.authorities?.includes('CRM_CUSTOMER_VIEW_ALL'));
    const uid = Number.isInteger(actor?.portalUserId) && Number(actor?.portalUserId) > 0 ? Number(actor!.portalUserId) : null;
    const [rows] = await this.db.pool.query<any[]>(
      `SELECT b.id,b.customer_no,b.company_name,b.business_category_id,
              COALESCE(b.branch_id,MAX(a.branch_id)) AS branch_id,
              b.nib,b.nib_date,b.npwp,b.created_by,
              b.created_at,b.updated_at,MIN(a.application_date) AS first_application_date
       FROM ${CRM.masterBusinessPartners} b
       LEFT JOIN ${CRM.applications} a ON a.business_partner_id=b.id AND a.deleted_at IS NULL
       WHERE b.deleted_at IS NULL
       GROUP BY b.id ORDER BY b.company_name`,
    );
    let filteredRows = rows;
    if (!canViewAll) {
      const [appRows] = await this.db.pool.query<any[]>(
        `SELECT id,business_partner_id,workflow_freeze_id,created_by,mkt_pic_id
         FROM ${CRM.applications}
         WHERE deleted_at IS NULL AND business_partner_id IS NOT NULL`,
      );
      const visibleApps = await filterVisibleApplications(this.db.pool, actor, appRows, {
        viewAllAuthority: 'CRM_CUSTOMER_VIEW_ALL',
      });
      const visiblePartnerIds = new Set(visibleApps.map(a => String(a.business_partner_id)));
      filteredRows = rows.filter(
        r => (uid !== null && Number(r.created_by) === uid) || visiblePartnerIds.has(String(r.id)),
      );
    }
    const [categories, branches] = await Promise.all([
      this.ids.codes('businessCategory'),
      this.ids.codes('branch'),
    ]);
    return filteredRows.map(r => ({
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
    if (nib && !/^\d{13}$/.test(nib)) throw new Problem(422, 'NIB must contain 13 digits');
    if (npwp && !/^\d{15,16}$/.test(npwp)) throw new Problem(422, 'NPWP must contain 15 or 16 digits');
    // The table has no unique key on the NPWP, so two requests with the same NPWP are serialised by a named lock.
    return npwp ? this.db.withNamedLock(`crm_customer_npwp_${npwp}`, () => this.createUnlocked(companyName as string, nib, npwp, input, by), 'This NPWP is being saved by another request. Try again.') : this.createUnlocked(companyName as string, nib, npwp, input, by);
  }

  private async createUnlocked(companyName: string, nib: string | null, npwp: string | null, input: Record<string, any>, by: UserId) {
    if (npwp) {
      const [existing] = await this.db.pool.execute<any[]>(
        `SELECT id FROM ${CRM.masterBusinessPartners} WHERE npwp=? AND deleted_at IS NULL LIMIT 1`,
        [npwp],
      );
      if (existing.length) return this.get(existing[0].id);
    }
    const id = crypto.randomUUID();
    await this.db.pool.execute(
      `INSERT INTO ${CRM.masterBusinessPartners}
         (id,company_name,business_category_id,nib,npwp,created_by)
       VALUES (?,?,?,?,?,?)`,
      [
        id,
        companyName,
        await this.ids.idOf('businessCategory', input.companyType),
        nib,
        npwp,
        by,
      ],
    );
    return this.get(id);
  }

  /** The customer number (the 3 digits of an application number): 1 for the first customer, +1 for every next one; kept once given. The caller holds the number lock. */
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
