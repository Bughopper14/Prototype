import crypto from 'node:crypto';
import {businessToday} from '@liugong/shared';
import {SHEET_MARKER, sheetFields} from './fap-form-cells';
import {Injectable} from '@nestjs/common';
import type {PoolConnection} from 'mysql2/promise';
import {CrmDatabase} from '../../../core/db/crm-database';
import {CRM} from '../../../core/db/crm-tables';
import {ensure} from '../../../core/domain';
import {num, pct} from '../../../core/domain/normalize';
import {UsersNamesLookup} from '../approvals/users-names.lookup';
import {userNames} from '../../../core/db/user-names';
import {frozenBy, insert} from './freeze-helpers';
import {frozenDecision} from '../freeze/frozen-decision';
import {ApplicationFreezeRepository, type FreezeActor, type FreezeResult} from '../freeze/application-freeze.repository';

export type {FreezeActor, FreezeResult};

type Conn = Pick<PoolConnection, 'execute' | 'query'>;

/** Joins that turn the location ids of a row (alias `x`) into literal names. */
const LOCATION_JOINS = (x: string) => `
  LEFT JOIN ${CRM.masterCountries} ${x}co ON ${x}co.id=${x}.country_id
  LEFT JOIN ${CRM.masterProvinces} ${x}pv ON ${x}pv.id=${x}.province_id
  LEFT JOIN ${CRM.masterCities} ${x}ci ON ${x}ci.id=${x}.city_id
  LEFT JOIN ${CRM.masterDistricts} ${x}di ON ${x}di.id=${x}.district_id
  LEFT JOIN ${CRM.masterVillages} ${x}vi ON ${x}vi.id=${x}.village_id
  LEFT JOIN ${CRM.masterPostalCodes} ${x}pc ON ${x}pc.id=${x}.postal_code_id`;
const LOCATION_COLUMNS = (x: string) =>
  `${x}co.code AS country_code,${x}co.name AS country_name,${x}pv.name AS province_name,${x}ci.name AS city_name,
   ${x}di.name AS district_name,${x}vi.name AS village_name,${x}pc.postal_code AS postal_code`;

/**
 * FAP freeze: an immutable copy of the FAP form (crm_frozen_fap_*), made when a signed FAP is uploaded, when its stage is
 * submitted and again when the approval of that stage is decided. It holds the form, the legal deeds and the OCR differences.
 * The approvals, stages, groups, document checklists and files of the same moment are in the application snapshot
 * (ApplicationFreezeRepository) it points to through application_freeze_id. Master values are stored as literal codes and
 * names, so later Master Data changes do not alter the snapshot. Every freeze is a new version; the previous one stays
 * and loses is_latest_freeze.
 */
@Injectable()
export class FapFreezeRepository {
  constructor(
    private readonly db: CrmDatabase,
    private readonly users: UsersNamesLookup,
    private readonly applicationFreeze: ApplicationFreezeRepository,
  ) {}

  /**
   * Freezes the FAP form inside the caller's transaction. `stageCode` is the stage being submitted or decided, `result` says which of
   * the two happened. `applicationFreezeId` is the application snapshot of the same moment when the caller made it (one per event, shared
   * with the other form snapshots); without it one is made here. Returns the new freeze id and version.
   */
  async freeze(
    conn: Conn,
    applicationId: string,
    stageCode: string,
    actor: FreezeActor,
    result: FreezeResult = 'SUBMITTED',
    applicationFreezeId?: string,
  ) {
    const [[app]] = await conn.query<any[]>(
      `SELECT a.*,br.code AS branch_code,br.name AS branch_name
       FROM ${CRM.applications} a
       LEFT JOIN ${CRM.masterBranches} br ON br.id=a.branch_id
       WHERE a.id=? AND a.deleted_at IS NULL FOR UPDATE`,
      [applicationId],
    );
    ensure(app, 'Application not found', 404);
    // the next version of the application: counted from the stored freezes, so it also increases for an application without a profile row
    const [[last]] = await conn.query<any[]>(`SELECT COALESCE(MAX(freeze_version),0) AS version FROM ${CRM.frozenFapApplications} WHERE source_application_id=?`, [applicationId]);
    const version = Number(last.version) + 1;
    const freezeId = crypto.randomUUID();
    const appFreezeId = applicationFreezeId ?? (await this.applicationFreeze.freeze(conn, applicationId, stageCode, actor, result)).freezeId;

    const comparison = await this.freezeHeader(conn, app, applicationId, freezeId, version, stageCode, actor, result, appFreezeId);
    await this.freezeContacts(conn, applicationId, freezeId);
    await this.freezePurposes(conn, applicationId, freezeId);
    await this.freezeProjects(conn, applicationId, freezeId);
    await this.freezeBanks(conn, applicationId, freezeId);
    await this.freezeProposals(conn, applicationId, freezeId);
    await this.freezeUnits(conn, applicationId, freezeId);
    await this.freezeRequirements(conn, applicationId, freezeId);
    await this.freezeStatements(conn, applicationId, freezeId);
    await this.freezeLegal(conn, applicationId, freezeId);
    await this.freezeOcr(conn, freezeId, comparison, applicationId);

    await conn.execute(`UPDATE ${CRM.fapApplicationProfiles} SET latest_freeze_version=? WHERE application_id=?`, [version, applicationId]);
    return {freezeId, version};
  }

