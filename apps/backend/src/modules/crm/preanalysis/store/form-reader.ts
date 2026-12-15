/**
 * Reads the stored Pre-Analysis of an application into the object the screens (and the mandatory check) read. It only needs something that can run a
 * query, so the applications module can use it without importing the Pre-Analysis module.
 */
import {CRM} from '../../../../core/db/crm-tables';
import {fromRows, type PaMasters, type PaRows} from './form-mapping';

export type Queryable = {query: (sql: string, args?: unknown[]) => Promise<any>};

export type StoredRows = {
  rows: PaRows;
  /** Time of the last change (ISO, milliseconds) */
  version: string;
  changedBy: number | null;
  /** False when only auto-created on first GET (updated_by is still NULL). */
  hasUserSave: boolean;
  locked: boolean;
};

const iso = (v: unknown) => new Date(v as string).toISOString();
const live = (table: string) => `SELECT * FROM ${table} WHERE application_id=? AND deleted_at IS NULL`;

export async function readRows(q: Queryable, applicationId: string): Promise<StoredRows | null> {
  const [headers] = await q.query(`SELECT * FROM ${CRM.preanalysisForms} WHERE application_id=?`, [applicationId]);
  const header = headers[0];
  if (!header) return null;
  const list = async (table: string) => (await q.query(live(table), [applicationId]))[0] as any[];
  const [groups, projects, ubos, milestones, units, slik, lenders, suggestions, competitors, signatories] = await Promise.all([
    list(CRM.preanalysisProjectGroups),
    list(CRM.preanalysisProjects),
    list(CRM.preanalysisUbos),
    list(CRM.preanalysisMilestones),
    list(CRM.preanalysisUnitCompositions),
    list(CRM.preanalysisSlikReviews),
    list(CRM.preanalysisLenderExposures),
    list(CRM.preanalysisSuggestions),
    list(CRM.preanalysisCompetitors),
    list(CRM.preanalysisSignatories),
  ]);
  const [choices] = await q.query(`SELECT * FROM ${CRM.preanalysisInvestmentChoices} WHERE application_id=?`, [applicationId]);
  return {
    rows: {header, groups, projects, choices, ubos, milestones, units, slik, lenders, suggestions, competitors, signatories},
    version: iso(header.updated_at ?? header.created_at),
    changedBy: header.updated_by ?? header.created_by ?? null,
    hasUserSave: header.updated_by !== null && header.updated_by !== undefined,
    locked: Number(header.is_preanalysis_form_locked) === 1,
  };
}

/** The master rows the form refers to by id, as id -> code (and name for the signatory roles). */
export async function readMasters(q: Queryable): Promise<PaMasters> {
  const rows = async (table: string) => (await q.query(`SELECT id,code,name,${table === CRM.masterPreanalysisInvestmentOptions ? 'sort_order' : '0 AS sort_order'} FROM ${table}`))[0] as any[];
  const [status, recommendation, option, role] = await Promise.all([
    rows(CRM.masterPreanalysisProjectStatuses),
    rows(CRM.masterPreanalysisRecommendations),
    rows(CRM.masterPreanalysisInvestmentOptions),
    rows(CRM.masterPreanalysisSignatoryRoles),
  ]);
  return {
    projectStatus: new Map(status.map(r => [r.id, r.code])),
    recommendation: new Map(recommendation.map(r => [r.id, r.code])),
    option: new Map(option.map(r => [r.id, r.code])),
    optionOrder: new Map(option.map(r => [r.code, Number(r.sort_order)])),
    role: new Map(role.map(r => [r.id, {code: r.code, name: r.name}])),
  };
}

/** What the form shows of the application itself (it is not copied into the form): the NPWP and the FAP number. */
export async function readDerived(q: Queryable, applicationId: string) {
  const [rows] = await q.query(
    `SELECT COALESCE(NULLIF(fp.npwp,''),NULLIF(bp.npwp,'')) AS npwp,fp.fap_registration_number AS fap_number
     FROM ${CRM.applications} a
     LEFT JOIN ${CRM.fapApplicationProfiles} fp ON fp.application_id=a.id
     LEFT JOIN ${CRM.masterBusinessPartners} bp ON bp.id=a.business_partner_id
     WHERE a.id=?`,
    [applicationId],
  );
  return {taxId: (rows[0]?.npwp as string | null) ?? '', fapNumber: (rows[0]?.fap_number as string | null) ?? ''};
}

/** The form as the mandatory check reads it, or null when the application has none yet. The QA file itself is not read, only where it is stored (qaDocumentPath, empty without a file). */
export async function readPreAnalysisForm(q: Queryable, applicationId: string): Promise<Record<string, any> | null> {
  const stored = await readRows(q, applicationId);
  if (!stored) return null;
  const [masters, derived] = await Promise.all([readMasters(q), readDerived(q, applicationId)]);
  return {...fromRows(stored.rows, masters, derived), qaDocumentPath: stored.rows.header.qa_document_path ?? ''};
}
