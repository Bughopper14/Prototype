import crypto from 'node:crypto';
import {Injectable} from '@nestjs/common';
import type {PoolConnection} from 'mysql2/promise';
import {ageFromDateOfBirth, FOREIGN_REGION_KEYS, FOREIGN_REGION_VALUE, type ErrorCode} from '@liugong/shared';
import {Problem} from '../../../../core/domain';
import {CrmDatabase} from '../../../../core/db/crm-database';
import {CRM} from '../../../../core/db/crm-tables';
import {clean} from '../../applications/repositories/company-record';
import {MasterIdLookup, type CodeMaster} from '../../applications/repositories/master-ids';
import {numOrNull, parseAmount} from '../../../../core/domain/normalize';
import {IDENTITY_FILE_PREFIX} from '../identity-documents/identity-documents.repository';
import {userNames} from '../../../../core/db/user-names';
import {DEED_FILE_FIELD, DEED_SECTION, fieldKeyOfCode, FORM_SECTION, storedDeedType} from '@liugong/shared';
import {type UserId} from '../../../../core/db/user-id';
import {cleanRichText} from '../../../../core/sanitize-html';

type Conn = Pick<PoolConnection, 'query' | 'execute'>;
const bad = (message: string, status = 422, code?: ErrorCode) => new Problem(status, message, [], undefined, code);

/** A deed is valid for five years from its date; after that it is INACTIVE. */
const DEED_VALID_YEARS = 5;

/** Stakeholder API field → column of crm_fap_legal_stakeholders. */
const STAKEHOLDER: {key: string; column: string; master?: CodeMaster; type?: 'enum' | 'number' | 'date'}[] = [
  {key: 'representativeType', column: 'representative_type_id', master: 'representativeType'},
  {key: 'positions', column: 'position_id', master: 'stakeholderPosition'},
  {key: 'designation', column: 'designation_id', master: 'designation'},
  {key: 'stakeholderType', column: 'stakeholder_type', type: 'enum'},
  {key: 'signatory', column: 'is_signatory', type: 'enum'},
  {key: 'idType', column: 'id_type', type: 'enum'},
  {key: 'idNumber', column: 'id_number'},
  {key: 'idNumberSecondary', column: 'id_number_secondary'},
  {key: 'title', column: 'title', type: 'enum'},
  {key: 'firstName', column: 'first_name'},
  {key: 'middleName', column: 'middle_name'},
  {key: 'lastName', column: 'last_name'},
  {key: 'placeOfBirth', column: 'place_of_birth'},
  {key: 'dateOfBirth', column: 'date_of_birth', type: 'date'},
  {key: 'maritalStatus', column: 'marital_status', type: 'enum'},
  {key: 'occupation', column: 'occupation'},
  {key: 'email', column: 'email'},
  {key: 'mobilePhone', column: 'mobile_phone'},
  {key: 'gender', column: 'gender', type: 'enum'},
  {key: 'sharePercentage', column: 'share_percentage', type: 'number'},
  {key: 'depositedCapital', column: 'deposited_capital', type: 'number'},
  {key: 'primaryCapital', column: 'primary_capital', type: 'number'},
  {key: 'citizenship', column: 'citizenship', type: 'enum'},
  {key: 'rt', column: 'rt'},
  {key: 'rw', column: 'rw'},
  {key: 'address', column: 'address'},
];
/** Address levels of a stakeholder (API field → column). */
const LOCATION = [
  ['province', 'province_id'],
  ['cityRegency', 'city_id'],
  ['district', 'district_id'],
  ['village', 'village_id'],
] as const;

/** A foreign stakeholder: citizenship FOREIGN, identified by a passport or a KITAS. */
const isForeignStakeholder = (s: any) =>
  String(s?.citizenship || '').toUpperCase() === 'FOREIGN' && ['PASSPORT_KITAS', 'PASSPORT', 'KITAS'].includes(String(s?.idType || s?.id_type || '').toUpperCase());

const num = numOrNull;
const enumValue = (v: any) => {
  const text = clean(v);
  return text === null ? null : String(text).toUpperCase();
};

/**
 * Deeds, their remark categories, stakeholders and review state of an application (crm_fap_legal_*). The API keeps the
 * shape of the legal editor: {deeds: [...], selectedDeedId}.
 */
@Injectable()
export class LegalRepository {
  constructor(
    private readonly db: CrmDatabase,
    private readonly ids: MasterIdLookup,
  ) {}