  /** The frozen header (crm_frozen_fap_applications): the profile, the signed FAP file and its comparison. Returns the comparison (or undefined). */
  private async freezeHeader(conn: Conn, app: any, applicationId: string, freezeId: string, version: number, stageCode: string, actor: FreezeActor, result: FreezeResult, appFreezeId: string) {
    const [[p = {}]] = await conn.query<any[]>(
      `SELECT p.*,bc.code AS bc_code,bc.name AS bc_name,ps.code AS ps_code,ps.name AS ps_name,
              ind.code AS ind_code,ind.name AS ind_name,ro.code AS ro_code,ro.name AS ro_name,${LOCATION_COLUMNS('p')}
       FROM ${CRM.fapApplicationProfiles} p
       LEFT JOIN ${CRM.masterBusinessCategories} bc ON bc.id=p.business_category_id
       LEFT JOIN ${CRM.masterPremiseStatuses} ps ON ps.id=p.premise_status_id
       LEFT JOIN ${CRM.masterSegmentation} ind ON ind.id=p.industry_segment_id
       LEFT JOIN ${CRM.masterMainBusiness} ro ON ro.id=p.business_role_id
       ${LOCATION_JOINS('p')}
       WHERE p.application_id=?`,
      [applicationId],
    );
    // The signed FAP form: its current file and the OCR comparison of that file.
    const [[fapFile]] = await conn.query<any[]>(
      `SELECT f.id,f.file_name,f.storage_path AS path
       FROM ${CRM.applicationDocumentFiles} f
       JOIN ${CRM.applicationDocumentChecklists} c ON c.id=f.checklist_id
       JOIN ${CRM.masterDocumentTypes} t ON t.id=c.document_type_id AND t.code='FAP'
       WHERE f.application_id=? AND f.deleted_at IS NULL AND f.is_active=1 ORDER BY f.uploaded_at DESC,f.created_at DESC LIMIT 1`,
      [applicationId],
    );
    const [[comparison]] = await conn.query<any[]>(
      `SELECT id,remarks FROM ${CRM.fapDocumentOcrComparisons} WHERE application_id=? AND document_file_id<=>? ORDER BY created_at DESC LIMIT 1`,
      [applicationId, fapFile?.id ?? null],
    );
    const picNames = await this.users.names(app.mkt_pic_id ? [Number(app.mkt_pic_id)] : [], conn);
    const [[bank]] = await conn.query<any[]>(
      `SELECT COALESCE(SUM(monthly_installment),0) AS total FROM ${CRM.fapBankFacilities}
       WHERE application_id=? AND deleted_at IS NULL`,
      [applicationId],
    );
    const [legalDeeds] = await conn.query<any[]>(
      `SELECT deed_type, deed_number, deed_date FROM ${CRM.fapLegalDeeds}
       WHERE application_id=? AND deleted_at IS NULL ORDER BY deed_date DESC, created_at DESC`,
      [applicationId],
    );
    const estDeed = legalDeeds.find(d => String(d.deed_type || '').toUpperCase() === 'ESTABLISHMENT') || null;
    const latestAmendment =
      legalDeeds.find(d => String(d.deed_type || '').toUpperCase() === 'AMENDMENT' && d.deed_date) ||
      legalDeeds.find(d => String(d.deed_type || '').toUpperCase() === 'AMENDMENT') ||
      null;
    const latestDeed = latestAmendment || estDeed || legalDeeds[0] || null;

    // Earlier freezes stay; only the newest is the latest.
    await conn.execute(
      `UPDATE ${CRM.frozenFapApplications} SET is_latest_freeze=0 WHERE source_application_id=? AND is_latest_freeze=1`,
      [applicationId],
    );
    const optNum = (v: unknown) => (v === null || v === undefined ? null : num(v));
    const he = optNum(p.asset_he_liugong);
    const truck = optNum(p.asset_truck_liugong);
    const heNon = optNum(p.asset_he_non_liugong);
    const truckNon = optNum(p.asset_truck_non_liugong);
    const liugong = (he ?? 0) + (truck ?? 0);
    const nonLiugong = (heNon ?? 0) + (truckNon ?? 0);
    const grand = liugong + nonLiugong;
    await insert(conn, CRM.frozenFapApplications, {
      id: freezeId,
      source_application_id: applicationId,
      source_business_partner_id: app.business_partner_id,
      application_number: app.application_number,
      workflow_freeze_id: app.workflow_freeze_id,
      application_freeze_id: appFreezeId,
      freeze_version: version,
      is_latest_freeze: 1,
      fap_registration_number: p.fap_registration_number ?? '',
      application_date: app.application_date,
      customer_category: app.customer_category ?? 'NEW',
      stage_code_at_freeze: stageCode || '',
      // an application has no stored status; the frozen copy records whether the stage was submitted, approved or rejected
      status_code_at_freeze: result,
      uploaded_fap_file_id: fapFile?.id,
      uploaded_fap_file_name: fapFile?.file_name,
      uploaded_fap_file_path: fapFile?.path,
      // the verification remarks of the comparison as they are now, the same as the Pre-analysis: a submit or decision note is not one of them
      comparison_remarks: comparison?.remarks ?? null,
      company_name: p.company_name ?? '',
      business_category_code: p.bc_code,
      business_category_name: p.bc_name,
      nib: p.nib,
      nib_date: p.nib_date,
      npwp: p.npwp,
      establishment_act_no: estDeed?.deed_number || p.establishment_act_no,
      establishment_date: estDeed?.deed_date || p.establishment_date,
      branch_code: app.branch_code,
      branch_name: app.branch_name,
      mkt_pic_user_id: app.mkt_pic_id,
      mkt_pic_name: app.mkt_pic_id ? picNames.get(Number(app.mkt_pic_id))?.slice(0, 150) : null,
      premise_status_code: p.ps_code,
      premise_status_name: p.ps_name,
      company_full_address: p.company_full_address,
      company_address: p.company_address,
      country_code: p.country_code,
      country_name: p.country_name,
      province_name: p.province_name,
      city_name: p.city_name,
      district_name: p.district_name,
      village_name: p.village_name,
      postal_code: p.postal_code,
      rt: p.rt,
      rw: p.rw,
      phone_fax: p.phone_fax,
      company_email: p.company_email,
      website: p.website,
      main_business: p.main_business,
      repayment_source: p.repayment_source,
      experience_years: num(p.experience_years),
      experience_months: num(p.experience_months),
      latest_deed_no: latestDeed?.deed_number || p.latest_deed_no,
      latest_deed_date: latestDeed?.deed_date || p.latest_deed_date,
      asset_he_liugong: he,
      asset_truck_liugong: truck,
      asset_total_liugong: liugong,
      asset_pct_liugong: pct(liugong, grand),
      asset_he_non_liugong: heNon,
      asset_truck_non_liugong: truckNon,
      asset_total_non_liugong: nonLiugong,
      asset_pct_non_liugong: pct(nonLiugong, grand),
      asset_grand_total_units: grand,
      industry_segment_code: p.ind_code,
      industry_segment_name: p.ind_name,
      business_role_code: p.ro_code,
      business_role_name: p.ro_name,
      reference_comments: p.reference_comments,
      // Same total as the FAP form: every listed facility.
      total_monthly_bank_installment: num(bank?.total),
      is_financial_audited: p.is_financial_audited ? 1 : 0,
      ...frozenBy(actor),
    });
    return comparison;
  }

