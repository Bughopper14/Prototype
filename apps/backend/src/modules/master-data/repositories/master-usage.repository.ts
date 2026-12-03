import {Injectable} from '@nestjs/common';
import type {PoolConnection} from 'mysql2/promise';
import {CrmDatabase} from '../../../core/db/crm-database';
import {CRM} from '../../../core/db/crm-tables';
import {userName} from '../../../core/db/user-names';
import {Problem} from '../../../core/domain';

type Queryable = Pick<PoolConnection, 'query' | 'execute'>;

export interface MasterItemUsage {
  usedIn: number;
  updatedAt: string | null;
  createdAt: string | null;
  lastChangedAt: string | null;
}

export interface MasterGroupUsageResponse {
  groupKey: string;
  hasActiveToggle: boolean;
  items: Record<string, MasterItemUsage>;
}

export interface MasterOverviewMeta {
  lastChangedAt: string | null;
  lastChangedBy: string | null;
  approvalsCount: number;
}

export interface MasterItemUsageApplication {
  id: string;
  applicationNumber: string;
  companyName: string;
  status: 'Approved' | 'In progress';
}

export interface MasterItemUsageDetails {
  groupKey: string;
  value: string;
  name: string;
  usedIn: number;
  inProgressCount: number;
  applications: MasterItemUsageApplication[];
  businessPartnersCount: number;
  childItemsCount: number;
  childLabel: string | null;
  workflowDocsCount: number;
  canDelete: boolean;
  blockReasons: string[];
}

interface RefQuerySpec {
  table: string;
  fkColumn: string;
  extraWhere?: string;
}

interface ChildCheckSpec {
  table: string;
  fkColumn: string;
  label: string;
}

interface GroupSpec {
  table: string;
  keyColumn: 'code' | 'id' | 'postal_code';
  hasActiveToggle: boolean;
  refs?: RefQuerySpec[];
  partnerFkColumn?: string;
  childChecks?: ChildCheckSpec[];
  customUsage?: (db: CrmDatabase | Queryable) => Promise<Map<string, number>>;
  customAppIds?: (q: Queryable, masterId: string, value: string) => Promise<string[]>;
}

/** Master tables that track updated_at / updated_by / created_at / created_by for overview metadata. */
const OVERVIEW_CHANGE_TABLES = [
  CRM.masterBranches,
  CRM.masterBusinessCategories,
  CRM.masterIndustrySegments,
  CRM.masterBusinessRoles,
  CRM.masterPicPositions,
  CRM.masterPremiseStatuses,
  CRM.masterCountries,
  CRM.masterProvinces,
  CRM.masterCities,
  CRM.masterDistricts,
  CRM.masterPostalCodes,
  CRM.masterVillages,
  CRM.masterFinancialInstitutions,
  CRM.masterProjectRoles,
  CRM.masterApplicationSources,
  CRM.masterEquipmentCategories,
  CRM.masterEquipmentBrands,
  CRM.masterEquipmentTypes,
  CRM.masterEquipmentModels,
  CRM.masterEquipmentAssets,
  CRM.masterFacilityPurposes,
  CRM.masterFinancingMethods,
  CRM.masterCurrencies,
  CRM.masterPaymentTimings,
  CRM.masterFapDocumentRequirements,
  CRM.masterLegalRemarkCategories,
  CRM.masterLegalRepresentativeTypes,
  CRM.masterLegalDesignations,
  CRM.masterStakeholderPositions,
  CRM.masterDocumentTypes,
  CRM.masterPreanalysisInvestmentOptions,
  CRM.masterApprovals,
] as const;

const ACTIVE_PROPOSAL_WHERE = 'r.deleted_at IS NULL AND COALESCE(r.is_active, 1) = 1';
const ACTIVE_STAKEHOLDER_WHERE = 'r.deleted_at IS NULL AND COALESCE(r.is_active, 1) = 1';

