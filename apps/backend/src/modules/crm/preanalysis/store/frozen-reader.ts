/**
 * Reads a frozen Pre-Analysis (crm_frozen_preanalysis_*) back into the object the screens read, so the signed document can be compared with the
 * data of the moment it was uploaded. The frozen rows keep master values as literal code + name; `fromRows` works with master ids, so here the
 * code takes the place of the id (the masters map code -> code) and the frozen names are returned next to the form.
 */
import {CRM} from '../../../../core/db/crm-tables';
import type {DocNames} from '../comparison/pa-doc-fields';
import {fromRows, type PaMasters, type PaRows} from './form-mapping';
import type {Queryable} from './form-reader';

export type FrozenPreAnalysis = {
  freezeId: string;
  frozenAt: Date | string;
  statusAtFreeze: string;
  signedFileId: string | null;
  /** The form as the screens read it. */
  form: Record<string, any>;
  /** The master names the printed document shows instead of codes. */
  names: DocNames & {projectStatus: string; recommendation: string; investmentOptions: Record<string, string>};
};

/** The frozen Pre-Analysis that was made for one signed file (the UPLOADED one first), or null when the file has none. */
export async function readFrozenFormOf(q: Queryable, fileId: string): Promise<FrozenPreAnalysis | null> {
  const [heads] = await q.query(
    `SELECT * FROM ${CRM.frozenPreanalysisForms} WHERE signed_document_file_id=? ORDER BY status_code_at_freeze='UPLOADED' DESC, freeze_version LIMIT 1`,
    [fileId],
  );
  return heads[0] ? readFrozenForm(q, heads[0]) : null;
}

/** One frozen Pre-Analysis by its id. */
export async function readFrozenFormById(q: Queryable, freezeId: string): Promise<FrozenPreAnalysis | null> {
  const [heads] = await q.query(`SELECT * FROM ${CRM.frozenPreanalysisForms} WHERE id=?`, [freezeId]);
  return heads[0] ? readFrozenForm(q, heads[0]) : null;
}

async function readFrozenForm(q: Queryable, head: Record<string, any>): Promise<FrozenPreAnalysis> {
  const list = async (table: string) => (await q.query(`SELECT * FROM ${table} WHERE preanalysis_freeze_id=?`, [head.id]))[0] as any[];
  const [groups, projects, choices, ubos, milestones, units, slik, lenders, suggestions, competitors, signatories] = await Promise.all([
    list(CRM.frozenPreanalysisProjectGroups),
    list(CRM.frozenPreanalysisProjects),
    list(CRM.frozenPreanalysisInvestmentChoices),
    list(CRM.frozenPreanalysisUbos),
    list(CRM.frozenPreanalysisMilestones),
    list(CRM.frozenPreanalysisUnitCompositions),
    list(CRM.frozenPreanalysisSlikReviews),
    list(CRM.frozenPreanalysisLenderExposures),
    list(CRM.frozenPreanalysisSuggestions),
    list(CRM.frozenPreanalysisCompetitors),
    list(CRM.frozenPreanalysisSignatories),
  ]);
  const rows: PaRows = {
    header: {...head, project_status_id: head.project_status_code ?? null, recommendation_id: head.recommendation_code ?? null},
    groups,
    projects: projects.map(p => ({...p, group_id: p.frozen_group_id})),
    choices: choices.map(c => ({...c, option_id: c.option_code})),
    ubos,
    milestones,
    units,
    slik,
    lenders: lenders.map(l => ({...l, slik_review_id: l.frozen_slik_review_id})),
    suggestions,
    competitors,
    signatories: signatories.map(s => ({...s, role_id: s.role_code})),
  };
  const roles = new Map<string, {code: string; name: string}>();
  for (const s of signatories) if (s.role_code) roles.set(String(s.role_code), {code: String(s.role_code), name: String(s.role_name ?? '')});
  const same = (values: unknown[]) => new Map<string, string>(values.filter(Boolean).map(v => [String(v), String(v)]));
  const masters: PaMasters = {
    projectStatus: same([head.project_status_code]),
    recommendation: same([head.recommendation_code]),
    option: same(choices.map(c => c.option_code)),
    optionOrder: new Map(((await q.query(`SELECT code,sort_order FROM ${CRM.masterPreanalysisInvestmentOptions}`))[0] as any[]).map(r => [String(r.code), Number(r.sort_order)])),
    role: roles,
  };
  const form = fromRows(rows, masters, {taxId: head.npwp, fapNumber: head.fap_registration_number});
  return {
    freezeId: head.id,
    frozenAt: head.frozen_at,
    statusAtFreeze: head.status_code_at_freeze,
    signedFileId: head.signed_document_file_id ?? null,
    form,
    names: {
      projectStatus: head.project_status_name ?? '',
      recommendation: head.recommendation_name ?? '',
      investmentOptions: Object.fromEntries(choices.filter(c => c.option_code).map(c => [String(c.option_code), String(c.option_name ?? c.option_code)])),
    },
  };
}