  /** Section 04: primary contact */
  private async freezeContacts(conn: Conn, applicationId: string, freezeId: string) {
    const base = {fap_freeze_id: freezeId, source_application_id: applicationId};
    const [pics] = await conn.query<any[]>(
      `SELECT c.*,pp.code AS pos_code,pp.name AS pos_name,${LOCATION_COLUMNS('c')}
       FROM ${CRM.fapPrimaryContacts} c
       LEFT JOIN ${CRM.masterPicPositions} pp ON pp.id=c.position_id
       ${LOCATION_JOINS('c')}
       WHERE c.application_id=?`,
      [applicationId],
    );
    for (const c of pics)
      await insert(conn, CRM.frozenFapPrimaryContacts, {
        id: crypto.randomUUID(),
        ...base,
        pic_name: c.pic_name,
        position_code: c.pos_code,
        position_name: c.pos_name,
        phone: c.phone,
        email: c.email,
        country_name: c.country_name,
        province_name: c.province_name,
        city_name: c.city_name,
        district_name: c.district_name,
        village_name: c.village_name,
        postal_code: c.postal_code,
        rt: c.rt,
        rw: c.rw,
        current_address: c.current_address,
      });
  }

  /** Section 05: financing purposes (the selected options) */
  private async freezePurposes(conn: Conn, applicationId: string, freezeId: string) {
    const base = {fap_freeze_id: freezeId, source_application_id: applicationId};
    const [purposes] = await conn.query<any[]>(
      `SELECT o.code,o.param_key,o.label,o.group_label,fp.is_selected FROM ${CRM.fapFinancingPurposes} fp
       JOIN ${CRM.masterFinancingPurposeOptions} o ON o.id=fp.purpose_option_id
       WHERE fp.application_id=? AND fp.is_selected=1 ORDER BY o.sort_order`,
      [applicationId],
    );
    for (const o of purposes)
      await insert(conn, CRM.frozenFapFinancingPurposes, {
        id: crypto.randomUUID(),
        ...base,
        purpose_code: o.code,
        param_key: o.param_key,
        purpose_label: o.label,
        group_label: o.group_label ?? '',
        is_selected: 1,
      });
  }

  /** Section 06: project contracts */
  private async freezeProjects(conn: Conn, applicationId: string, freezeId: string) {
    const base = {fap_freeze_id: freezeId, source_application_id: applicationId};
    const [projects] = await conn.query<any[]>(
      `SELECT pc.*,r.code AS role_code,r.name AS role_name FROM ${CRM.fapProjectContracts} pc
       LEFT JOIN ${CRM.masterProjectRoles} r ON r.id=pc.project_role_id
       WHERE pc.application_id=? AND pc.deleted_at IS NULL ORDER BY pc.row_position`,
      [applicationId],
    );
    for (const pc of projects)
      await insert(conn, CRM.frozenFapProjectContracts, {
        id: crypto.randomUUID(),
        ...base,
        row_position: num(pc.row_position),
        project_owner: pc.project_owner,
        project_location: pc.project_location,
        project_role_code: pc.role_code,
        project_role_name: pc.role_name,
        contract_status: pc.contract_status,
      });
  }

  /** Section 07: bank / leasing facilities */
  private async freezeBanks(conn: Conn, applicationId: string, freezeId: string) {
    const base = {fap_freeze_id: freezeId, source_application_id: applicationId};
    const [banks] = await conn.query<any[]>(
      `SELECT b.*,fi.code AS fi_code,fi.name AS fi_name,cu.code AS cur_code FROM ${CRM.fapBankFacilities} b
       LEFT JOIN ${CRM.masterFinancialInstitutions} fi ON fi.id=b.financial_institution_id
       LEFT JOIN ${CRM.masterCurrencies} cu ON cu.id=b.currency_id
       WHERE b.application_id=? AND b.deleted_at IS NULL ORDER BY b.row_position`,
      [applicationId],
    );
    for (const b of banks)
      await insert(conn, CRM.frozenFapBankFacilities, {
        id: crypto.randomUUID(),
        ...base,
        row_position: num(b.row_position),
        institution_code: b.fi_code,
        institution_name: b.fi_name,
        currency_code: b.cur_code,
        credit_facility: b.credit_facility,
        monthly_installment: b.monthly_installment,
        year_started: b.year_started,
        interest_rate: b.interest_rate,
        payment_record: b.payment_record,
        facility_status: b.facility_status,
        comments: b.comments,
      });
  }