const GROUP_SPECS: Record<string, GroupSpec> = {
  branchCode: {
    table: CRM.masterBranches,
    keyColumn: 'code',
    hasActiveToggle: true,
    partnerFkColumn: 'branch_id',
    customUsage: async db => countBranches(db),
    customAppIds: async (q, masterId) => {
      const [rows] = await q.query<any[]>(
        `SELECT DISTINCT id AS app_id FROM ${CRM.applications} WHERE branch_id = ? AND deleted_at IS NULL`,
        [masterId],
      );
      return rows.map(r => String(r.app_id));
    },
  },
  companyType: {
    table: CRM.masterBusinessCategories,
    keyColumn: 'code',
    hasActiveToggle: true,
    partnerFkColumn: 'business_category_id',
    refs: [{table: CRM.fapApplicationProfiles, fkColumn: 'business_category_id'}],
  },
  industrySegment: {
    table: CRM.masterIndustrySegments,
    keyColumn: 'code',
    hasActiveToggle: true,
    partnerFkColumn: 'industry_segment_id',
    refs: [{table: CRM.fapApplicationProfiles, fkColumn: 'industry_segment_id'}],
  },
  businessRole: {
    table: CRM.masterBusinessRoles,
    keyColumn: 'code',
    hasActiveToggle: true,
    partnerFkColumn: 'business_role_id',
    refs: [{table: CRM.fapApplicationProfiles, fkColumn: 'business_role_id'}],
  },
  position: {
    table: CRM.masterPicPositions,
    keyColumn: 'code',
    hasActiveToggle: true,
    refs: [{table: CRM.fapPrimaryContacts, fkColumn: 'position_id'}],
  },
  locationStatus: {
    table: CRM.masterPremiseStatuses,
    keyColumn: 'code',
    hasActiveToggle: true,
    partnerFkColumn: 'premise_status_id',
    refs: [{table: CRM.fapApplicationProfiles, fkColumn: 'premise_status_id'}],
  },
  projectRole: {
    table: CRM.masterProjectRoles,
    keyColumn: 'code',
    hasActiveToggle: true,
    refs: [{table: CRM.fapProjectContracts, fkColumn: 'project_role_id', extraWhere: 'r.deleted_at IS NULL'}],
  },
  applicationSource: {
    table: CRM.masterApplicationSources,
    keyColumn: 'code',
    hasActiveToggle: true,
    refs: [{table: CRM.fapFinancingProposals, fkColumn: 'application_source_id', extraWhere: ACTIVE_PROPOSAL_WHERE}],
  },
  unitCategory: {
    table: CRM.masterEquipmentCategories,
    keyColumn: 'code',
    hasActiveToggle: true,
    refs: [{table: CRM.fapEquipmentUnits, fkColumn: 'unit_category_id', extraWhere: 'r.deleted_at IS NULL'}],
    childChecks: [{table: CRM.masterEquipmentBrands, fkColumn: 'category_id', label: 'brands'}],
  },
  brand: {
    table: CRM.masterEquipmentBrands,
    keyColumn: 'code',
    hasActiveToggle: true,
    refs: [{table: CRM.fapEquipmentUnits, fkColumn: 'brand_id', extraWhere: 'r.deleted_at IS NULL'}],
    childChecks: [{table: CRM.masterEquipmentTypes, fkColumn: 'brand_id', label: 'types'}],
  },
  unitType: {
    table: CRM.masterEquipmentTypes,
    keyColumn: 'code',
    hasActiveToggle: true,
    refs: [{table: CRM.fapEquipmentUnits, fkColumn: 'unit_type_id', extraWhere: 'r.deleted_at IS NULL'}],
    childChecks: [{table: CRM.masterEquipmentModels, fkColumn: 'type_id', label: 'models'}],
  },
  modelName: {
    table: CRM.masterEquipmentModels,
    keyColumn: 'code',
    hasActiveToggle: true,
    refs: [{table: CRM.fapEquipmentUnits, fkColumn: 'model_id', extraWhere: 'r.deleted_at IS NULL'}],
    childChecks: [{table: CRM.masterEquipmentAssets, fkColumn: 'model_id', label: 'assets'}],
  },
  assetName: {
    table: CRM.masterEquipmentAssets,
    keyColumn: 'code',
    hasActiveToggle: true,
    refs: [{table: CRM.fapEquipmentUnits, fkColumn: 'asset_id', extraWhere: 'r.deleted_at IS NULL'}],
  },
  facilityPurpose: {
    table: CRM.masterFacilityPurposes,
    keyColumn: 'code',
    hasActiveToggle: true,
    childChecks: [
      {table: CRM.masterFinancingPurposeOptions, fkColumn: 'facility_purpose_id', label: 'purpose options'},
    ],
    customUsage: async db => countFacilityPurposes(db),
    customAppIds: async (q, masterId) => {
      const [rows] = await q.query<any[]>(
        `SELECT DISTINCT u.app_id FROM (
           SELECT r.application_id AS app_id
           FROM ${CRM.fapFinancingProposals} r
           JOIN ${CRM.applications} a ON a.id = r.application_id AND a.deleted_at IS NULL
           WHERE r.facility_purpose_id = ? AND ${ACTIVE_PROPOSAL_WHERE}
           UNION ALL
           SELECT r.application_id AS app_id
           FROM ${CRM.fapFinancingPurposes} r
           JOIN ${CRM.applications} a ON a.id = r.application_id AND a.deleted_at IS NULL
           JOIN ${CRM.masterFinancingPurposeOptions} o ON o.id = r.purpose_option_id
           WHERE o.facility_purpose_id = ? AND r.is_selected = 1
         ) u`,
        [masterId, masterId],
      );
      return rows.map(r => String(r.app_id));
    },
  },
  remarkCategoryId: {
    table: CRM.masterLegalRemarkCategories,
    keyColumn: 'code',
    hasActiveToggle: true,
    customUsage: async db => countDeedRemarkCategories(db),
    customAppIds: async (q, masterId) => {
      const [rows] = await q.query<any[]>(
        `SELECT DISTINCT d.application_id AS app_id
         FROM ${CRM.fapLegalDeedRemarkCategories} r
         JOIN ${CRM.fapLegalDeeds} d ON d.id = r.deed_id AND d.deleted_at IS NULL
         JOIN ${CRM.applications} a ON a.id = d.application_id AND a.deleted_at IS NULL
         WHERE r.remark_category_id = ?`,
        [masterId],
      );
      return rows.map(r => String(r.app_id));
    },
  },
  representativeType: {
    table: CRM.masterLegalRepresentativeTypes,
    keyColumn: 'code',
    hasActiveToggle: true,
    refs: [{table: CRM.fapLegalStakeholders, fkColumn: 'representative_type_id', extraWhere: ACTIVE_STAKEHOLDER_WHERE}],
  },
  designation: {
    table: CRM.masterLegalDesignations,
    keyColumn: 'code',
    hasActiveToggle: true,
    refs: [{table: CRM.fapLegalStakeholders, fkColumn: 'designation_id', extraWhere: ACTIVE_STAKEHOLDER_WHERE}],
  },
  positions: {
    table: CRM.masterStakeholderPositions,
    keyColumn: 'code',
    hasActiveToggle: true,
    refs: [{table: CRM.fapLegalStakeholders, fkColumn: 'position_id', extraWhere: ACTIVE_STAKEHOLDER_WHERE}],
  },
  financingMethod: {
    table: CRM.masterFinancingMethods,
    keyColumn: 'code',
    hasActiveToggle: true,
    refs: [{table: CRM.fapFinancingProposals, fkColumn: 'financing_method_id', extraWhere: ACTIVE_PROPOSAL_WHERE}],
  },
  currency: {
    table: CRM.masterCurrencies,
    keyColumn: 'code',
    hasActiveToggle: true,
    refs: [
      {table: CRM.fapFinancingProposals, fkColumn: 'currency_id', extraWhere: ACTIVE_PROPOSAL_WHERE},
      {table: CRM.fapBankFacilities, fkColumn: 'currency_id', extraWhere: 'r.deleted_at IS NULL'},
    ],
  },
  paymentMethod: {
    table: CRM.masterPaymentTimings,
    keyColumn: 'code',
    hasActiveToggle: true,
    refs: [{table: CRM.fapFinancingProposals, fkColumn: 'payment_timing_id', extraWhere: ACTIVE_PROPOSAL_WHERE}],
  },
  preanInvestmentPlanOptions: {
    table: CRM.masterPreanalysisInvestmentOptions,
    keyColumn: 'code',
    hasActiveToggle: true,
    customUsage: async db => countInvestmentPlanOptions(db),
    customAppIds: async (q, _masterId, value) => findInvestmentPlanAppIds(q, value),
  },
  country: {
    table: CRM.masterCountries,
    keyColumn: 'code',
    hasActiveToggle: true,
    partnerFkColumn: 'country_id',
    refs: locationRefs('country_id'),
    childChecks: [{table: CRM.masterProvinces, fkColumn: 'country_id', label: 'provinces'}],
  },
  province: {
    table: CRM.masterProvinces,
    keyColumn: 'id',
    hasActiveToggle: true,
    partnerFkColumn: 'province_id',
    refs: locationRefs('province_id'),
    childChecks: [{table: CRM.masterCities, fkColumn: 'province_id', label: 'cities'}],
  },
  city: {
    table: CRM.masterCities,
    keyColumn: 'id',
    hasActiveToggle: true,
    partnerFkColumn: 'city_id',
    refs: locationRefs('city_id'),
    childChecks: [
      {table: CRM.masterDistricts, fkColumn: 'city_id', label: 'districts'},
    ],
  },
  district: {
    table: CRM.masterDistricts,
    keyColumn: 'id',
    hasActiveToggle: true,
    partnerFkColumn: 'district_id',
    refs: locationRefs('district_id'),
    childChecks: [{table: CRM.masterVillages, fkColumn: 'district_id', label: 'villages'}],
  },
  village: {
    table: CRM.masterVillages,
    keyColumn: 'id',
    hasActiveToggle: true,
    partnerFkColumn: 'village_id',
    refs: locationRefs('village_id'),
    childChecks: [{table: CRM.masterPostalCodes, fkColumn: 'village_id', label: 'ZIP codes'}],
  },
  postalCode: {
    table: CRM.masterPostalCodes,
    keyColumn: 'postal_code',
    hasActiveToggle: true,
    partnerFkColumn: 'postal_code_id',
    refs: locationRefs('postal_code_id'),
  },
  bankOrFinInstitution: {
    table: CRM.masterFinancialInstitutions,
    keyColumn: 'code',
    hasActiveToggle: true,
    refs: [{table: CRM.fapBankFacilities, fkColumn: 'financial_institution_id', extraWhere: 'r.deleted_at IS NULL'}],
  },
  documents: {
    table: CRM.masterDocumentTypes,
    keyColumn: 'code',
    hasActiveToggle: false,
    customUsage: async db => countDocuments(db),
    customAppIds: async (q, masterId, value) => {
      const [rows] = await q.query<any[]>(
        `SELECT DISTINCT u.app_id FROM (
           SELECT c.application_id AS app_id
           FROM ${CRM.applicationDocumentChecklists} c
           JOIN ${CRM.applications} a ON a.id = c.application_id AND a.deleted_at IS NULL
           WHERE c.document_type_id = ? OR c.document_code = ?
           UNION ALL
           SELECT o.application_id AS app_id
           FROM ${CRM.applicationDocumentOverrides} o
           JOIN ${CRM.applications} a ON a.id = o.application_id AND a.deleted_at IS NULL
           WHERE o.document_type_id = ? OR o.document_code = ?
         ) u`,
        [masterId, value, masterId, value],
      );
      return rows.map(r => String(r.app_id));
    },
  },
};

