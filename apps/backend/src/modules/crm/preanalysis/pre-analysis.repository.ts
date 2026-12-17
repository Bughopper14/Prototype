import crypto from 'node:crypto';
import {Injectable} from '@nestjs/common';
import type {PoolConnection} from 'mysql2/promise';
import {CrmDatabase} from '../../../core/db/crm-database';
import {CRM} from '../../../core/db/crm-tables';
import {Problem, ensure} from '../../../core/domain';
import {userName} from '../../../core/db/user-names';
import {type UserId} from '../../../core/db/user-id';
import {BUSINESS_TIME_ZONE} from '../applications/constants';
import {insert} from '../fap/freeze-helpers';
import {readDerived, readMasters, readRows} from './store/form-reader';
import {fapValues, followFap} from './store/follow-fap';
import {fromRows, roleKey, type PaRows, type PaWrite} from './store/form-mapping';

type Conn = Pick<PoolConnection, 'execute' | 'query'>;

export type StoredPreAnalysis = {
  data: any;
  /** Time of the last change (ISO, milliseconds): the screen sends it back to show which version it edited. */
  version: string;
  changedBy: UserId;
  /** False when only auto-created on first GET (updated_by is still NULL). */
  hasUserSave: boolean;
  /** Submitted or approved: the form cannot be changed. */
  locked: boolean;
  /** The stored rows, to compare a new form with them or to freeze them. */
  rows: PaRows;
};

const DUPLICATE_ENTRY = 1062;

/** The Pre-Analysis form of an application, stored in the crm_preanalysis_* tables (one header row, and a table per list). */
@Injectable()
export class PreAnalysisRepository {
  constructor(private readonly db: CrmDatabase) {}

  async load(applicationId: string): Promise<StoredPreAnalysis | null> {
    const stored = await readRows(this.db.pool, applicationId);
    if (!stored) return null;
    const [masters, derived] = await Promise.all([readMasters(this.db.pool), readDerived(this.db.pool, applicationId)]);
    return {
      data: fromRows(stored.rows, masters, derived),
      version: stored.version,
      changedBy: stored.changedBy,
      hasUserSave: stored.hasUserSave,
      locked: stored.locked,
      rows: stored.rows,
    };
  }

  /** The master id of a code or (for a form made before the masters existed) a name; a value that is neither is refused. */
  private async masterId(conn: Conn, table: string, value: string, what: string): Promise<string | null> {
    if (!value) return null;
    const [rows] = await conn.query<any[]>(`SELECT id FROM ${table} WHERE code=? OR LOWER(name)=LOWER(?) ORDER BY (code=?) DESC LIMIT 1`, [value, value, value]);
    ensure(rows.length, `Unknown ${what} "${value}".`, 422);
    return rows[0].id;
  }

  /**
   * Stores the form and returns its new version. When `expectedVersion` is given (the version the screen loaded), a form that someone else
   * changed since is refused (409), so two people editing at the same time never overwrite each other silently. The user's own earlier saves
   * (also from another tab) never count as a conflict. `auto` is the form made when it is opened for the first time: it has no user save yet.
   */
  async save(applicationId: string, write: PaWrite, by: UserId, expectedVersion?: string | null, auto = false) {
    try {
      return await this.db.transaction(async conn => {
        const [rows] = await conn.query<any[]>(
          `SELECT id,is_preanalysis_form_locked AS locked,COALESCE(updated_at,created_at) AS version,COALESCE(updated_by,created_by) AS changed_by FROM ${CRM.preanalysisForms} WHERE application_id=? FOR UPDATE`,
          [applicationId],
        );
        const current = rows[0];
        // the lock is read under the row lock: a submit that came after the caller's own check still stops this save
        if (current) ensure(!current.locked, 'The Pre-Analysis is submitted or approved and cannot be changed.', 409, undefined, 'LOCKED');
        if (current && expectedVersion) {
          const seen = new Date(expectedVersion).getTime();
          ensure(Number.isFinite(seen), 'The Pre-Analysis version is not valid.', 422);
          const time = new Date(current.version).toLocaleTimeString('en-GB', {hour: '2-digit', minute: '2-digit', timeZone: BUSINESS_TIME_ZONE});
          if (seen !== new Date(current.version).getTime() && Number(current.changed_by) !== by) {
            const other = (await userName(current.changed_by, conn)) || 'another user';
            throw new Problem(
              409,
              `This Pre-Analysis was changed by ${other} at ${time}. Your changes are not saved; copy what you need, then reload the page to see the latest data.`,
              [],
              undefined,
              'STALE_DATA',
            );
          }
        }

        const header: Record<string, unknown> = {...write.header};
        header.project_status_id = await this.masterId(conn, CRM.masterPreanalysisProjectStatuses, write.projectStatus, 'project status');
        header.recommendation_id = await this.masterId(conn, CRM.masterPreanalysisRecommendations, write.recommendation, 'recommendation');
        let formId: string;
        if (current) {
          formId = current.id;
          const cols = Object.keys(header);
          await conn.execute(`UPDATE ${CRM.preanalysisForms} SET ${cols.map(c => `${c}=?`).join(',')},updated_by=?,updated_at=CURRENT_TIMESTAMP(3) WHERE id=?`, [
            ...cols.map(c => (header[c] === undefined ? null : (header[c] as any))),
            by,
            formId,
          ]);
        } else {
          formId = crypto.randomUUID();
          await insert(conn, CRM.preanalysisForms, {id: formId, application_id: applicationId, ...header, created_by: by, updated_by: auto ? null : by});
        }
        await this.replaceLists(conn, applicationId, write, by);

        const [after] = await conn.query<any[]>(`SELECT COALESCE(updated_at,created_at) AS version FROM ${CRM.preanalysisForms} WHERE id=?`, [formId]);
        return new Date(after[0].version).toISOString();
      });
    } catch (e: any) {
      if (e?.errno === DUPLICATE_ENTRY && String(e.sqlMessage || '').includes('uk_prean_number'))
        throw new Problem(409, 'This Pre-Analysis number is already used by another application.', [], undefined, 'DUPLICATE');
      throw e;
    }
  }