  /**
   * The enforceable deed and stakeholder fields marked mandatory by the application's workflow. A mandatory deed document makes the deed file
   * of every deed mandatory too (DEED_FILE_FIELD), whether or not the field itself is ticked.
   */
  async mandatoryLegalKeys(applicationId: string): Promise<{
    deedKeys: string[];
    stakeholderKeys: string[];
    deedLabels: Record<string, string>;
    stakeholderLabels: Record<string, string>;
  }> {
    const [rows] = await this.db.pool.query<any[]>(
      `SELECT DISTINCT ff.section_code, ff.code, ff.label
       FROM ${CRM.applications} a
       JOIN ${CRM.frozenWorkflowStageFields} sf ON sf.workflow_freeze_id=a.workflow_freeze_id AND sf.is_mandatory=1
       JOIN ${CRM.masterFormFields} ff ON ff.code=sf.form_field_code AND ff.is_enforceable=1 AND ff.section_code IN (?,?)
       WHERE a.id=?`,
      [DEED_SECTION, FORM_SECTION.FAP_STAKEHOLDERS, applicationId],
    );
    const deedKeys: string[] = [];
    const stakeholderKeys: string[] = [];
    const deedLabels: Record<string, string> = {};
    const stakeholderLabels: Record<string, string> = {};
    for (const r of rows) {
      const key = fieldKeyOfCode(r.code);
      if (r.section_code === DEED_SECTION) {
        deedKeys.push(key);
        if (r.label) deedLabels[key] = r.label;
      } else if (r.section_code === FORM_SECTION.FAP_STAKEHOLDERS) {
        stakeholderKeys.push(key);
        if (r.label) stakeholderLabels[key] = r.label;
      }
    }
    if (!deedKeys.includes(DEED_FILE_FIELD.key)) {
      const [documents] = await this.db.pool.query<any[]>(
        `SELECT 1 FROM ${CRM.applicationDocumentChecklists} c
         JOIN ${CRM.applications} a ON a.id=c.application_id
         LEFT JOIN ${CRM.applicationDocumentOverrides} o ON o.id=c.override_id
         LEFT JOIN ${CRM.frozenWorkflowStageDocuments} sd ON sd.workflow_freeze_id=a.workflow_freeze_id AND sd.stage_code=c.stage_code AND sd.document_code=c.document_code
         WHERE c.application_id=? AND c.document_code='DEED' AND COALESCE(o.is_mandatory,sd.is_mandatory,0)=1 LIMIT 1`,
        [applicationId],
      );
      if (documents.length) {
        deedKeys.push(DEED_FILE_FIELD.key);
        deedLabels[DEED_FILE_FIELD.key] = DEED_FILE_FIELD.label;
      }
    }
    return {deedKeys, stakeholderKeys, deedLabels, stakeholderLabels};
  }

  /** The deed fields the workflow of this application marks mandatory (in any stage), by field key. */
  async mandatoryDeedKeys(applicationId: string): Promise<string[]> {
    return (await this.mandatoryLegalKeys(applicationId)).deedKeys;
  }

  /* ---------- read ---------- */

  private async readStakeholder(row: any, files: any[]) {
    const out: Record<string, any> = {id: row.id, createdAt: row.created_at, updatedAt: row.updated_at};
    for (const f of STAKEHOLDER)
      out[f.key] = f.master
        ? await this.ids.codeOf(f.master, row[f.column])
        : f.type === 'number'
          ? num(row[f.column])
          : f.type === 'date'
            ? clean(row[f.column], 'date')
            : (row[f.column] ?? null);
    out.country = await this.ids.codeOf('country', row.country_id);
    for (const [key, column] of LOCATION) out[key] = row[column] ?? null;
    out.postalCode = await this.ids.postalCodeOf(row.postal_code_id);
    Object.assign(out, ageFromDateOfBirth(row.date_of_birth));
    // a foreign stakeholder (passport / KITAS) always has "Others" in every address field
    if (isForeignStakeholder(out)) for (const k of FOREIGN_REGION_KEYS) out[k] = FOREIGN_REGION_VALUE;
    out.name = [row.first_name, row.middle_name, row.last_name].filter(Boolean).join(' ');
    // The identity documents of the stakeholder, the newest file of each kind: the form shows them in its document pane.
    const own = files.filter(f => f.stakeholder_id === row.id);
    const newest = (prefixes: string[]) => own.filter(f => prefixes.some(p => String(f.file_name).startsWith(p))).at(-1);
    for (const [type, prefix] of Object.entries(IDENTITY_FILE_PREFIX)) {
      const file = newest([prefix]);
      if (!file) continue;
      out[`${type}Url`] = `/documents/${file.storage_path}`;
      out[`${type}FileName`] = file.file_name;
      out[`${type}Mime`] = file.mime_type;
    }
    const primary = newest([IDENTITY_FILE_PREFIX.ktp, IDENTITY_FILE_PREFIX.passport]);
    out.document_path = primary ? `documents/${primary.storage_path}` : '';
    out.file_name = primary?.file_name || '';
    out.fileUrl = primary ? `/documents/${primary.storage_path}` : null;
    return out;
  }