function locationRefs(fkColumn: string): RefQuerySpec[] {
  return [
    {table: CRM.fapApplicationProfiles, fkColumn},
    {table: CRM.fapPrimaryContacts, fkColumn},
    {table: CRM.fapLegalStakeholders, fkColumn, extraWhere: ACTIVE_STAKEHOLDER_WHERE},
  ];
}

function dbOf(connOrDb: CrmDatabase | Queryable): Queryable {
  return 'pool' in connOrDb ? connOrDb.pool : connOrDb;
}

function toIso(value: unknown): string | null {
  if (!value) return null;
  const date = value instanceof Date ? value : new Date(String(value));
  return Number.isNaN(date.getTime()) ? null : date.toISOString();
}

function rowsToUsageMap(rows: any[]): Map<string, number> {
  const map = new Map<string, number>();
  for (const row of rows) {
    if (row.k !== null && row.k !== undefined) {
      map.set(String(row.k), Number(row.n || 0));
    }
  }
  return map;
}

async function countBranches(db: CrmDatabase | Queryable): Promise<Map<string, number>> {
  const [rows] = await dbOf(db).query<any[]>(
    `SELECT m.code AS k, COUNT(DISTINCT a.id) AS n
     FROM ${CRM.applications} a
     JOIN ${CRM.masterBranches} m ON m.id = a.branch_id
     WHERE a.deleted_at IS NULL
     GROUP BY m.code`,
  );
  return rowsToUsageMap(rows);
}