  /** Section 08: financing proposal */
  private async freezeProposals(conn: Conn, applicationId: string, freezeId: string) {
    const base = {fap_freeze_id: freezeId, source_application_id: applicationId};
    const [proposals] = await conn.query<any[]>(
      `SELECT fp.*,pu.code AS pu_code,pu.name AS pu_name,fm.code AS fm_code,fm.name AS fm_name,cu.code AS cur_code,
              pt.code AS pt_code,pt.name AS pt_name,src.code AS src_code,src.name AS src_name
       FROM ${CRM.fapFinancingProposals} fp
       LEFT JOIN ${CRM.masterFacilityPurposes} pu ON pu.id=fp.facility_purpose_id
       LEFT JOIN ${CRM.masterFinancingMethods} fm ON fm.id=fp.financing_method_id
       LEFT JOIN ${CRM.masterCurrencies} cu ON cu.id=fp.currency_id
       LEFT JOIN ${CRM.masterPaymentTimings} pt ON pt.id=fp.payment_timing_id
       LEFT JOIN ${CRM.masterApplicationSources} src ON src.id=fp.application_source_id
       WHERE fp.application_id=? AND fp.deleted_at IS NULL AND fp.is_active=1`,
      [applicationId],
    );
    for (const fp of proposals) {
      const optPlan = (v: unknown) => (v === null || v === undefined ? null : num(v));
      const units = [fp.realization_liugong_he, fp.realization_liugong_truck, fp.realization_non_liugong_he, fp.realization_non_liugong_truck].map(optPlan);
      await insert(conn, CRM.frozenFapFinancingProposals, {
        id: crypto.randomUUID(),
        ...base,
        facility_purpose_code: fp.pu_code,
        facility_purpose_name: fp.pu_name,
        purpose_detail: fp.purpose_detail,
        financing_method_code: fp.fm_code,
        financing_method_name: fp.fm_name,
        currency_code: fp.cur_code,
        financing_value: fp.financing_value,
        financing_value_display: fp.financing_value_display,
        down_payment_value: fp.down_payment_value,
        security_deposit: fp.security_deposit,
        interest_rate: fp.interest_rate,
        tenor_months: fp.tenor_months,
        payment_timing_code: fp.pt_code,
        payment_timing_name: fp.pt_name,
        estimated_monthly_installment: fp.estimated_monthly_installment,
        application_source_code: fp.src_code,
        application_source_name: fp.src_name,
        realization_liugong_he: units[0],
        realization_liugong_truck: units[1],
        realization_non_liugong_he: units[2],
        realization_non_liugong_truck: units[3],
        realization_total_units: units.reduce<number>((a, b) => a + (b ?? 0), 0),
        proposal_notes: fp.proposal_notes,
      });
    }
  }

  /** Section 08: equipment units */
  private async freezeUnits(conn: Conn, applicationId: string, freezeId: string) {
    const base = {fap_freeze_id: freezeId, source_application_id: applicationId};
    const [units] = await conn.query<any[]>(
      `SELECT u.*,ca.code AS ca_code,ca.name AS ca_name,b.code AS b_code,b.name AS b_name,ty.code AS ty_code,ty.name AS ty_name,
              m.code AS m_code,m.name AS m_name,s.code AS s_code,s.name AS s_name
       FROM ${CRM.fapEquipmentUnits} u
       LEFT JOIN ${CRM.masterEquipmentCategories} ca ON ca.id=u.unit_category_id
       LEFT JOIN ${CRM.masterEquipmentBrands} b ON b.id=u.brand_id
       LEFT JOIN ${CRM.masterEquipmentTypes} ty ON ty.id=u.unit_type_id
       LEFT JOIN ${CRM.masterEquipmentModels} m ON m.id=u.model_id
       LEFT JOIN ${CRM.masterEquipmentAssets} s ON s.id=u.asset_id
       WHERE u.application_id=? AND u.deleted_at IS NULL ORDER BY u.row_position`,
      [applicationId],
    );
    for (const u of units)
      await insert(conn, CRM.frozenFapEquipmentUnits, {
        id: crypto.randomUUID(),
        ...base,
        row_position: num(u.row_position),
        unit_category_code: u.ca_code,
        unit_category_name: u.ca_name,
        brand_code: u.b_code,
        brand_name: u.b_name,
        unit_type_code: u.ty_code,
        unit_type_name: u.ty_name,
        model_code: u.m_code,
        model_name: u.m_name,
        asset_code: u.s_code,
        asset_name: u.s_name,
        class_ton: u.class_ton,
        quantity: u.quantity,
        unit_year: u.unit_year,
        specifications: u.specifications,
      });
  }

  /** Section 08: document requirements */
  private async freezeRequirements(conn: Conn, applicationId: string, freezeId: string) {
    const base = {fap_freeze_id: freezeId, source_application_id: applicationId};
    const [requirements] = await conn.query<any[]>(
      `SELECT r.code,r.param_key,r.label,d.is_checked FROM ${CRM.fapDocRequirements} d
       JOIN ${CRM.masterFapDocumentRequirements} r ON r.id=d.doc_requirement_id
       WHERE d.application_id=? ORDER BY r.sort_order`,
      [applicationId],
    );
    for (const r of requirements)
      await insert(conn, CRM.frozenFapDocRequirements, {
        id: crypto.randomUUID(),
        ...base,
        requirement_code: r.code,
        param_key: r.param_key,
        requirement_label: r.label,
        is_checked: r.is_checked ? 1 : 0,
      });
  }