  async read(applicationId: string) {
    const [rows] = await this.db.pool.execute<any[]>(
      `SELECT * FROM ${CRM.fapLegalDeeds} WHERE application_id=? AND deleted_at IS NULL ORDER BY deed_date,created_at,id`,
      [applicationId],
    );
    const [categories] = await this.db.pool.execute<any[]>(
      `SELECT c.deed_id,m.code FROM ${CRM.fapLegalDeedRemarkCategories} c
       JOIN ${CRM.masterLegalRemarkCategories} m ON m.id=c.remark_category_id
       JOIN ${CRM.fapLegalDeeds} d ON d.id=c.deed_id WHERE d.application_id=? ORDER BY m.sort_order`,
      [applicationId],
    );
    const [stakeholders] = await this.db.pool.execute<any[]>(
      `SELECT s.* FROM ${CRM.fapLegalStakeholders} s WHERE s.application_id=? AND s.is_active=1 ORDER BY s.created_at,s.id`,
      [applicationId],
    );
    const [identityFiles] = await this.db.pool.execute<any[]>(
      `SELECT stakeholder_id,file_name,storage_path,mime_type FROM ${CRM.applicationDocumentFiles}
       WHERE application_id=? AND stakeholder_id IS NOT NULL AND deleted_at IS NULL AND is_active=1 ORDER BY uploaded_at,created_at`,
      [applicationId],
    );
    const deeds = [];
    const who = await userNames(rows.flatMap(r => [r.created_by, r.updated_by, r.decided_by]));
    for (const row of rows) {
      const codes = categories.filter(c => c.deed_id === row.id).map(c => c.code);
      const deedStakeholders = await Promise.all(
        stakeholders.filter(s => s.deed_id === row.id).map(s => this.readStakeholder(s, identityFiles)),
      );
      deeds.push({
        id: row.id,
        type: row.deed_type === 'ESTABLISHMENT' ? 'establishment' : 'amendment',
        deedNumber: row.deed_number,
        deedDate: clean(row.deed_date, 'date'),
        ministerialDecreeNumber: row.ministerial_decree_number,
        ministerialDecreeDate: clean(row.ministerial_decree_date, 'date'),
        documentId: row.document_file_id ?? null,
        remarkCategoryId: codes[0] ?? null,
        remarkCategoryIds: codes,
        remarks: row.remarks || '',
        parties: {representative: row.representative_note || ''},
        // follows the expiry date at the time of reading (the stored deed_status only changes when the deed is saved)
        status: row.valid_until ? (clean(row.valid_until, 'date') as string) >= new Date().toISOString().slice(0, 10) ? 'ACTIVE' : 'INACTIVE' : row.deed_status,
        expiryDate: clean(row.valid_until, 'date'),
        isLatestDeed: !!row.is_latest_deed,
        shareholders: deedStakeholders.filter(s => Number(s.sharePercentage) > 0).length,
        stakeholders: deedStakeholders,
        infoAdded: deedStakeholders.length > 0,
        createdByUserId: row.created_by ? Number(row.created_by) : null,
        createdAt: row.created_at,
        updatedAt: row.updated_at,
        ...this.approvalOf(row, who),
      });
    }
    return {
      deeds,
      selectedDeedId: rows.find(r => r.is_selected)?.id || deeds[0]?.id,
      // the time of the last change of any deed or stakeholder: a save made from an older view of the Legal tab is refused (see assertFresh)
      revision: (await this.lastChange(this.db.pool, applicationId)).at,
    };
  }

  /** When the deeds or stakeholders of an application last changed (ms; 0 when there are none) and who did it. */
  private async lastChange(conn: Conn, applicationId: string): Promise<{at: number; by: number | null}> {
    const [rows] = await conn.execute<any[]>(
      `SELECT t,u FROM (
         SELECT updated_at AS t,updated_by AS u FROM ${CRM.fapLegalDeeds} WHERE application_id=?
         UNION ALL
         SELECT updated_at,updated_by FROM ${CRM.fapLegalStakeholders} WHERE application_id=?
       ) x ORDER BY t DESC LIMIT 1`,
      [applicationId, applicationId],
    );
    return rows[0]?.t ? {at: new Date(rows[0].t).getTime(), by: rows[0].u === null ? null : Number(rows[0].u)} : {at: 0, by: null};
  }