async function countFacilityPurposes(db: CrmDatabase | Queryable): Promise<Map<string, number>> {
  const [rows] = await dbOf(db).query<any[]>(
    `SELECT u.k, COUNT(DISTINCT u.app_id) AS n FROM (
       SELECT m.code AS k, r.application_id AS app_id
       FROM ${CRM.fapFinancingProposals} r
       JOIN ${CRM.applications} a ON a.id = r.application_id AND a.deleted_at IS NULL
       JOIN ${CRM.masterFacilityPurposes} m ON m.id = r.facility_purpose_id
       WHERE ${ACTIVE_PROPOSAL_WHERE}
       UNION ALL
       SELECT m.code AS k, r.application_id AS app_id
       FROM ${CRM.fapFinancingPurposes} r
       JOIN ${CRM.applications} a ON a.id = r.application_id AND a.deleted_at IS NULL
       JOIN ${CRM.masterFinancingPurposeOptions} o ON o.id = r.purpose_option_id
       JOIN ${CRM.masterFacilityPurposes} m ON m.id = o.facility_purpose_id
       WHERE r.is_selected = 1
     ) u
     GROUP BY u.k`,
  );
  return rowsToUsageMap(rows);
}

async function countDeedRemarkCategories(db: CrmDatabase | Queryable): Promise<Map<string, number>> {
  const [rows] = await dbOf(db).query<any[]>(
    `SELECT m.code AS k, COUNT(DISTINCT d.application_id) AS n
     FROM ${CRM.fapLegalDeedRemarkCategories} r
     JOIN ${CRM.fapLegalDeeds} d ON d.id = r.deed_id AND d.deleted_at IS NULL
     JOIN ${CRM.applications} a ON a.id = d.application_id AND a.deleted_at IS NULL
     JOIN ${CRM.masterLegalRemarkCategories} m ON m.id = r.remark_category_id
     GROUP BY m.code`,
  );
  return rowsToUsageMap(rows);
}

