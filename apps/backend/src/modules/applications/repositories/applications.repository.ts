import crypto from 'node:crypto';
import {Injectable} from '@nestjs/common';
import type {PoolConnection} from 'mysql2/promise';
import {CrmDatabase} from '../../../core/db/crm-database';
import {CRM} from '../../../core/db/crm-tables';
import {USER_TABLES} from '../../../core/db/user-tables';

type Conn = Pick<PoolConnection, 'query' | 'execute'>;
export type Actor = {id?: string; portalUserId?: number; name?: string; username?: string; role?: string};

const ROMAN_MONTHS = ['I', 'II', 'III', 'IV', 'V', 'VI', 'VII', 'VIII', 'IX', 'X', 'XI', 'XII'];
const actorName = (actor: Actor) => actor.name || actor.username || 'System';

/**
 * Application header (crm_applications) and its progress: one stage_progress row per stage (locked / submitted / completed).
 * What an application waits for comes from its approval rounds (modules/approvals), not from a status.
 */
@Injectable()
export class ApplicationsRepository {
  constructor(private readonly db: CrmDatabase) {}

  get pool() {
    return this.db.pool;
  }

  /** Next registration number NNN/AF/<roman month>/<year>; the caller holds the per-year lock. */
  async nextFapNumber(conn: Conn, today: string) {
    const year = today.slice(0, 4);
    const [rows] = await conn.execute<any[]>(
      `SELECT COALESCE(MAX(CAST(SUBSTRING_INDEX(fap_registration_number,'/',1) AS UNSIGNED)),0) AS n
       FROM ${CRM.fapApplicationProfiles} WHERE fap_registration_number LIKE ?`,
      [`%/AF/%/${year}`],
    );
    return `${String(Number(rows[0].n) + 1).padStart(3, '0')}/AF/${ROMAN_MONTHS[Number(today.slice(5, 7)) - 1]}/${year}`;
  }

  /** Next application number A-CCC-YY-NNNNN: CCC is the customer number, YY is the year of today, NNNNN the running number (+1 for every new application, never reset). The caller holds the lock. */
  async nextApplicationNumber(conn: Conn, today: string, customerNo: number) {
    const [rows] = await conn.execute<any[]>(
      `SELECT COALESCE(MAX(CAST(SUBSTRING_INDEX(application_number,'-',-1) AS UNSIGNED)),0) AS n FROM ${CRM.applications} WHERE application_number IS NOT NULL`,
    );
    return `A-${String(customerNo).padStart(3, '0')}-${today.slice(2, 4)}-${String(Number(rows[0].n) + 1).padStart(5, '0')}`;
  }

  /** The id (uuid) of the application with this number, or null. */
  async idOfNumber(number: string) {
    const [rows] = await this.db.pool.execute<any[]>(`SELECT id FROM ${CRM.applications} WHERE application_number=? AND deleted_at IS NULL`, [number]);
    return (rows[0]?.id as string) || null;
  }

  /** Sets the FAP number (stored on the FAP profile of the application); returns false when it already has one. */
  async setFapNumber(conn: Conn, id: string, fapNumber: string, actor: Actor) {
    const [res] = await conn.execute<any>(
      `UPDATE ${CRM.fapApplicationProfiles} SET fap_registration_number=?,updated_by=? WHERE application_id=? AND fap_registration_number IS NULL`,
      [fapNumber, actorName(actor), id],
    );
    return Number(res.affectedRows) === 1;
  }

  async insert(
    conn: Conn,
    app: {
      id: string;
      applicationNumber: string;
      applicationDate: string;
      customerId: string;
      customerCategory: 'NEW' | 'EXISTING';
      branchId: string | null;
      workflowFreezeId: string;
      mktPicId?: number | null;
    },
    actor: Actor,
  ) {
    await conn.execute(
      `INSERT INTO ${CRM.applications}
         (id,application_number,application_date,business_partner_id,customer_category,branch_id,
          workflow_freeze_id,mkt_pic_id,created_by)
       VALUES (?,?,?,?,?,?,?,?,?)`,
      [
        app.id,
        app.applicationNumber,
        app.applicationDate,
        app.customerId,
        app.customerCategory,
        app.branchId,
        app.workflowFreezeId,
        app.mktPicId ?? null,
        actor.username || null,
      ],
    );
  }