  /**
   * Inside the save transaction: locks the deeds of the application and returns the ones that are in approval or approved right now (they are
   * read here, not before, so a deed that was submitted meanwhile is not written over). Refuses (409) a save that was made from an older view
   * when somebody else changed the Legal data since; the user's own earlier saves never conflict.
   */
  async lockAndCheck(conn: Conn, applicationId: string, expectedRevision: unknown, by: UserId): Promise<Set<string>> {
    const [rows] = await conn.execute<any[]>(
      `SELECT id,approval_status FROM ${CRM.fapLegalDeeds} WHERE application_id=? FOR UPDATE`,
      [applicationId],
    );
    const expected = Number(expectedRevision);
    if (expectedRevision !== undefined && expectedRevision !== null && Number.isFinite(expected) && expected > 0) {
      const last = await this.lastChange(conn, applicationId);
      if (last.at > expected && last.by !== by) {
        const who = last.by === null ? null : (await userNames([last.by]))(last.by);
        throw bad(`The Legal data was changed by ${who || 'another user'} after you opened it. Your changes were not saved. Reload the page to see the latest data, then try again.`, 409, 'STALE_DATA');
      }
    }
    return new Set(rows.filter(r => r.approval_status === 'IN_APPROVAL' || r.approval_status === 'APPROVED').map(r => r.id as string));
  }

  /**
   * Approval of a deed as the editor reads it, from the deed row (approval_status, approval_remarks, decided_by, decided_at).
   * The revision used for "deed changed meanwhile" checks is the time of the last change of the row.
   * The submitter is the user that last moved the deed to IN_APPROVAL (updated_by).
   */
  private approvalOf(row: any, who: (id: unknown) => string | null) {
    const changed = row.updated_at || row.created_at;
    const docId = row.document_file_id ?? null;
    return {
      approval: {
        status: row.approval_status,
        revision: changed ? new Date(changed).getTime() : 1,
        remarks: row.approval_remarks,
        documentId: docId,
        submittedById: row.approval_status === 'IN_APPROVAL' ? row.updated_by || row.created_by : row.created_by || null,
        submittedBy:
          row.approval_status === 'IN_APPROVAL'
            ? who(row.updated_by || row.created_by)
            : who(row.created_by),
        submittedAt: row.approval_status === 'IN_APPROVAL' ? changed : null,
        decidedBy: who(row.decided_by),
        decidedAt: row.decided_at,
        // submitted in a workflow without an approval for the deeds: locked, but nobody decided on it
        submittedOnly: row.approval_status === 'APPROVED' && row.decided_by == null,
      },
    };
  }

  /** Deeds in approval and rejected deeds, per application (application list and overview). */
  async approvalCounts(appIds?: string[]): Promise<Map<string, {inApproval: number; rejected: number}>> {
    if (appIds !== undefined && !appIds.length) return new Map();
    const filter = appIds?.length ? ' AND application_id IN (?)' : '';
    const [rows] = await this.db.pool.query<any[]>(
      `SELECT application_id,approval_status,COUNT(*) AS n FROM ${CRM.fapLegalDeeds}
       WHERE deleted_at IS NULL AND approval_status IN ('IN_APPROVAL','REJECTED')${filter} GROUP BY application_id,approval_status`,
      appIds?.length ? [appIds] : [],
    );
    const out = new Map<string, {inApproval: number; rejected: number}>();
    for (const r of rows) {
      const counts = out.get(r.application_id) || {inApproval: 0, rejected: 0};
      if (r.approval_status === 'IN_APPROVAL') counts.inApproval += Number(r.n);
      if (r.approval_status === 'REJECTED') counts.rejected += Number(r.n);
      out.set(r.application_id, counts);
    }
    return out;
  }

  /* ---------- save ---------- */

  private async stakeholderValues(conn: Conn, raw: any) {
    // A foreign stakeholder (FOREIGN, identified by PASSPORT - KITAS) has "Others" in every address field, whatever the request carries.
    const isForeign = isForeignStakeholder(raw);
    const s = isForeign ? {...raw, ...Object.fromEntries(FOREIGN_REGION_KEYS.map(k => [k, FOREIGN_REGION_VALUE]))} : raw;
    const out: Record<string, any> = {};
    for (const f of STAKEHOLDER) {
      const v = s[f.key];
      if (f.master) out[f.column] = await this.ids.idOf(f.master, v, conn);
      else if (f.type === 'enum') out[f.column] = enumValue(v);
      else if (f.type === 'number') out[f.column] = parseAmount(v);
      else if (f.type === 'date') out[f.column] = clean(v, 'date');
      else out[f.column] = clean(v);
    }
    // "Others" does not fit the 5 characters of RT / RW: they stay empty and are shown as "Others" when the stakeholder is read
    if (isForeign) {
      out.rt = null;
      out.rw = null;
    }
    const age = ageFromDateOfBirth(out.date_of_birth);
    out.age_years = age.ageYears ?? null;
    out.age_months = age.ageMonths ?? null;
    // Indonesian addresses travel as master ids / codes; a foreign stakeholder (PASSPORT / KITAS) has "Others" everywhere and keeps no address.
    out.country_id = await this.ids.tryIdOf('country', s.country, conn);
    const location = await this.ids.locationIds(
      {province: s.province, city: s.cityRegency, district: s.district, village: s.village},
      conn,
    );
    out.province_id = location.province;
    out.city_id = location.city;
    out.district_id = location.district;
    out.village_id = location.village;
    out.postal_code_id = out.city_id ? await this.ids.tryPostalCodeId(out.city_id, s.postalCode, conn, out.village_id) : null;
    // the address column holds the full address (the form shows its street part)
    if (!isForeign)
      out.address = await this.ids.fullAddress(out.address, {rt: out.rt, rw: out.rw, villageId: out.village_id, districtId: out.district_id, cityId: out.city_id, provinceId: out.province_id, postalCode: s.postalCode}, conn);
    if (!out.first_name && clean(s.name)) {
      const parts = String(s.name).trim().split(/\s+/);
      out.first_name = parts[0];
      out.middle_name = parts.length > 2 ? parts.slice(1, -1).join(' ') : null;
      out.last_name = parts.length > 1 ? parts[parts.length - 1] : null;
    }
    return out;
  }