  /** Section 09: financial statements */
  private async freezeStatements(conn: Conn, applicationId: string, freezeId: string) {
    const base = {fap_freeze_id: freezeId, source_application_id: applicationId};
    const [statements] = await conn.query<any[]>(
      `SELECT * FROM ${CRM.fapFinancialStatements} WHERE application_id=? AND deleted_at IS NULL AND is_active=1
       ORDER BY fiscal_year`,
      [applicationId],
    );
    const amounts = [
      'current_assets', 'non_current_assets', 'total_assets', 'current_liabilities', 'non_current_liabilities',
      'total_liabilities', 'equity', 'total_liabilities_and_equity', 'revenue', 'gross_profit', 'operating_profit_ebit',
      'tax', 'net_income',
    ];
    for (const s of statements)
      await insert(conn, CRM.frozenFapFinancialStatements, {
        id: crypto.randomUUID(),
        ...base,
        fiscal_year: s.fiscal_year,
        is_audited: s.is_audited ? 1 : 0,
        ...Object.fromEntries(amounts.map(k => [k, num(s[k])])),
        is_balanced: s.is_balanced ? 1 : 0,
        current_ratio: s.current_ratio,
        debt_to_equity_ratio: s.debt_to_equity_ratio,
        net_profit_margin_pct: s.net_profit_margin_pct,
      });
  }

  /** Legal: deeds with their approval state, remark categories and stakeholders */
  private async freezeLegal(conn: Conn, applicationId: string, freezeId: string) {
    const base = {fap_freeze_id: freezeId, source_application_id: applicationId};
    const [deeds] = await conn.query<any[]>(
      `SELECT * FROM ${CRM.fapLegalDeeds} WHERE application_id=? AND deleted_at IS NULL ORDER BY deed_date,created_at`,
      [applicationId],
    );
    for (const d of deeds) {
      const frozenDeedId = crypto.randomUUID();
      const [holders] = await conn.query<any[]>(
        `SELECT s.*,rt.code AS rt_code,rt.name AS rt_name,po.code AS po_code,po.name AS po_name,
                de.code AS de_code,de.name AS de_name,${LOCATION_COLUMNS('s')}
         FROM ${CRM.fapLegalStakeholders} s
         LEFT JOIN ${CRM.masterLegalRepresentativeTypes} rt ON rt.id=s.representative_type_id
         LEFT JOIN ${CRM.masterStakeholderPositions} po ON po.id=s.position_id
         LEFT JOIN ${CRM.masterLegalDesignations} de ON de.id=s.designation_id
         ${LOCATION_JOINS('s')}
         WHERE s.deed_id=? AND s.deleted_at IS NULL AND s.is_active=1 ORDER BY s.created_at,s.id`,
        [d.id],
      );
      const shares = holders.map(h => num(h.share_percentage));
      await insert(conn, CRM.frozenFapLegalDeeds, {
        id: frozenDeedId,
        ...base,
        source_deed_id: d.id,
        deed_type: d.deed_type,
        deed_number: d.deed_number,
        deed_date: d.deed_date,
        deed_status: d.deed_status,
        valid_until: d.valid_until,
        ministerial_decree_number: d.ministerial_decree_number,
        ministerial_decree_date: d.ministerial_decree_date,
        document_file_id: d.document_file_id,
        remarks: d.remarks,
        representative_note: d.representative_note,
        stakeholder_count: holders.length,
        shareholder_count: shares.filter(s => s > 0).length,
        total_share_percentage: Math.round(shares.reduce((a, b) => a + b, 0) * 100) / 100,
        is_selected: d.is_selected ? 1 : 0,
        is_latest_deed: d.is_latest_deed ? 1 : 0,
        approval_status: d.approval_status,
        approval_remarks: d.approval_remarks,
        decided_by: d.decided_by,
        decided_at: d.decided_at,
      });
      const [categories] = await conn.query<any[]>(
        `SELECT m.code,m.name FROM ${CRM.fapLegalDeedRemarkCategories} c
         JOIN ${CRM.masterLegalRemarkCategories} m ON m.id=c.remark_category_id WHERE c.deed_id=? ORDER BY m.sort_order`,
        [d.id],
      );
      for (const c of categories)
        await insert(conn, CRM.frozenFapLegalDeedRemarkCategories, {
          id: crypto.randomUUID(),
          fap_freeze_id: freezeId,
          frozen_deed_id: frozenDeedId,
          category_code: c.code,
          category_name: c.name,
        });
      // the frozen table has no order column and is read ORDER BY id: sorted ids keep the live order (created_at,id)
      const holderIds = holders.map(() => crypto.randomUUID()).sort();
      for (const [i, s] of holders.entries())
        await insert(conn, CRM.frozenFapLegalStakeholders, {
          id: holderIds[i],
          fap_freeze_id: freezeId,
          frozen_deed_id: frozenDeedId,
          source_application_id: applicationId,
          representative_type_code: s.rt_code,
          representative_type_name: s.rt_name,
          position_code: s.po_code,
          position_name: s.po_name,
          designation_code: s.de_code,
          designation_name: s.de_name,
          stakeholder_type: s.stakeholder_type,
          is_signatory: s.is_signatory,
          id_type: s.id_type,
          id_number: s.id_number,
          id_number_secondary: s.id_number_secondary,
          title: s.title,
          first_name: s.first_name,
          middle_name: s.middle_name,
          last_name: s.last_name,
          place_of_birth: s.place_of_birth,
          date_of_birth: s.date_of_birth,
          age_years: s.age_years,
          age_months: s.age_months,
          marital_status: s.marital_status,
          occupation: s.occupation,
          email: s.email,
          mobile_phone: s.mobile_phone,
          gender: s.gender,
          share_percentage: num(s.share_percentage),
          deposited_capital: num(s.deposited_capital),
          primary_capital: num(s.primary_capital),
          citizenship: s.citizenship,
          country_name: s.country_name,
          province_name: s.province_name,
          city_name: s.city_name,
          district_name: s.district_name,
          village_name: s.village_name,
          postal_code: s.postal_code,
          rt: s.rt,
          rw: s.rw,
          address: s.address,
        });
    }
  }

