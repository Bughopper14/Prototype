import crypto from 'node:crypto';
import {Injectable} from '@nestjs/common';
import type {PoolConnection} from 'mysql2/promise';
import {CRM} from '../../core/db/crm-tables';
import type {FreezeActor, FreezeResult} from '../freeze/application-freeze.repository';
import {readRows} from './store/form-reader';

type Conn = Pick<PoolConnection, 'execute' | 'query'>;
type Row = Record<string, any>;

async function insert(conn: Conn, table: string, row: Row) {
  const cols = Object.keys(row);
  await conn.execute(
    `INSERT INTO ${table} (${cols.join(',')}) VALUES (${cols.map(() => '?').join(',')})`,
    cols.map(c => (row[c] === undefined ? null : row[c])),
  );
}

/** The columns every live list row has that a frozen copy does not. */
const LIVE_ONLY = ['id', 'application_id', 'created_at', 'updated_at', 'deleted_at', 'created_by', 'updated_by'];
const without = (row: Row, drop: string[]) => Object.fromEntries(Object.entries(row).filter(([k]) => !drop.includes(k)));

/**
 * Pre-Analysis freeze: an immutable copy of the Pre-Analysis form (crm_frozen_preanalysis_*), made when its stage is submitted and again
 * when the approval of that stage is decided. It points to the application snapshot of the same moment (application_freeze_id), which holds
 * the approvals, stages, groups, document checklists and files. Master values are stored as literal codes and names, so later Master Data
 * changes do not alter the snapshot. Every freeze is a new version; the previous one stays and loses is_latest_freeze.
 *
 * The same class locks and unlocks the form (is_preanalysis_form_locked), the way the FAP form is locked when its stage is submitted.
 */
@Injectable()
export class PreAnalysisFreezeRepository {
  /** Submitted or approved: the form cannot be changed; rejected: it can be changed again. */
  async setLocked(conn: Conn, applicationId: string, locked: boolean) {
    await conn.execute(`UPDATE ${CRM.preanalysisForms} SET is_preanalysis_form_locked=? WHERE application_id=?`, [locked ? 1 : 0, applicationId]);
  }