  /**
   * Id of a new stakeholder: the id the form gave it (so its ID scans can be stored right after the save) when that is a
   * UUID no row uses yet, otherwise a fresh one.
   */
  private async newStakeholderId(conn: Conn, requested: unknown) {
    if (typeof requested === 'string' && /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(requested)) {
      const [taken] = await conn.execute<any[]>(`SELECT id FROM ${CRM.fapLegalStakeholders} WHERE id=?`, [requested]);
      if (!taken.length) return requested;
    }
    return crypto.randomUUID();
  }

  /**
   * Id of a deed that this application does not have yet: the id the form gave it when that is a UUID no row uses, otherwise a
   * fresh one. A request can never write onto the deed of another application.
   */
  private async newDeedId(conn: Conn, requested: unknown) {
    if (typeof requested === 'string' && /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(requested)) {
      const [taken] = await conn.execute<any[]>(`SELECT id FROM ${CRM.fapLegalDeeds} WHERE id=?`, [requested]);
      if (!taken.length) return requested;
    }
    return crypto.randomUUID();
  }

  private async upsert(conn: Conn, table: string, id: string, values: Record<string, any>, by: UserId) {
    const [old] = await conn.execute<any[]>(`SELECT id FROM ${table} WHERE id=? FOR UPDATE`, [id]);
    const cols = Object.keys(values);
    if (old.length)
      await conn.execute(`UPDATE ${table} SET ${cols.map(c => `${c}=?`).join(',')},updated_by=? WHERE id=? AND application_id=?`, [
        ...Object.values(values),
        by,
        id,
        values.application_id,
      ]);
    else
      await conn.execute(
        `INSERT INTO ${table} (id,${cols.join(',')},created_by) VALUES (?,${cols.map(() => '?').join(',')},?)`,
        [id, ...Object.values(values), by],
      );
  }