  /** OCR: every difference of the latest comparison (open or noted). */
  private async freezeOcr(conn: Conn, freezeId: string, comparison: any, applicationId: string) {
    const base = {fap_freeze_id: freezeId, source_application_id: applicationId};
    if (comparison) {
      const [diffs] = await conn.query<any[]>(
        `SELECT * FROM ${CRM.fapDocumentOcrDiscrepancies} WHERE comparison_id=? AND cell_key<>'${SHEET_MARKER}' ORDER BY created_at,id`,
        [comparison.id],
      );
      for (const x of diffs)
        await insert(conn, CRM.frozenFapOcrDiscrepancies, {
          id: crypto.randomUUID(),
          ...base,
          section_name: x.section_name,
          cell_key: x.cell_key,
          field_label: x.field_label,
          system_value: x.system_value,
          ocr_value: x.ocr_value,
          resolution_status: x.resolution_status,
        });
    }
  }


  /**
   * The FAP form as frozen for one signed FAP file, in the shape the comparison reads (see fap-diff): the freeze made when the file was
   * uploaded, else the first one made while it was the current file. Null when the file has none.
   */
  async formOf(fileId: string) {
    return this.readForm(this.db.pool, `uploaded_fap_file_id=? ORDER BY status_code_at_freeze='UPLOADED' DESC, freeze_version LIMIT 1`, fileId);
  }

  /**
   * The FAP form as it is now, in the same shape as formOf (what a signed FAP is compared with): frozen inside a transaction that is
   * always rolled back, so nothing is kept.
   */
  async liveForm(applicationId: string, stageCode: string, actor: FreezeActor) {
    const conn = await this.db.pool.getConnection();
    try {
      await conn.beginTransaction();
      const {freezeId} = await this.freeze(conn, applicationId, stageCode, actor, 'UPLOADED');
      return await this.readForm(conn, 'id=? LIMIT 1', freezeId);
    } finally {
      await conn.rollback().catch(() => undefined);
      conn.release();
    }
  }

  private async readForm(conn: Conn, where: string, arg: string) {
    const q = async (sql: string, args: unknown[]) => (await conn.query<any[]>(sql, args))[0];
    const [h] = await q(`SELECT * FROM ${CRM.frozenFapApplications} WHERE ${where}`, [arg]);
    if (!h) return null;
    const day = (v: any) => (v ? businessToday(new Date(v)) : '');
    const amount = (v: any) => (v === null || v === undefined ? '' : String(v).replace(/\.0+$/, ''));
    const [pic = {}] = await q(`SELECT * FROM ${CRM.frozenFapPrimaryContacts} WHERE fap_freeze_id=? ORDER BY id LIMIT 1`, [h.id]);
    const [p = {}] = await q(`SELECT * FROM ${CRM.frozenFapFinancingProposals} WHERE fap_freeze_id=? ORDER BY id LIMIT 1`, [h.id]);
    // the shareholders come from the deed the sheet names ("Based on Act No"): the latest deed, not the one last open in Legal
    const [deed] = await q(
      `SELECT id FROM ${CRM.frozenFapLegalDeeds} WHERE fap_freeze_id=?
       ORDER BY (deed_number=? AND deed_date<=>?) DESC, is_latest_deed DESC, deed_date DESC LIMIT 1`,
      [h.id, h.latest_deed_no ?? null, h.latest_deed_date ?? null],
    );
    const people = deed
      ? await q(
          `SELECT first_name firstName,middle_name middleName,last_name lastName,share_percentage sharePercentage FROM ${CRM.frozenFapLegalStakeholders} WHERE frozen_deed_id=? ORDER BY id`,
          [deed.id],
        )
      : [];
    const rows = (table: string, order: string) => q(`SELECT * FROM ${table} WHERE fap_freeze_id=? ORDER BY ${order}`, [h.id]);
    const sheet = sheetFields({
      header: h,
      proposal: p,
      stakeholders: deed ? await q(`SELECT * FROM ${CRM.frozenFapLegalStakeholders} WHERE frozen_deed_id=? ORDER BY id`, [deed.id]) : [],
      purposes: await rows(CRM.frozenFapFinancingPurposes, 'id'),
      projects: await rows(CRM.frozenFapProjectContracts, 'row_position,id'),
      banks: await rows(CRM.frozenFapBankFacilities, 'row_position,id'),
      requirements: await rows(CRM.frozenFapDocRequirements, 'id'),
      statements: await rows(CRM.frozenFapFinancialStatements, 'fiscal_year'),
      purposeOptions: await q(`SELECT param_key,label FROM ${CRM.masterFinancingPurposeOptions} WHERE is_active=1 AND is_visible=1 AND param_key IS NOT NULL ORDER BY sort_order`, []),
      requirementOptions: await q(`SELECT param_key,label FROM ${CRM.masterFapDocumentRequirements} WHERE is_active=1 AND is_visible=1 AND param_key IS NOT NULL ORDER BY sort_order`, []),
      segmentationOptions: await q(`SELECT code,param_key,name AS label FROM ${CRM.masterSegmentation} WHERE is_active=1 AND is_visible=1 AND param_key IS NOT NULL ORDER BY sort_order,created_at,id`, []),
      mainBusinessOptions: await q(`SELECT code,param_key,name AS label FROM ${CRM.masterMainBusiness} WHERE is_active=1 AND is_visible=1 AND param_key IS NOT NULL ORDER BY sort_order,created_at,id`, []),
    });
    return {
      sheet,
      freezeId: h.id as string,
      frozenAt: h.frozen_at,
      applicationDate: day(h.application_date),
      branchCode: h.branch_name || h.branch_code,
      branchRawCode: h.branch_code,
      customerStatus: h.customer_category,
      companyType: h.business_category_code,
      companyName: h.company_name,
      nib: h.nib,
      npwp: h.npwp,
      companyAddress: h.company_address,
      city: h.city_name,
      province: h.province_name,
      postalCode: h.postal_code,
      phoneFax: h.phone_fax,
      email: h.company_email,
      website: h.website,
      mainBusiness: h.main_business,
      establishmentActNo: h.establishment_act_no,
      establishmentDate: day(h.establishment_date),
      experienceYears: h.experience_years,
      experienceMonths: h.experience_months,
      latestDeedNo: h.latest_deed_no,
      latestDeedDate: day(h.latest_deed_date),
      repaymentSource: h.repayment_source,
      locationStatus: h.premise_status_code,
      pic: {picName: pic.pic_name, position: pic.position_name, phone: pic.phone, email: pic.email, currentAddress: pic.current_address, city: pic.city_name, province: pic.province_name, postalCode: pic.postal_code},
      proposal: {
        financingValue: amount(p.financing_value),
        downPaymentValue: amount(p.down_payment_value),
        tenorMonths: p.tenor_months,
        interestRate: amount(p.interest_rate),
        facilityPurpose: p.facility_purpose_code,
        financingMethod: p.financing_method_code,
        paymentMethod: p.payment_timing_code,
        currency: p.currency_code,
        applicationSource: p.application_source_code,
      },
      stakeholders: people.map((x: any) => ({...x, sharePercentage: amount(x.sharePercentage)})),
    };
  }