  /** Every list of the form is replaced as a whole: the form has no row ids, and the history of a form is in its frozen copies. */
  private async replaceLists(conn: Conn, applicationId: string, write: PaWrite, by: UserId) {
    for (const table of [
      CRM.preanalysisLenderExposures, CRM.preanalysisProjects, CRM.preanalysisProjectGroups,
      CRM.preanalysisSlikReviews, CRM.preanalysisUbos, CRM.preanalysisMilestones, CRM.preanalysisUnitCompositions,
      CRM.preanalysisSuggestions, CRM.preanalysisCompetitors, CRM.preanalysisSignatories, CRM.preanalysisInvestmentChoices,
    ])
      await conn.execute(`DELETE FROM ${table} WHERE application_id=?`, [applicationId]);
    const base = {application_id: applicationId, created_by: by};

    for (const option of write.investment) {
      const id = await this.masterId(conn, CRM.masterPreanalysisInvestmentOptions, option.option, 'investment plan option');
      await insert(conn, CRM.preanalysisInvestmentChoices, {id: crypto.randomUUID(), ...base, option_id: id, is_selected: 1, remarks: option.remarks});
    }
    for (const [index, g] of write.groups.entries()) {
      const groupId = crypto.randomUUID();
      await insert(conn, CRM.preanalysisProjectGroups, {id: groupId, ...base, project_kind: g.kind, row_position: index, head_name: g.head});
      for (const [position, p] of g.projects.entries())
        await insert(conn, CRM.preanalysisProjects, {id: crypto.randomUUID(), ...base, group_id: groupId, row_position: position, project_name: p.name, location: p.location, scope: p.scope, start_month: p.startMonth, start_year: p.startYear});
    }
    for (const [index, u] of write.ubos.entries())
      await insert(conn, CRM.preanalysisUbos, {id: crypto.randomUUID(), ...base, row_position: index, name: u.name, date_of_birth: u.dateOfBirth});
    for (const [index, m] of write.milestones.entries())
      await insert(conn, CRM.preanalysisMilestones, {id: crypto.randomUUID(), ...base, row_position: index, year: m.year, milestone: m.milestone});
    for (const [index, u] of write.units.entries())
      await insert(conn, CRM.preanalysisUnitCompositions, {id: crypto.randomUUID(), ...base, row_position: index, asset_category: u.category, brand: u.brand, qty: u.qty});
    const lender = async (l: PaWrite['applicantLenders'][number], position: number, reviewId: string | null) =>
      insert(conn, CRM.preanalysisLenderExposures, {id: crypto.randomUUID(), ...base, slik_review_id: reviewId, row_position: position, lender: l.lender, plafond: l.plafond, rate: l.rate});
    for (const [index, r] of write.slik.entries()) {
      const reviewId = crypto.randomUUID();
      await insert(conn, CRM.preanalysisSlikReviews, {
        id: reviewId, ...base, entity_name: r.name, entity_key: r.key.slice(0, 100), row_position: index,
        has_record: r.hasRecord, no_record_remarks: r.noRecordRemarks, pefindo_terms: r.terms, pefindo_notes: r.notes,
      });
      for (const [position, l] of r.lenders.entries()) await lender(l, position, reviewId);
    }
    for (const [position, l] of write.applicantLenders.entries()) await lender(l, position, null);
    for (const [index, s] of write.suggestions.entries())
      await insert(conn, CRM.preanalysisSuggestions, {id: crypto.randomUUID(), ...base, row_position: index, suggestion: s});
    for (const [index, c] of write.competitors.entries())
      await insert(conn, CRM.preanalysisCompetitors, {id: crypto.randomUUID(), ...base, row_position: index, finco: c.finco, rate: c.rate, purpose: c.purpose});

    // the role of a signatory is a master role when its text is one (Propose by / Reviewed by / Approved by); any other header is kept as typed
    const [roles] = await conn.query<any[]>(`SELECT id,name FROM ${CRM.masterPreanalysisSignatoryRoles}`);
    const roleId = new Map<string, string>(roles.map(r => [roleKey(r.name), r.id]));
    for (const [index, s] of write.signatories.entries())
      await insert(conn, CRM.preanalysisSignatories, {
        id: crypto.randomUUID(), ...base, role_id: roleId.get(roleKey(s.roleLabel)) ?? null, role_label: s.roleLabel, row_position: index,
        name: s.name, position: s.position, signature_date: s.signatureDate,
      });
  }