  /**
   * Replaces the deeds of an application with `legal.deeds` (deeds not sent are soft-deleted). A deed without
   * `stakeholders` keeps its stored stakeholders. Afterwards the latest deed is flagged and the profile's
   * establishment and latest deed numbers follow the deeds.
   */
  async save(conn: Conn, applicationId: string, legal: any, by: UserId, frozen: Set<string> = new Set()) {
    const deeds: any[] = Array.isArray(legal?.deeds) ? structuredClone(legal.deeds) : [];
    // a repeated deed number is refused by a UNIQUE business rule on Deed Number (checked before this save), not here
    const [stored] = await conn.execute<any[]>(
      `SELECT id,document_file_id,deed_type FROM ${CRM.fapLegalDeeds} WHERE application_id=? FOR UPDATE`,
      [applicationId],
    );
    const known = new Set(stored.map(r => r.id));
    const existingDocByDeed = new Map<string, string | null>(stored.map(r => [r.id, r.document_file_id ?? null]));
    const [appFiles] = await conn.execute<any[]>(
      `SELECT id FROM ${CRM.applicationDocumentFiles} WHERE application_id=? AND deleted_at IS NULL`,
      [applicationId],
    );
    const validFileIds = new Set(appFiles.map(r => r.id));
    const today = new Date().toISOString().slice(0, 10);
    const kept: string[] = [];
    let selected: string | undefined = legal?.selectedDeedId;
    for (const [i, d] of deeds.entries()) {
      const id = known.has(d.id) ? (d.id as string) : await this.newDeedId(conn, d.id);
      if (kept.includes(id)) throw bad('Deed IDs must be unique.');
      kept.push(id);
      if (selected && selected === d.id) selected = id;
      d.id = id;
      if (frozen.has(id)) {
        // submitted or approved: the stored deed and its stakeholders are left alone, and a change sent for it is refused (not dropped without a word)
        const what = await this.frozenDeedChange(conn, id, d, i);
        if (what) throw bad(`${d.deedNumber ? `Deed ${d.deedNumber}` : 'This deed'} is submitted or approved, so its ${what} cannot be changed.`, 409, 'LOCKED');
        continue;
      }
      const type = storedDeedType(d.type, i) === 'establishment' ? 'ESTABLISHMENT' : 'AMENDMENT';
      const deedDate = clean(d.deedDate, 'date') as string | null;
      let validUntil: string | null = null;
      if (deedDate) {
        const until = new Date(deedDate + 'T00:00:00Z');
        until.setUTCFullYear(until.getUTCFullYear() + DEED_VALID_YEARS);
        validUntil = until.toISOString().slice(0, 10);
      }
      const rawDocId = d.documentId !== undefined ? d.documentId : d.approval?.documentId;
      const resolvedDocId =
        rawDocId === undefined
          ? (existingDocByDeed.get(id) ?? null)
          : rawDocId && validFileIds.has(String(rawDocId).trim())
            ? String(rawDocId).trim()
            : null;
      await this.upsert(
        conn,
        CRM.fapLegalDeeds,
        id,
        {
          application_id: applicationId,
          deed_type: type,
          deed_number: clean(d.deedNumber) ?? '',
          // an empty date stays empty (a deed is saved as it is; sending it for approval asks for the date)
          deed_date: deedDate,
          deed_status: !validUntil || validUntil >= today ? 'ACTIVE' : 'INACTIVE',
          valid_until: validUntil,
          ministerial_decree_number: clean(d.ministerialDecreeNumber),
          ministerial_decree_date: clean(d.ministerialDecreeDate, 'date'),
          document_file_id: resolvedDocId,
          remarks: cleanRichText(clean(d.remarks)),
          representative_note: clean(d.parties?.representative),
          is_selected: id === selected ? 1 : 0,
          deleted_at: null,
        },
        by,
      );
      // remark categories (multi-select)
      const codes: string[] = Array.isArray(d.remarkCategoryIds) && d.remarkCategoryIds.length
        ? d.remarkCategoryIds
        : d.remarkCategoryId
          ? [d.remarkCategoryId]
          : [];
      await conn.execute(`DELETE FROM ${CRM.fapLegalDeedRemarkCategories} WHERE deed_id=?`, [id]);
      for (const code of [...new Set(codes)])
        await conn.execute(
          `INSERT INTO ${CRM.fapLegalDeedRemarkCategories} (id,deed_id,remark_category_id,created_by) VALUES (?,?,?,?)`,
          [crypto.randomUUID(), id, await this.ids.idOf('remarkCategory', code, conn), by],
        );
      // stakeholders: only when sent
      if (Array.isArray(d.stakeholders)) {
        const [old] = await conn.execute<any[]>(
          `SELECT id FROM ${CRM.fapLegalStakeholders} WHERE deed_id=? AND is_active=1 FOR UPDATE`,
          [id],
        );
        const oldIds = new Set(old.map(r => r.id));
        const keep: string[] = [];
        for (const s of d.stakeholders) {
          if (!s || typeof s !== 'object' || Array.isArray(s)) throw bad('Every stakeholder must be an object.');
          const sid = oldIds.has(s.id) ? s.id : await this.newStakeholderId(conn, s.id);
          keep.push(sid);
          await this.upsert(
            conn,
            CRM.fapLegalStakeholders,
            sid,
            {deed_id: id, application_id: applicationId, ...(await this.stakeholderValues(conn, s)), is_active: 1},
            by,
          );
        }
        const gone = [...oldIds].filter(x => !keep.includes(x));
        if (gone.length)
          await conn.execute(
            `UPDATE ${CRM.fapLegalStakeholders} SET is_active=NULL,deleted_at=CURRENT_TIMESTAMP(3),updated_by=?
             WHERE id IN (${gone.map(() => '?').join(',')})`,
            [by, ...gone],
          );
      }
    }
    const removed = [...known].filter(id => !kept.includes(id));
    const removedDeeds = removed.length ? stored.filter(r => removed.includes(r.id)) : [];
    if (removed.length) {
      const marks = removed.map(() => '?').join(',');
      // only drafts can be removed (a submitted or approved deed is kept, see LegalService): they are deleted for good.
      // The ID scans of their stakeholders are files of the application, so those are put in the bin; the stakeholders, remark
      // categories and notifications of the deed go with it (ON DELETE CASCADE).
      await conn.execute(
        `UPDATE ${CRM.applicationDocumentFiles} f JOIN ${CRM.fapLegalStakeholders} s ON s.id=f.stakeholder_id
         SET f.deleted_at=CURRENT_TIMESTAMP(3),f.is_active=0,f.updated_by=?
         WHERE f.deleted_at IS NULL AND s.deed_id IN (${marks})`,
        [by, ...removed],
      );
      // the file of the deed goes to the bin with it, unless another deed uses the same file
      await conn.execute(
        `UPDATE ${CRM.applicationDocumentFiles} f JOIN ${CRM.fapLegalDeeds} d ON d.document_file_id=f.id
         SET f.deleted_at=CURRENT_TIMESTAMP(3),f.is_active=0,f.updated_by=?
         WHERE f.deleted_at IS NULL AND d.id IN (${marks})
           AND NOT EXISTS (SELECT 1 FROM ${CRM.fapLegalDeeds} o WHERE o.document_file_id=f.id AND o.id NOT IN (${marks}))`,
        [by, ...removed, ...removed],
      );
      await conn.execute(`DELETE FROM ${CRM.fapLegalDeeds} WHERE application_id=? AND id IN (${marks})`, [applicationId, ...removed]);
      // a deleted deed is not asked for approval any more: a round still waiting for it is cancelled (a rejected one is ignored by the readers)
      await conn.execute(
        `UPDATE ${CRM.applicationApprovalSteps} SET status='CANCELLED',completed_at=CURRENT_TIMESTAMP(3),updated_by=?
         WHERE application_id=? AND scope_type='SECTION' AND status IN ('PENDING','WAITING') AND subject_id IN (${marks})`,
        [by, applicationId, ...removed],
      );
    }
    // the frozen deeds are not written above: which deed is selected is not part of what is locked
    if (frozen.size && selected)
      await conn.execute(`UPDATE ${CRM.fapLegalDeeds} SET is_selected=(id=?) WHERE application_id=? AND deleted_at IS NULL`, [selected, applicationId]);
    await this.syncLatestDeed(conn, applicationId, by, removedDeeds);
  }