  /** Freezes the form inside the caller's transaction. A Pre-Analysis that was never opened has no rows: the freeze then records the moment only. */
  async freeze(conn: Conn, applicationId: string, stageCode: string, actor: FreezeActor, result: FreezeResult, applicationFreezeId: string) {
    const stored = await readRows(conn, applicationId);
    const [[last]] = await conn.query<any[]>(`SELECT COALESCE(MAX(freeze_version),0) AS version FROM ${CRM.frozenPreanalysisForms} WHERE source_application_id=?`, [applicationId]);
    const version = Number(last.version) + 1;
    const freezeId = crypto.randomUUID();
    const base = {preanalysis_freeze_id: freezeId, source_application_id: applicationId};
    const [[context]] = await conn.query<any[]>(
      `SELECT a.application_number,a.workflow_freeze_id,fp.company_name,fp.fap_registration_number,COALESCE(NULLIF(fp.npwp,''),NULLIF(bp.npwp,'')) AS npwp
       FROM ${CRM.applications} a
       LEFT JOIN ${CRM.fapApplicationProfiles} fp ON fp.application_id=a.id
       LEFT JOIN ${CRM.masterBusinessPartners} bp ON bp.id=a.business_partner_id
       WHERE a.id=?`,
      [applicationId],
    );

    const nameOf = async (table: string) => new Map<string, {code: string; name: string}>(((await conn.query<any[]>(`SELECT id,code,name FROM ${table}`))[0] as any[]).map(r => [r.id, {code: r.code, name: r.name}]));
    const [statuses, recommendations, options, roles] = await Promise.all([
      nameOf(CRM.masterPreanalysisProjectStatuses),
      nameOf(CRM.masterPreanalysisRecommendations),
      nameOf(CRM.masterPreanalysisInvestmentOptions),
      nameOf(CRM.masterPreanalysisSignatoryRoles),
    ]);

    await conn.execute(`UPDATE ${CRM.frozenPreanalysisForms} SET is_latest_freeze=0 WHERE source_application_id=? AND is_latest_freeze=1`, [applicationId]);
    const h = stored?.rows.header;
    const status = h?.project_status_id ? statuses.get(h.project_status_id) : undefined;
    const recommendation = h?.recommendation_id ? recommendations.get(h.recommendation_id) : undefined;
    await insert(conn, CRM.frozenPreanalysisForms, {
      id: freezeId,
      source_application_id: applicationId,
      source_form_id: h?.id ?? null,
      application_number: context?.application_number,
      workflow_freeze_id: context?.workflow_freeze_id,
      freeze_version: version,
      is_latest_freeze: 1,
      stage_code_at_freeze: stageCode || '',
      status_code_at_freeze: result,
      application_freeze_id: applicationFreezeId,
      frozen_by_user_id: Number.isInteger(Number(actor.portalUserId)) && Number(actor.portalUserId) > 0 ? Number(actor.portalUserId) : null,
      frozen_by_name: String(actor.name || actor.username || 'User').slice(0, 150),
      frozen_by_role: (actor.displayRole || actor.role || null)?.slice(0, 30) ?? null,
      fap_registration_number: context?.fap_registration_number,
      company_name: context?.company_name,
      npwp: context?.npwp,
      ...(h
        ? {
            ...without(h, [...LIVE_ONLY, 'latest_freeze_version', 'is_preanalysis_form_locked', 'project_status_id', 'recommendation_id']),
            project_status_code: status?.code,
            project_status_name: status?.name,
            recommendation_code: recommendation?.code,
            recommendation_name: recommendation?.name,
          }
        : {}),
    });
    if (h) await conn.execute(`UPDATE ${CRM.preanalysisForms} SET latest_freeze_version=? WHERE id=?`, [version, h.id]);
    if (!stored) return {freezeId, version};

    const r = stored.rows;
    const copy = async (table: string, list: Row[], map: (row: Row) => Row = row => row, drop: string[] = []) => {
      for (const row of list) await insert(conn, table, {id: crypto.randomUUID(), ...base, ...without(map(row), [...LIVE_ONLY, ...drop])});
    };
    // parents first: a child points at the id its parent got in the frozen copy
    const frozenId = new Map<string, string>();
    const copyParents = async (table: string, list: Row[]) => {
      for (const row of list) {
        const id = crypto.randomUUID();
        frozenId.set(row.id, id);
        await insert(conn, table, {id, ...base, ...without(row, LIVE_ONLY)});
      }
    };
    const inOrder = (list: Row[]) => [...list].sort((a, b) => Number(a.row_position) - Number(b.row_position));

    await copy(CRM.frozenPreanalysisInvestmentChoices, r.choices, c => ({...c, option_code: options.get(c.option_id)?.code, option_name: options.get(c.option_id)?.name}), ['option_id']);
    await copyParents(CRM.frozenPreanalysisProjectGroups, inOrder(r.groups));
    await copy(CRM.frozenPreanalysisProjects, inOrder(r.projects), p => ({...p, frozen_group_id: frozenId.get(p.group_id)}), ['group_id']);
    await copyParents(CRM.frozenPreanalysisGroupEntities, inOrder(r.entities));
    await copy(CRM.frozenPreanalysisEntityShareholders, inOrder(r.shareholders), s => ({...s, frozen_entity_id: frozenId.get(s.entity_id)}), ['entity_id']);
    await copy(CRM.frozenPreanalysisUbos, inOrder(r.ubos));
    await copy(CRM.frozenPreanalysisMilestones, inOrder(r.milestones));
    await copy(CRM.frozenPreanalysisUnitCompositions, inOrder(r.units));
    // a review is not tied to a group entity on the screen (it is keyed by the project head), so its entity stays empty
    const slikRows = inOrder(r.slik);
    for (const row of slikRows) frozenId.set(row.id, crypto.randomUUID());
    for (const row of slikRows)
      await insert(conn, CRM.frozenPreanalysisSlikReviews, {id: frozenId.get(row.id), ...base, ...without({...row, frozen_entity_id: row.entity_id ? frozenId.get(row.entity_id) : null}, [...LIVE_ONLY, 'entity_id'])});
    await copy(CRM.frozenPreanalysisLenderExposures, inOrder(r.lenders), l => ({...l, frozen_slik_review_id: l.slik_review_id ? frozenId.get(l.slik_review_id) : null}), ['slik_review_id']);
    await copy(CRM.frozenPreanalysisSuggestions, inOrder(r.suggestions));
    await copy(CRM.frozenPreanalysisCompetitors, inOrder(r.competitors));
    await copy(CRM.frozenPreanalysisSignatories, inOrder(r.signatories), s => ({...s, role_code: roles.get(s.role_id)?.code, role_name: roles.get(s.role_id)?.name}), ['role_id']);
    return {freezeId, version};
  }
}