async function countDocuments(db: CrmDatabase | Queryable): Promise<Map<string, number>> {
  const [rows] = await dbOf(db).query<any[]>(
    `SELECT COALESCE(m.code, c.document_code) AS k, COUNT(DISTINCT c.application_id) AS n
     FROM ${CRM.applicationDocumentChecklists} c
     JOIN ${CRM.applications} a ON a.id = c.application_id AND a.deleted_at IS NULL
     LEFT JOIN ${CRM.masterDocumentTypes} m ON m.id = c.document_type_id
     WHERE COALESCE(m.code, c.document_code) IS NOT NULL
     GROUP BY k`,
  );
  return rowsToUsageMap(rows);
}

function parsePreanalysisCodes(formData: unknown): string[] {
  if (!formData) return [];
  try {
    const parsed = typeof formData === 'string' ? JSON.parse(formData) : formData;
    return Array.isArray((parsed as any)?.investmentPlanSelected) ? (parsed as any).investmentPlanSelected : [];
  } catch {
    return [];
  }
}

async function countInvestmentPlanOptions(db: CrmDatabase | Queryable): Promise<Map<string, number>> {
  const [rows] = await dbOf(db).query<any[]>(
    `SELECT pp.application_id, pp.form_data
     FROM ${CRM.prototypePreanalysis} pp
     JOIN ${CRM.applications} a ON a.id = pp.application_id AND a.deleted_at IS NULL`,
  );
  const perCodeApps = new Map<string, Set<string>>();
  for (const row of rows) {
    const appId = String(row.application_id);
    for (const code of parsePreanalysisCodes(row.form_data)) {
      const k = String(code || '').trim();
      if (!k) continue;
      let set = perCodeApps.get(k);
      if (!set) {
        set = new Set();
        perCodeApps.set(k, set);
      }
      set.add(appId);
    }
  }
  const counts = new Map<string, number>();
  for (const [k, set] of perCodeApps.entries()) counts.set(k, set.size);
  return counts;
}

async function findInvestmentPlanAppIds(q: Queryable, value: string): Promise<string[]> {
  const [rows] = await q.query<any[]>(
    `SELECT pp.application_id, pp.form_data
     FROM ${CRM.prototypePreanalysis} pp
     JOIN ${CRM.applications} a ON a.id = pp.application_id AND a.deleted_at IS NULL`,
  );
  const out: string[] = [];
  for (const row of rows) {
    const codes = parsePreanalysisCodes(row.form_data).map(c => String(c || '').trim());
    if (codes.includes(value)) out.push(String(row.application_id));
  }
  return out;
}