  /**
   * What a save would change on a submitted or approved deed (null: nothing). The sent deed is brought into the stored form with the same rules
   * as the save (type, dates, rich text remarks, master codes, the full address of a stakeholder) and compared with the stored rows. The selected
   * deed, and the parts the request leaves out (remark categories, representative, stakeholders, file), are not compared.
   */
  private async frozenDeedChange(conn: Conn, id: string, d: any, index: number): Promise<string | null> {
    const norm = (v: unknown): string | number | null => {
      if (v === undefined || v === null) return null;
      if (v instanceof Date) return v.toISOString().slice(0, 10);
      const t = String(v).trim();
      if (!t) return null;
      if (/^-?\d+(\.\d+)?$/.test(t)) return Number(t);
      return /^\d{4}-\d{2}-\d{2}T/.test(t) ? t.slice(0, 10) : t;
    };
    const same = (a: unknown, b: unknown) => norm(a) === norm(b);
    const [[row]] = await conn.execute<any[]>(`SELECT * FROM ${CRM.fapLegalDeeds} WHERE id=?`, [id]);
    if (!row) return null;
    const date = (v: unknown) => clean(v, 'date');
    const checks: [string, unknown, unknown][] = [
      ['type', storedDeedType(d.type, index) === 'establishment' ? 'ESTABLISHMENT' : 'AMENDMENT', row.deed_type],
      ['deed number', clean(d.deedNumber) ?? '', row.deed_number],
      ['deed date', date(d.deedDate), date(row.deed_date)],
      ['decree number', clean(d.ministerialDecreeNumber), row.ministerial_decree_number],
      ['decree date', date(d.ministerialDecreeDate), date(row.ministerial_decree_date)],
    ];
    if (d.remarks !== undefined) checks.push(['remarks', cleanRichText(clean(d.remarks)), row.remarks]);
    if (d.parties?.representative !== undefined) checks.push(['representative', clean(d.parties.representative), row.representative_note]);
    const rawDocId = d.documentId !== undefined ? d.documentId : d.approval?.documentId;
    if (rawDocId !== undefined) checks.push(['file', clean(rawDocId), row.document_file_id]);
    for (const [label, sent, stored] of checks) if (!same(sent, stored)) return label;
    if (Array.isArray(d.remarkCategoryIds) || d.remarkCategoryId !== undefined) {
      const sent: string[] = Array.isArray(d.remarkCategoryIds) && d.remarkCategoryIds.length ? d.remarkCategoryIds : d.remarkCategoryId ? [d.remarkCategoryId] : [];
      const [cats] = await conn.execute<any[]>(
        `SELECT m.code FROM ${CRM.fapLegalDeedRemarkCategories} c JOIN ${CRM.masterLegalRemarkCategories} m ON m.id=c.remark_category_id WHERE c.deed_id=?`,
        [id],
      );
      if ([...new Set(sent.map(String))].sort().join('|') !== cats.map(c => String(c.code)).sort().join('|')) return 'remark categories';
    }
    if (Array.isArray(d.stakeholders)) {
      const [people] = await conn.execute<any[]>(`SELECT * FROM ${CRM.fapLegalStakeholders} WHERE deed_id=? AND is_active=1`, [id]);
      const byId = new Map(people.map(p => [p.id as string, p]));
      const sent = d.stakeholders.filter((s: any) => s && typeof s === 'object');
      if (sent.length !== people.length || sent.some((s: any) => !byId.has(s.id))) return 'stakeholders';
      for (const s of sent) {
        const stored = byId.get(s.id);
        // the age follows the date of birth and the day it is read: it is not part of what the user changes
        const {age_years, age_months, ...values} = await this.stakeholderValues(conn, s);
        for (const [column, v] of Object.entries(values)) {
          if (!(column in stored)) continue;
          const storedValue = /date/.test(column) ? date(stored[column]) : stored[column];
          if (!same(/date/.test(column) ? date(v) : v, storedValue)) return 'stakeholders';
        }
      }
    }
    return null;
  }