  async get(id: string, conn: Conn = this.db.pool, forUpdate = false) {
    const [rows] = await conn.execute<any[]>(
      `SELECT a.*,
              u_pic.full_name AS mkt_pic_name, u_pic.username AS mkt_pic_username,
              p.fap_registration_number,p.is_fap_doc_uploaded,p.is_fap_form_locked,p.latest_freeze_version FROM ${CRM.applications} a
       LEFT JOIN ${CRM.fapApplicationProfiles} p ON p.application_id=a.id
       LEFT JOIN ${USER_TABLES.users} u_pic ON u_pic.id = a.mkt_pic_id
       WHERE a.id=? AND a.deleted_at IS NULL${forUpdate ? ' FOR UPDATE' : ''}`,
      [id],
    );
    return rows[0] || null;
  }

  async list() {
    const [rows] = await this.db.pool.query<any[]>(
      `SELECT a.*,
              u_pic.full_name AS mkt_pic_name, u_pic.username AS mkt_pic_username,
              p.fap_registration_number,p.is_fap_doc_uploaded,p.is_fap_form_locked,p.latest_freeze_version,p.updated_by AS profile_updated_by,p.company_name,p.business_category_id,p.nib,p.nib_date,p.npwp,p.establishment_act_no,
              p.establishment_date,p.company_full_address,p.company_address,p.city_id,p.province_id,p.postal_code_id,p.experience_years,
              p.experience_months,p.phone_fax,p.company_email,p.website,p.main_business,p.premise_status_id,
              p.repayment_source,p.latest_deed_no,p.latest_deed_date,p.industry_segment_id,p.business_role_id,
              p.asset_he_liugong,p.asset_truck_liugong,p.asset_he_non_liugong,p.asset_truck_non_liugong
       FROM ${CRM.applications} a
       LEFT JOIN ${CRM.fapApplicationProfiles} p ON p.application_id=a.id
       LEFT JOIN ${USER_TABLES.users} u_pic ON u_pic.id = a.mkt_pic_id
       WHERE a.deleted_at IS NULL ORDER BY a.created_at DESC`,
    );
    return rows;
  }