/**
 * Read-only usage & timestamp summary (plus safe delete checks) for Master Data overview,
 * category tables, edit drawers, and delete blocker warnings.
 */
@Injectable()
export class MasterUsageRepository {
  constructor(private readonly db: CrmDatabase) {}

  async overview(): Promise<MasterOverviewMeta> {
    const unionSql = OVERVIEW_CHANGE_TABLES.map(
      t =>
        `(SELECT COALESCE(updated_at, created_at) AS changed_at,
                 CASE WHEN updated_at IS NOT NULL THEN COALESCE(updated_by, created_by) ELSE COALESCE(created_by, updated_by) END AS changed_by
          FROM ${t}
          ORDER BY COALESCE(updated_at, created_at) DESC
          LIMIT 1)`,
    ).join(' UNION ALL ');
    const [latestRows] = await this.db.pool.query<any[]>(`${unionSql} ORDER BY changed_at DESC LIMIT 1`);
    const [[approvalCountRow]] = await this.db.pool.query<any[]>(`SELECT COUNT(*) AS n FROM ${CRM.masterApprovals}`);
    const latest = latestRows[0];
    return {
      lastChangedAt: toIso(latest?.changed_at),
      lastChangedBy: latest?.changed_by ? await userName(latest.changed_by, this.db.pool) : null,
      approvalsCount: Number(approvalCountRow?.n || 0),
    };
  }

  async groupUsage(groupKey: string): Promise<MasterGroupUsageResponse> {
    const spec = GROUP_SPECS[groupKey];
    if (!spec) {
      return {groupKey, hasActiveToggle: false, items: {}};
    }

    const [masterRows] = await this.db.pool.query<any[]>(
      `SELECT ${spec.keyColumn} AS k, updated_at, created_at FROM ${spec.table}`,
    );

    const counts = spec.customUsage
      ? await spec.customUsage(this.db)
      : await this.countFromRefs(spec.table, spec.keyColumn, spec.refs || []);

    const items: Record<string, MasterItemUsage> = {};
    for (const row of masterRows) {
      if (row.k === null || row.k === undefined) continue;
      const key = String(row.k);
      const updatedAt = toIso(row.updated_at);
      const createdAt = toIso(row.created_at);
      items[key] = {
        usedIn: counts.get(key) || 0,
        updatedAt,
        createdAt,
        lastChangedAt: updatedAt || createdAt,
      };
    }

    return {
      groupKey,
      hasActiveToggle: spec.hasActiveToggle,
      items,
    };
  }

  async itemDetails(
    groupKey: string,
    value: string,
    parentValue?: string,
    conn?: Queryable,
  ): Promise<MasterItemUsageDetails> {
    const q = conn || this.db.pool;
    const spec = GROUP_SPECS[groupKey];
    if (!spec) {
      throw new Problem(404, `Master data list "${groupKey}" was not found.`);
    }

    const row = await this.findMasterRow(q, spec, groupKey, value, parentValue);
    if (!row) {
      throw new Problem(404, `Master item "${value}" was not found in "${groupKey}".`);
    }

    const masterIds =
      groupKey === 'postalCode'
        ? await this.findPostalIds(q, value, parentValue)
        : [String(row.id)];
    const masterId = masterIds[0] || String(row.id);
    const name = String(row.name || value);

    const appIds = spec.customAppIds
      ? await spec.customAppIds(q, masterId, value)
      : await this.findRefAppIds(q, masterIds, spec.refs || []);

    const applications = await this.loadApplicationSummaries(q, appIds);
    const usedIn = applications.totalCount;
    const inProgressCount = applications.inProgressCount;

    let businessPartnersCount = 0;
    if (spec.partnerFkColumn && masterIds.length) {
      const idPlaceholders = masterIds.map(() => '?').join(',');
      const [[bpRow]] = await q.query<any[]>(
        `SELECT COUNT(*) AS n FROM ${CRM.masterBusinessPartners} WHERE ${spec.partnerFkColumn} IN (${idPlaceholders})`,
        masterIds,
      );
      businessPartnersCount = Number(bpRow?.n || 0);
    }

    let childItemsCount = 0;
    const childLabels: string[] = [];
    for (const child of spec.childChecks || []) {
      const [[childRow]] = await q.query<any[]>(
        `SELECT COUNT(*) AS n FROM ${child.table} WHERE ${child.fkColumn} = ?`,
        [masterId],
      );
      const cnt = Number(childRow?.n || 0);
      if (cnt > 0) {
        childItemsCount += cnt;
        childLabels.push(`${cnt} ${child.label}`);
      }
    }

    let workflowDocsCount = 0;
    if (groupKey === 'documents') {
      const [[wfRow]] = await q.query<any[]>(
        `SELECT COUNT(*) AS n FROM ${CRM.workflowStageDocuments} WHERE document_type_id = ? OR document_code = ?`,
        [masterId, value],
      );
      workflowDocsCount = Number(wfRow?.n || 0);
    }

    const isProtectedSystemDoc = groupKey === 'documents' && (value === 'NPWP-EKITAS' || value === 'LEGAL-OPINION');

    const blockReasons: string[] = [];
    if (usedIn > 0) blockReasons.push(usedIn === 1 ? '1 application' : `${usedIn} applications`);
    if (businessPartnersCount > 0) {
      blockReasons.push(
        businessPartnersCount === 1 ? '1 customer record' : `${businessPartnersCount} customer records`,
      );
    }
    if (childItemsCount > 0 && childLabels.length) blockReasons.push(...childLabels);
    if (workflowDocsCount > 0) {
      blockReasons.push(workflowDocsCount === 1 ? '1 workflow stage' : `${workflowDocsCount} workflow stages`);
    }
    if (isProtectedSystemDoc) blockReasons.push('required by review workflow');

    return {
      groupKey,
      value,
      name,
      usedIn,
      inProgressCount,
      applications: applications.rows,
      businessPartnersCount,
      childItemsCount,
      childLabel: childLabels.length ? childLabels.join(', ') : null,
      workflowDocsCount,
      canDelete:
        usedIn === 0 &&
        businessPartnersCount === 0 &&
        childItemsCount === 0 &&
        workflowDocsCount === 0 &&
        !isProtectedSystemDoc,
      blockReasons,
    };
  }