  /** Flags the newest deed (is_latest_deed) and copies establishment / latest deed numbers to the FAP profile (clearing deleted ones). */
  private async syncLatestDeed(conn: Conn, applicationId: string, by: UserId, removedDeeds: Array<{deed_type?: string}> = []) {
    const [rows] = await conn.execute<any[]>(
      `SELECT id,deed_type,deed_number,deed_date FROM ${CRM.fapLegalDeeds}
       WHERE application_id=? AND deleted_at IS NULL ORDER BY deed_date DESC,created_at DESC`,
      [applicationId],
    );
    await conn.execute(`UPDATE ${CRM.fapLegalDeeds} SET is_latest_deed=0 WHERE application_id=? AND is_latest_deed=1`, [
      applicationId,
    ]);
    if (rows[0])
      await conn.execute(`UPDATE ${CRM.fapLegalDeeds} SET is_latest_deed=1 WHERE id=?`, [rows[0].id]);
    const establishment = rows.find(r => r.deed_type === 'ESTABLISHMENT');
    const latestAmendment = rows.find(r => r.deed_type === 'AMENDMENT');
    const removedEst = removedDeeds.some(r => r.deed_type === 'ESTABLISHMENT');
    const removedAmd = removedDeeds.some(r => r.deed_type === 'AMENDMENT');
    const values: Record<string, any> = {};
    if (establishment?.deed_number) {
      values.establishment_act_no = establishment.deed_number;
      values.establishment_date = establishment.deed_date;
    } else if (removedEst) {
      // Prevent deleted establishment deeds from being recreated by FAP profile auto-sync on refresh.
      values.establishment_act_no = null;
      values.establishment_date = null;
    }
    if (latestAmendment?.deed_number) {
      values.latest_deed_no = latestAmendment.deed_number;
      values.latest_deed_date = latestAmendment.deed_date;
    } else if (removedAmd) {
      values.latest_deed_no = null;
      values.latest_deed_date = null;
    }
    const cols = Object.keys(values);
    if (cols.length)
      await conn.execute(
        `UPDATE ${CRM.fapApplicationProfiles} SET ${cols.map(c => `${c}=?`).join(',')},updated_by=? WHERE application_id=?`,
        [...Object.values(values), by, applicationId],
      );
  }

  /**
   * Opens again the deeds that were only submitted (a workflow without an approval for the deeds: APPROVED with nobody as
   * decider) when the stage of the FAP form is rejected. Deeds approved by an approval, and those in `keep`, stay as they are.
   */
  async reopenSubmitted(conn: Conn, applicationId: string, keep: string[], remarks: string | null, by: UserId) {
    await conn.execute(
      `UPDATE ${CRM.fapLegalDeeds}
       SET approval_status='REJECTED',approval_remarks=?,decided_by=?,decided_at=CURRENT_TIMESTAMP(3),updated_by=?
       WHERE application_id=? AND deleted_at IS NULL AND approval_status='APPROVED' AND decided_by IS NULL
       ${keep.length ? `AND id NOT IN (${keep.map(() => '?').join(',')})` : ''}`,
      [remarks, by, by, applicationId, ...keep],
    );
  }

  /**
   * The ONE place that writes the approval state of a deed. The decider and time belong to a final result (APPROVED / REJECTED) and are cleared
   * otherwise.
   */
  async setApproval(
    conn: Conn,
    applicationId: string,
    deedId: string,
    status: 'NOT_STARTED' | 'IN_APPROVAL' | 'REJECTED' | 'APPROVED',
    v: {remarks?: string | null; decidedBy?: UserId; decidedAt?: Date | null; by: UserId},
  ) {
    await conn.execute(
      `UPDATE ${CRM.fapLegalDeeds}
       SET approval_status=?,approval_remarks=?,
           decided_by=?,decided_at=?,updated_by=?
       WHERE id=? AND application_id=?`,
      [status, v.remarks ?? null, v.decidedBy ?? null, v.decidedAt ?? null, v.by, deedId, applicationId],
    );
  }
}