  /** Active segmentation and main business checkboxes from Master Data for OCR cell extraction. */
  async masterCheckboxOptions(): Promise<{param_key: string; label: string}[]> {
    const [segRows] = await this.db.pool.query<any[]>(
      `SELECT param_key, name AS label FROM ${CRM.masterSegmentation} WHERE is_active=1 AND is_visible=1 AND param_key IS NOT NULL ORDER BY sort_order, created_at, id`,
    );
    const [bizRows] = await this.db.pool.query<any[]>(
      `SELECT param_key, name AS label FROM ${CRM.masterMainBusiness} WHERE is_active=1 AND is_visible=1 AND param_key IS NOT NULL ORDER BY sort_order, created_at, id`,
    );
    return [...segRows, ...bizRows].map(r => ({param_key: String(r.param_key), label: String(r.label || '')}));
  }

  /** Removes the snapshots made when a signed FAP file was uploaded (UPLOADED), for a file thrown away before it was submitted. */
  async dropUploaded(fileId: string) {
    await this.db.transaction(async conn => {
      const [heads] = await conn.query<any[]>(
        `SELECT id,source_application_id,application_freeze_id FROM ${CRM.frozenFapApplications} WHERE uploaded_fap_file_id=? AND status_code_at_freeze='UPLOADED'`,
        [fileId],
      );
      if (!heads.length) return;
      const ids = heads.map(h => h.id);
      // children first (the stakeholders and remark categories point at the frozen deeds)
      for (const table of [
        CRM.frozenFapLegalDeedRemarkCategories, CRM.frozenFapLegalStakeholders,
        CRM.frozenFapOcrDiscrepancies, CRM.frozenFapBankFacilities, CRM.frozenFapDocRequirements, CRM.frozenFapEquipmentUnits,
        CRM.frozenFapFinancialStatements, CRM.frozenFapFinancingProposals, CRM.frozenFapFinancingPurposes,
        CRM.frozenFapPrimaryContacts, CRM.frozenFapProjectContracts, CRM.frozenFapLegalDeeds,
      ])
        await conn.query(`DELETE FROM ${table} WHERE fap_freeze_id IN (?)`, [ids]);
      await conn.query(`DELETE FROM ${CRM.frozenFapApplications} WHERE id IN (?)`, [ids]);
      const app = heads[0].source_application_id;
      // the application snapshot made with the upload goes too (nothing else points to it: it is the FAP freeze's own)
      await this.applicationFreeze.remove(conn, app, heads.map(h => h.application_freeze_id).filter(Boolean));
      await conn.query(
        `UPDATE ${CRM.frozenFapApplications} f JOIN (SELECT MAX(freeze_version) v FROM ${CRM.frozenFapApplications} WHERE source_application_id=?) m
         SET f.is_latest_freeze=(f.freeze_version=m.v) WHERE f.source_application_id=?`,
        [app, app],
      );
    });
  }

  /**
   * Every submitted or decided freeze of an application, newest first, each with its sections. The freezes made at an upload (UPLOADED) are not
   * listed: they are the data a signed FAP is compared with, not a version of the archive.
   */
  async list(applicationId: string) {
    const [heads] = await this.db.pool.query<any[]>(
      `SELECT * FROM ${CRM.frozenFapApplications} WHERE source_application_id=? AND status_code_at_freeze<>'UPLOADED' ORDER BY freeze_version DESC`,
      [applicationId],
    );
    return Promise.all(heads.map(h => this.assemble(h)));
  }