  async deleteItemRow(conn: Queryable, groupKey: string, value: string, parentValue?: string) {
    const spec = GROUP_SPECS[groupKey];
    if (!spec) throw new Problem(404, `Master data list "${groupKey}" was not found.`);

    const row = await this.findMasterRow(conn, spec, groupKey, value, parentValue);
    if (!row) throw new Problem(404, `Master item "${value}" was not found.`);
    const targetIds =
      groupKey === 'postalCode' ? await this.findPostalIds(conn, value, parentValue) : [row.id];

    try {
      const idPlaceholders = targetIds.map(() => '?').join(',');
      await conn.execute(`DELETE FROM ${spec.table} WHERE id IN (${idPlaceholders})`, targetIds);
    } catch (e: any) {
      if (e?.errno === 1451 || e?.code === 'ER_ROW_IS_REFERENCED_2' || e?.sqlState === '23000') {
        throw new Problem(
          409,
          `"${row.name}" can't be deleted because it is still referenced by existing records. Deactivate it instead.`,
        );
      }
      throw e;
    }
  }

  private async findPostalIds(q: Queryable, postalCode: string, cityId?: string): Promise<string[]> {
    const [rows] = cityId
      ? await q.query<any[]>(
          `SELECT m.id
           FROM ${CRM.masterPostalCodes} m
           JOIN ${CRM.masterVillages} v ON v.id = m.village_id
           JOIN ${CRM.masterDistricts} d ON d.id = v.district_id
           WHERE m.postal_code = ? AND d.city_id = ?`,
          [postalCode, cityId],
        )
      : await q.query<any[]>(`SELECT id FROM ${CRM.masterPostalCodes} WHERE postal_code = ?`, [postalCode]);
    return rows.map(r => String(r.id));
  }

  private async findMasterRow(
    q: Queryable,
    spec: GroupSpec,
    groupKey: string,
    value: string,
    parentValue?: string,
  ): Promise<{id: string; name: string} | null> {
    const nameCol = groupKey === 'postalCode' ? 'postal_code AS name' : 'name';
    if (groupKey === 'postalCode' && parentValue) {
      const [rows] = await q.query<any[]>(
        `SELECT m.id, m.postal_code AS name
         FROM ${spec.table} m
         JOIN ${CRM.masterVillages} v ON v.id = m.village_id
         JOIN ${CRM.masterDistricts} d ON d.id = v.district_id
         WHERE m.postal_code = ? AND d.city_id = ?
         LIMIT 1`,
        [value, parentValue],
      );
      return rows[0] ? {id: String(rows[0].id), name: String(rows[0].name)} : null;
    }
    const [rows] = await q.query<any[]>(
      `SELECT id, ${nameCol} FROM ${spec.table} WHERE ${spec.keyColumn} = ? LIMIT 1`,
      [value],
    );
    return rows[0] ? {id: String(rows[0].id), name: String(rows[0].name)} : null;
  }