  /**
   * Takes over what a save of the FAP changed (followFap) in the stored form, unless it is submitted or approved. It is not a save of the form by
   * its user: updated_by stays (empty = nobody saved it yet) and so does the version, so a screen that has the form open can still save.
   */
  async followFap(applicationId: string, before: any, after: any): Promise<boolean> {
    const [was, now] = await Promise.all([this.withNames(before), this.withNames(after)]);
    return this.db.transaction(async conn => {
      const [rows] = await conn.query<any[]>(`SELECT * FROM ${CRM.preanalysisForms} WHERE application_id=? AND is_preanalysis_form_locked=0 FOR UPDATE`, [applicationId]);
      if (!rows[0]) return false;
      const changes = followFap(rows[0], rows[0].updated_by !== null, fapValues(was), fapValues(now));
      const cols = Object.keys(changes);
      if (!cols.length) return false;
      await conn.execute(`UPDATE ${CRM.preanalysisForms} SET ${cols.map(c => `${c}=?`).join(',')},updated_at=updated_at WHERE id=?`, [...cols.map(c => changes[c] as any), rows[0].id]);
      return true;
    });
  }

  /** The application with the names the form shows (area, PIC position) instead of the ids / codes it stores. */
  async withNames(app: any) {
    const names = await this.names([app.province, app.city, app.pic?.position]);
    const name = (v: unknown) => (typeof v === 'string' ? (names.get(v) ?? v) : v);
    return {
      ...app,
      province: name(app.province),
      city: name(app.city),
      pic: app.pic && {...app.pic, position: name(app.pic.position)},
    };
  }

  /** Puts the company name in a form that was created without one. It is not the user's own save: updated_by stays as it is. Returns whether it changed. */
  async fillCustomerName(applicationId: string, name: string): Promise<boolean> {
    const [result] = await this.db.pool.execute<any>(
      `UPDATE ${CRM.preanalysisForms} SET customer_project_name=? WHERE application_id=? AND (customer_project_name IS NULL OR customer_project_name='')`,
      [name, applicationId],
    );
    return Number(result.affectedRows) > 0;
  }

  /**
   * Sets the Pre-Analysis number of a form (made on request, under the caller's named lock). A form that got a number meanwhile keeps it:
   * the number stored is returned (the given one when it was set now).
   */
  async setNumber(applicationId: string, number: string, by: UserId): Promise<string> {
    try {
      const [result] = await this.db.pool.execute<any>(
        `UPDATE ${CRM.preanalysisForms} SET pre_analysis_number=?,updated_by=?,updated_at=CURRENT_TIMESTAMP(3) WHERE application_id=? AND (pre_analysis_number IS NULL OR pre_analysis_number='')`,
        [number, by, applicationId],
      );
      if (Number(result.affectedRows) > 0) return number;
      const [rows] = await this.db.pool.query<any[]>(`SELECT pre_analysis_number FROM ${CRM.preanalysisForms} WHERE application_id=?`, [applicationId]);
      return rows[0]?.pre_analysis_number ? String(rows[0].pre_analysis_number) : number;
    } catch (e: any) {
      if (e?.errno === DUPLICATE_ENTRY) throw new Problem(409, 'This Pre-Analysis number is already used by another application.', [], undefined, 'DUPLICATE');
      throw e;
    }
  }

  /** Names of provinces and cities (by id) and PIC positions (by code): the application stores ids and codes. */
  private async names(values: unknown[]): Promise<Map<string, string>> {
    const wanted = [...new Set(values.filter((x): x is string => typeof x === 'string' && x !== ''))];
    if (!wanted.length) return new Map();
    const [rows] = await this.db.pool.query<any[]>(
      `SELECT id AS k,name FROM ${CRM.masterProvinces} WHERE id IN (?)
       UNION ALL SELECT id,name FROM ${CRM.masterCities} WHERE id IN (?)
       UNION ALL SELECT code,name FROM ${CRM.masterPicPositions} WHERE code IN (?)`,
      [wanted, wanted, wanted],
    );
    return new Map(rows.map(r => [r.k as string, r.name as string]));
  }

  /** Every Pre-Analysis number in use. */
  async numbers(): Promise<string[]> {
    const [rows] = await this.db.pool.query<any[]>(`SELECT pre_analysis_number FROM ${CRM.preanalysisForms} WHERE pre_analysis_number IS NOT NULL`);
    return rows.map(r => String(r.pre_analysis_number));
  }
}