  private async assemble(head: any) {
    const rows = async (table: string, order = 'id') => {
      const [r] = await this.db.pool.query<any[]>(`SELECT * FROM ${table} WHERE fap_freeze_id=? ORDER BY ${order}`, [head.id]);
      const who = await userNames(r.flatMap(x => Object.keys(x).filter(k => k.endsWith('_by')).map(k => x[k])));
      // the user columns of a snapshot are read as names
      return r.map(({fap_freeze_id, source_application_id, ...rest}: any) =>
        Object.fromEntries(Object.entries(rest).map(([k, v]) => [k, k.endsWith('_by') ? who(v) : v])),
      ) as any[];
    };
    // what belongs to the whole application (approvals, stages, groups, document checklists and files) is read from the application snapshot
    const appRows = async (table: string, order = 'id') => {
      const [r] = await this.db.pool.query<any[]>(`SELECT * FROM ${table} WHERE application_freeze_id=? ORDER BY ${order}`, [head.application_freeze_id]);
      return r.map(({application_freeze_id, source_application_id, ...rest}: any) => rest) as any[];
    };
    const [
      primaryContacts, financingPurposes, projectContracts, bankFacilities, financingProposals,
      equipmentUnits, docRequirements, financialStatements, deeds, remarkCategories, stakeholders, documentChecklists,
      discrepancies, documentFiles, groupProgress, stageProgress, approvalSteps,
    ] = await Promise.all([
      rows(CRM.frozenFapPrimaryContacts),
      rows(CRM.frozenFapFinancingPurposes),
      rows(CRM.frozenFapProjectContracts, 'row_position'),
      rows(CRM.frozenFapBankFacilities, 'row_position'),
      rows(CRM.frozenFapFinancingProposals),
      rows(CRM.frozenFapEquipmentUnits, 'row_position'),
      rows(CRM.frozenFapDocRequirements),
      rows(CRM.frozenFapFinancialStatements, 'fiscal_year'),
      rows(CRM.frozenFapLegalDeeds, 'deed_date'),
      rows(CRM.frozenFapLegalDeedRemarkCategories),
      rows(CRM.frozenFapLegalStakeholders),
      appRows(CRM.frozenApplicationDocumentChecklists),
      rows(CRM.frozenFapOcrDiscrepancies),
      appRows(CRM.frozenApplicationDocumentFiles, 'uploaded_at,id'),
      appRows(CRM.frozenApplicationGroupProgress, 'sort_order'),
      appRows(CRM.frozenApplicationStageProgress, 'sort_order'),
      appRows(CRM.frozenApplicationApprovalSteps, 'scope_type,round_no,sort_order,code'),
    ]);
    // only the frozen copy is read: a later Re-scan or remarks edit of the same file never changes an archived version
    const shown = discrepancies.map((x: any) => ({section: x.section_name, field: x.cell_key, label: x.field_label, systemValue: x.system_value, ocrValue: x.ocr_value, resolution: x.resolution_status}));
    const remarks = head.comparison_remarks;
    let compared = shown.length > 0;
    if (head.uploaded_fap_file_id && !compared) {
      // no difference frozen: MATCHED when the file had been scanned, NOT_COMPARED when it had not
      const [[stored]] = await this.db.pool.query<any[]>(
        `SELECT id FROM ${CRM.fapDocumentOcrComparisons} WHERE document_file_id=? AND created_at<=? LIMIT 1`,
        [head.uploaded_fap_file_id, head.frozen_at],
      );
      compared = !!stored;
    }
    return {
      id: head.id,
      applicationFreezeId: head.application_freeze_id,
      freezeVersion: head.freeze_version,
      isLatest: !!head.is_latest_freeze,
      frozenAt: head.frozen_at,
      frozenByName: head.frozen_by_name,
      frozenByRole: head.frozen_by_role,
      stageCode: head.stage_code_at_freeze,
      statusCode: head.status_code_at_freeze,
      comparisonRemarks: remarks,
      decision: frozenDecision(head.status_code_at_freeze, approvalSteps, groupProgress),
      fapFile: head.uploaded_fap_file_name
        ? {id: head.uploaded_fap_file_id, name: head.uploaded_fap_file_name, path: head.uploaded_fap_file_path}
        : null,
      // NO_FILE: no signed FAP was uploaded; NOT_COMPARED: a file but no scan result; else what the scan found
      comparisonState: !head.uploaded_fap_file_id ? 'NO_FILE' : !compared ? 'NOT_COMPARED' : shown.length ? 'HAS_DIFFERENCES' : 'MATCHED',
      discrepancies: shown,
      snapshot: {
        application: head,
        primaryContacts,
        financingPurposes,
        projectContracts,
        bankFacilities,
        financingProposals,
        equipmentUnits,
        docRequirements,
        financialStatements,
        deeds: deeds.map((d: any) => ({
          ...d,
          remarkCategories: remarkCategories.filter((c: any) => c.frozen_deed_id === d.id),
          stakeholders: stakeholders.filter((s: any) => s.frozen_deed_id === d.id),
        })),
        documentChecklists: documentChecklists.map((c: any) => ({...c, files: documentFiles.filter((f: any) => f.frozen_checklist_id === c.id).map(({pdf_password_hash, ...f}: any) => ({...f, password_protected: !!pdf_password_hash}))})),
        groupProgress,
        stageProgress,
        approvalSteps,
      },
    };
  }
}