  private async countFromRefs(
    masterTable: string,
    keyColumn: GroupSpec['keyColumn'],
    refs: RefQuerySpec[],
  ): Promise<Map<string, number>> {
    if (!refs.length) return new Map();
    const parts = refs.map(
      ref =>
        `SELECT m.${keyColumn} AS k, r.application_id AS app_id
         FROM ${ref.table} r
         JOIN ${CRM.applications} a ON a.id = r.application_id AND a.deleted_at IS NULL
         JOIN ${masterTable} m ON m.id = r.${ref.fkColumn}
         WHERE r.${ref.fkColumn} IS NOT NULL${ref.extraWhere ? ` AND ${ref.extraWhere}` : ''}`,
    );
    const [rows] = await this.db.pool.query<any[]>(
      `SELECT u.k, COUNT(DISTINCT u.app_id) AS n FROM (${parts.join(' UNION ALL ')}) u GROUP BY u.k`,
    );
    return rowsToUsageMap(rows);
  }

  private async findRefAppIds(q: Queryable, masterIds: string | string[], refs: RefQuerySpec[]): Promise<string[]> {
    const ids = Array.isArray(masterIds) ? masterIds : [masterIds];
    if (!refs.length || !ids.length) return [];
    const idPlaceholders = ids.map(() => '?').join(',');
    const parts = refs.map(
      ref =>
        `SELECT r.application_id AS app_id
         FROM ${ref.table} r
         JOIN ${CRM.applications} a ON a.id = r.application_id AND a.deleted_at IS NULL
         WHERE r.${ref.fkColumn} IN (${idPlaceholders})${ref.extraWhere ? ` AND ${ref.extraWhere}` : ''}`,
    );
    const params = refs.flatMap(() => ids);
    const [rows] = await q.query<any[]>(
      `SELECT DISTINCT u.app_id FROM (${parts.join(' UNION ALL ')}) u`,
      params,
    );
    return rows.map(r => String(r.app_id));
  }

  private async loadApplicationSummaries(
    q: Queryable,
    rawIds: string[],
  ): Promise<{totalCount: number; inProgressCount: number; rows: MasterItemUsageApplication[]}> {
    const uniqueIds = [...new Set(rawIds.filter(Boolean))];
    if (!uniqueIds.length) return {totalCount: 0, inProgressCount: 0, rows: []};

    const placeholders = uniqueIds.map(() => '?').join(',');
    const [rows] = await q.query<any[]>(
      `SELECT a.id,
              COALESCE(NULLIF(a.application_number, ''), a.id) AS application_number,
              COALESCE(NULLIF(fp.company_name, ''), NULLIF(bp.company_name, ''), 'Unnamed customer') AS company_name,
              CASE
                WHEN EXISTS (SELECT 1 FROM ${CRM.applicationGroupProgress} gp WHERE gp.application_id = a.id)
                 AND NOT EXISTS (SELECT 1 FROM ${CRM.applicationGroupProgress} gp WHERE gp.application_id = a.id AND gp.approval_status <> 'APPROVED')
                THEN 'Approved'
                ELSE 'In progress'
              END AS app_status
       FROM ${CRM.applications} a
       LEFT JOIN ${CRM.fapApplicationProfiles} fp ON fp.application_id = a.id
       LEFT JOIN ${CRM.masterBusinessPartners} bp ON bp.id = a.business_partner_id
       WHERE a.id IN (${placeholders}) AND a.deleted_at IS NULL
       ORDER BY a.created_at DESC`,
      uniqueIds,
    );

    const mapped: MasterItemUsageApplication[] = rows.map(r => ({
      id: String(r.id),
      applicationNumber: String(r.application_number),
      companyName: String(r.company_name),
      status: r.app_status === 'Approved' ? 'Approved' : 'In progress',
    }));

    return {
      totalCount: mapped.length,
      inProgressCount: mapped.filter(r => r.status === 'In progress').length,
      rows: mapped.slice(0, 50),
    };
  }
}