  async update(conn: Conn, id: string, values: Record<string, any>, by: string | null) {
    const keys = Object.keys(values);
    if (!keys.length) return;
    await conn.execute(
      `UPDATE ${CRM.applications} SET ${keys.map(k => `\`${k}\`=?`).join(',')},updated_by=? WHERE id=?`,
      [...Object.values(values), by, id],
    );
  }

  /** Updates FAP-only values (is_fap_form_locked, ...) that live on the FAP profile of the application. */
  async updateFap(conn: Conn, applicationId: string, values: Record<string, any>, by: string | null) {
    const keys = Object.keys(values);
    if (!keys.length) return;
    await conn.execute(
      `UPDATE ${CRM.fapApplicationProfiles} SET ${keys.map(k => `\`${k}\`=?`).join(',')},updated_by=? WHERE application_id=?`,
      [...Object.values(values), by, applicationId],
    );
  }

  /** Marks the application as changed (updated_at) without changing data. */
  async touch(conn: Conn, id: string, by: string | null) {
    await conn.execute(`UPDATE ${CRM.applications} SET updated_at=CURRENT_TIMESTAMP(3),updated_by=? WHERE id=?`, [
      by,
      id,
    ]);
  }

  async stageProgress(id: string, conn: Conn = this.db.pool) {
    const [rows] = await conn.execute<any[]>(
      `SELECT * FROM ${CRM.applicationStageProgress} WHERE application_id=?`,
      [id],
    );
    return rows;
  }

  /** Creates or updates the progress row of one stage. `isLocked` and the two stamps are only written when given. */
  async saveStageProgress(
    conn: Conn,
    applicationId: string,
    stageCode: string,
    values: {isLocked?: boolean; submitted?: boolean; completed?: boolean; clearSubmitted?: boolean; clearCompleted?: boolean; touch?: boolean},
    actor: Actor,
  ) {
    const [rows] = await conn.execute<any[]>(
      `SELECT id FROM ${CRM.applicationStageProgress} WHERE application_id=? AND stage_code=? FOR UPDATE`,
      [applicationId, stageCode],
    );
    const actorName = actor.username || null;
    const touchedBy = values.touch || values.submitted || values.isLocked || values.completed ? (actorName || 'system') : null;
    if (!rows.length) {
      await conn.execute(
        `INSERT INTO ${CRM.applicationStageProgress}
           (id,application_id,workflow_freeze_id,stage_code,is_locked,submitted_at,completed_at,created_by,updated_by)
         SELECT ?,?,a.workflow_freeze_id,s.code,?,${values.submitted ? 'CURRENT_TIMESTAMP(3)' : 'NULL'},
                ${values.completed ? 'CURRENT_TIMESTAMP(3)' : 'NULL'},?,?
         FROM ${CRM.frozenWorkflowStages} s JOIN ${CRM.applications} a ON a.workflow_freeze_id=s.workflow_freeze_id AND a.id=? WHERE s.code=?`,
        [crypto.randomUUID(), applicationId, values.isLocked ? 1 : 0, actorName, touchedBy, applicationId, stageCode],
      );
      return;
    }
    const sets: string[] = [];
    if (values.isLocked !== undefined) sets.push(`is_locked=${values.isLocked ? 1 : 0}`);
    if (values.submitted) sets.push('submitted_at=CURRENT_TIMESTAMP(3)');
    if (values.clearSubmitted) sets.push('submitted_at=NULL');
    if (values.completed) sets.push('completed_at=CURRENT_TIMESTAMP(3)');
    if (values.clearCompleted) sets.push('completed_at=NULL');
    await conn.execute(`UPDATE ${CRM.applicationStageProgress} SET ${[...sets, 'updated_by=?'].join(',')} WHERE id=?`, [actorName || 'system', rows[0].id]);
  }

  /**
   * The approval result of a stage (crm_application_stage_progress.approval_status ...). Written next to the decision, in its transaction.
   * `NOT_STARTED` clears the result; IN_APPROVAL keeps no decider.
   */
  async setStageApproval(conn: Conn, applicationId: string, stageCode: string, status: 'NOT_STARTED' | 'IN_APPROVAL' | 'REJECTED' | 'APPROVED', by: string | null, remarks: string | null = null) {
    const decided = status === 'REJECTED' || status === 'APPROVED';
    await conn.execute(
      `UPDATE ${CRM.applicationStageProgress}
       SET approval_status=?,approval_remarks=?,decided_by=?,decided_at=${decided ? 'CURRENT_TIMESTAMP(3)' : 'NULL'},updated_by=? WHERE application_id=? AND stage_code=?`,
      [status, decided ? remarks : null, decided ? by : null, by, applicationId, stageCode],
    );
  }

  /** The approval result of a group (crm_application_group_progress): the row is made when the group is first touched. */
  async setGroupApproval(conn: Conn, applicationId: string, workflowFreezeId: string, groupCode: string, status: 'NOT_STARTED' | 'IN_APPROVAL' | 'REJECTED' | 'APPROVED', by: string | null, remarks: string | null = null) {
    const decided = status === 'REJECTED' || status === 'APPROVED';
    await conn.execute(
      `INSERT INTO ${CRM.applicationGroupProgress} (id,application_id,workflow_freeze_id,group_code,approval_status,approval_remarks,decided_by,decided_at,created_by)
       VALUES (?,?,?,?,?,?,?,${decided ? 'CURRENT_TIMESTAMP(3)' : 'NULL'},?)
       ON DUPLICATE KEY UPDATE approval_status=VALUES(approval_status),approval_remarks=VALUES(approval_remarks),decided_by=VALUES(decided_by),decided_at=VALUES(decided_at),updated_by=VALUES(created_by)`,
      [crypto.randomUUID(), applicationId, workflowFreezeId, groupCode, status, decided ? remarks : null, decided ? by : null, by],
    );
  }
}
