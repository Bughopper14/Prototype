import crypto from 'node:crypto';
import {businessToday} from '@liugong/shared';
import {Injectable} from '@nestjs/common';
import type {PoolConnection} from 'mysql2/promise';
import {CrmDatabase} from '../../../core/db/crm-database';
import {CRM} from '../../../core/db/crm-tables';
import {userNames} from '../../../core/db/user-names';
import {ApplicationFreezeRepository, type FreezeActor, type FreezeResult} from '../freeze/application-freeze.repository';
import {frozenBy, insert} from '../fap/freeze-helpers';
import {newestSignedFileId} from './newest-signed-file';
import {SIGNATORY_DATE} from './comparison/pa-ocr.repository';
import {readRows} from './store/form-reader';
import {readFrozenFormById, readFrozenFormOf} from './store/frozen-reader';
import {frozenDecision} from '../freeze/frozen-decision';

type Conn = Pick<PoolConnection, 'execute' | 'query'>;
type Row = Record<string, any>;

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
  constructor(
    private readonly db: CrmDatabase,
    private readonly applicationFreeze: ApplicationFreezeRepository,
  ) {}

  /** Submitted or approved: the form cannot be changed; rejected: it can be changed again. */
  async setLocked(conn: Conn, applicationId: string, locked: boolean) {
    await conn.execute(`UPDATE ${CRM.preanalysisForms} SET is_preanalysis_form_locked=? WHERE application_id=?`, [locked ? 1 : 0, applicationId]);
  }

  /**
   * At submit a signatory box without a chosen date gets the day of the submit, on the live form: the locked form, its print and every later
   * freeze (the approval too) show the submit day, not the day they are read (user, 2026-12-16).
   */
  async fillSignatureDates(conn: Conn, applicationId: string, by: number | null) {
    await conn.execute(
      `UPDATE ${CRM.preanalysisSignatories} SET signature_date=?, updated_by=? WHERE application_id=? AND signature_date IS NULL AND deleted_at IS NULL`,
      [businessToday(), by, applicationId],
    );
  }

  /** At a print the same boxes get the day of the print, unless the form was submitted meanwhile (it has its dates then). */
  async fillSignatureDatesOfOpenForm(applicationId: string, by: number | null) {
    await this.db.transaction(async conn => {
      const [rows] = await conn.query<any[]>(`SELECT is_preanalysis_form_locked AS locked FROM ${CRM.preanalysisForms} WHERE application_id=? FOR UPDATE`, [applicationId]);
      if (rows[0] && !rows[0].locked) await this.fillSignatureDates(conn, applicationId, by);
    });
  }

  /**
   * Freezes the form inside the caller's transaction. A Pre-Analysis that was never opened has no rows: the freeze then records the moment only.
   * `signedFileId` is the signed document the freeze belongs to (the one just uploaded for an UPLOADED freeze); without it the current signed file
   * is recorded. The differences of that file's comparison are copied into the freeze.
   */
  async freeze(conn: Conn, applicationId: string, stageCode: string, actor: FreezeActor, result: FreezeResult, applicationFreezeId: string, signedFileId?: string | null) {
    // the application row is locked first (the FAP and application freezes do the same): two freezes of one application take their version number one after the other
    await conn.query(`SELECT id FROM ${CRM.applications} WHERE id=? FOR UPDATE`, [applicationId]);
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
    const signedId: string | null = signedFileId ?? (await newestSignedFileId(conn, applicationId));
    // the verification remarks of that file's comparison, as they are at this moment (an upload freeze is made before the scan: none yet)
    const [[review]] = signedId
      ? await conn.query<any[]>(`SELECT remarks FROM ${CRM.preanalysisDocumentOcrComparisons} WHERE document_file_id=? ORDER BY created_at DESC LIMIT 1`, [signedId])
      : [[undefined]];
    const h = stored?.rows.header;
    const status = h?.project_status_id ? statuses.get(h.project_status_id) : undefined;
    const recommendation = h?.recommendation_id ? recommendations.get(h.recommendation_id) : undefined;
    await insert(conn, CRM.frozenPreanalysisForms, {
      id: freezeId,
      source_application_id: applicationId,
      application_number: context?.application_number,
      workflow_freeze_id: context?.workflow_freeze_id,
      freeze_version: version,
      is_latest_freeze: 1,
      stage_code_at_freeze: stageCode || '',
      status_code_at_freeze: result,
      application_freeze_id: applicationFreezeId,
      signed_document_file_id: signedId,
      comparison_remarks: review?.remarks ?? null,
      ...frozenBy(actor),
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
    if (h) await conn.execute(`UPDATE ${CRM.preanalysisForms} SET latest_freeze_version=?,updated_at=updated_at WHERE id=?`, [version, h.id]);
    await this.freezeOcr(conn, freezeId, applicationId, signedId);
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
    await copy(CRM.frozenPreanalysisUbos, inOrder(r.ubos));
    await copy(CRM.frozenPreanalysisMilestones, inOrder(r.milestones));
    await copy(CRM.frozenPreanalysisUnitCompositions, inOrder(r.units));
    const slikRows = inOrder(r.slik);
    for (const row of slikRows) frozenId.set(row.id, crypto.randomUUID());
    for (const row of slikRows)
      await insert(conn, CRM.frozenPreanalysisSlikReviews, {id: frozenId.get(row.id), ...base, ...without(row, LIVE_ONLY)});
    await copy(CRM.frozenPreanalysisLenderExposures, inOrder(r.lenders), l => ({...l, frozen_slik_review_id: l.slik_review_id ? frozenId.get(l.slik_review_id) : null}), ['slik_review_id']);
    await copy(CRM.frozenPreanalysisSuggestions, inOrder(r.suggestions));
    await copy(CRM.frozenPreanalysisCompetitors, inOrder(r.competitors));
    // a signatory box without a chosen date shows today on the form: the freeze keeps the day it was made (user, 2026-12-16)
    const freezeDay = businessToday();
    await copy(
      CRM.frozenPreanalysisSignatories,
      inOrder(r.signatories),
      s => ({...s, signature_date: s.signature_date || freezeDay, role_code: roles.get(s.role_id)?.code, role_name: roles.get(s.role_id)?.name}),
      ['role_id'],
    );
    return {freezeId, version};
  }

  /** The differences of the comparison of the signed file (open or noted), copied into the freeze. */
  private async freezeOcr(conn: Conn, freezeId: string, applicationId: string, fileId: string | null) {
    if (!fileId) return;
    const [diffs] = await conn.query<any[]>(
      `SELECT d.* FROM ${CRM.preanalysisDocumentOcrDiscrepancies} d JOIN ${CRM.preanalysisDocumentOcrComparisons} c ON c.id=d.comparison_id
       WHERE c.document_file_id=? ORDER BY d.created_at,d.id`,
      [fileId],
    );
    // the signatory dates are not compared: a row an earlier scan stored for one is not copied
    for (const x of diffs.filter(d => !SIGNATORY_DATE.test(String(d.cell_key))))
      await insert(conn, CRM.frozenPreanalysisOcrDiscrepancies, {
        id: crypto.randomUUID(),
        preanalysis_freeze_id: freezeId,
        source_application_id: applicationId,
        section_name: x.section_name,
        cell_key: x.cell_key,
        field_label: x.field_label,
        system_value: x.system_value,
        ocr_value: x.ocr_value,
        similarity: x.similarity,
        status_detail: x.status_detail,
        resolution_status: x.resolution_status,
      });
  }

  /** The application snapshot and the Pre-Analysis snapshot made when a signed document is uploaded (UPLOADED); the file is compared with this data. */
  async freezeForUpload(conn: Conn, applicationId: string, stageCode: string, actor: FreezeActor, fileId: string) {
    const snapshot = await this.applicationFreeze.freeze(conn, applicationId, stageCode, actor, 'UPLOADED');
    return this.freeze(conn, applicationId, stageCode, actor, 'UPLOADED', snapshot.freezeId, fileId);
  }

  /** The Pre-Analysis as frozen for one signed file, in the shape the screens read (see store/frozen-reader). Null when the file has none. */
  formOf(fileId: string) {
    return readFrozenFormOf(this.db.pool, fileId);
  }

  /**
   * The Pre-Analysis as it is now, in the same shape as formOf (what a signed document is compared with): frozen inside a transaction that is
   * always rolled back, so nothing is kept. Null when the form has no data yet.
   */
  async liveForm(applicationId: string, stageCode: string, actor: FreezeActor) {
    const conn = await this.db.pool.getConnection();
    try {
      await conn.beginTransaction();
      const snapshot = await this.applicationFreeze.freeze(conn, applicationId, stageCode, actor, 'UPLOADED');
      const {freezeId} = await this.freeze(conn, applicationId, stageCode, actor, 'UPLOADED', snapshot.freezeId);
      return await readFrozenFormById(conn, freezeId);
    } finally {
      await conn.rollback().catch(() => undefined);
      conn.release();
    }
  }

  /** Removes the snapshots made when a signed document was uploaded (UPLOADED), for a file thrown away before it was submitted. */
  async dropUploaded(fileId: string) {
    await this.db.transaction(async conn => {
      const [heads] = await conn.query<any[]>(
        `SELECT id,source_application_id,application_freeze_id,is_latest_freeze FROM ${CRM.frozenPreanalysisForms} WHERE signed_document_file_id=? AND status_code_at_freeze='UPLOADED'`,
        [fileId],
      );
      if (!heads.length) return;
      const ids = heads.map(h => h.id);
      // children first (the lenders point at the frozen SLIK reviews, the projects at the frozen groups)
      for (const table of [
        CRM.frozenPreanalysisOcrDiscrepancies, CRM.frozenPreanalysisLenderExposures, CRM.frozenPreanalysisProjects, CRM.frozenPreanalysisSlikReviews,
        CRM.frozenPreanalysisProjectGroups, CRM.frozenPreanalysisInvestmentChoices, CRM.frozenPreanalysisUbos, CRM.frozenPreanalysisMilestones,
        CRM.frozenPreanalysisUnitCompositions, CRM.frozenPreanalysisSuggestions, CRM.frozenPreanalysisCompetitors, CRM.frozenPreanalysisSignatories,
      ])
        await conn.query(`DELETE FROM ${table} WHERE preanalysis_freeze_id IN (?)`, [ids]);
      await conn.query(`DELETE FROM ${CRM.frozenPreanalysisForms} WHERE id IN (?)`, [ids]);
      const app = heads[0].source_application_id;
      // a snapshot another freeze of the Pre-analysis still points at (a backfilled UPLOADED freeze shares the one of its source) stays
      const [kept] = await conn.query<any[]>(`SELECT DISTINCT application_freeze_id FROM ${CRM.frozenPreanalysisForms} WHERE source_application_id=?`, [app]);
      const keep = new Set(kept.map(k => k.application_freeze_id));
      await this.applicationFreeze.remove(conn, app, heads.map(h => h.application_freeze_id).filter(id => id && !keep.has(id)));
      // Only when the dropped freeze was the latest does the flag move: to the newest one left by the moment it was made (ties: the higher version), not to the highest
      // version number. A backfilled UPLOADED freeze has a higher number than the freezes made after its file was uploaded, so the number says nothing about the order.
      if (heads.some(h => h.is_latest_freeze))
        await conn.query(
          `UPDATE ${CRM.frozenPreanalysisForms} f
           JOIN (SELECT id FROM ${CRM.frozenPreanalysisForms} WHERE source_application_id=? ORDER BY frozen_at DESC,freeze_version DESC LIMIT 1) m
           SET f.is_latest_freeze=(f.id=m.id) WHERE f.source_application_id=?`,
          [app, app],
        );
      // the live form remembers the version of its latest freeze
      await conn.query(
        `UPDATE ${CRM.preanalysisForms} SET updated_at=updated_at,latest_freeze_version=COALESCE((SELECT freeze_version FROM ${CRM.frozenPreanalysisForms} WHERE source_application_id=? AND is_latest_freeze=1 LIMIT 1),0) WHERE application_id=?`,
        [app, app],
      );
    });
  }

  // ------------------------------------------------------------------ archive (the frozen versions as the screen lists them)

  /**
   * Every submitted or decided freeze of an application, newest first: the signed file, the differences of its comparison, the frozen form and the
   * application snapshot. The freezes made at an upload (UPLOADED) are not listed: they are the data a file is compared with, not a version of the archive.
   */
  async list(applicationId: string) {
    const [heads] = await this.db.pool.query<any[]>(
      `SELECT * FROM ${CRM.frozenPreanalysisForms} WHERE source_application_id=? AND status_code_at_freeze<>'UPLOADED' ORDER BY frozen_at DESC, freeze_version DESC`,
      [applicationId],
    );
    return Promise.all(heads.map(h => this.assemble(h)));
  }

  /** One archived freeze of an application (null when it is not one of its archived freezes). */
  async one(applicationId: string, freezeId: string) {
    const [heads] = await this.db.pool.query<any[]>(
      `SELECT * FROM ${CRM.frozenPreanalysisForms} WHERE id=? AND source_application_id=? AND status_code_at_freeze<>'UPLOADED'`,
      [freezeId, applicationId],
    );
    return heads[0] ? this.assemble(heads[0]) : null;
  }

  private async assemble(head: Row) {
    const q = async (sql: string, args: unknown[]) => (await this.db.pool.query<any[]>(sql, args))[0];
    const appRows = async (table: string, order: string) =>
      (await q(`SELECT * FROM ${table} WHERE application_freeze_id=? ORDER BY ${order}`, [head.application_freeze_id])).map(({application_freeze_id, source_application_id, ...rest}: Row) => rest);
    const [documentChecklists, documentFiles, groupProgress, stageProgress, approvalSteps, frozenDiffs, form] = await Promise.all([
      appRows(CRM.frozenApplicationDocumentChecklists, 'id'),
      appRows(CRM.frozenApplicationDocumentFiles, 'uploaded_at,id'),
      appRows(CRM.frozenApplicationGroupProgress, 'sort_order'),
      appRows(CRM.frozenApplicationStageProgress, 'sort_order'),
      appRows(CRM.frozenApplicationApprovalSteps, 'scope_type,round_no,sort_order,code'),
      q(`SELECT * FROM ${CRM.frozenPreanalysisOcrDiscrepancies} WHERE preanalysis_freeze_id=? ORDER BY id`, [head.id]),
      readFrozenFormById(this.db.pool, head.id),
    ]);
    // the file the freeze belongs to: as it was in the application snapshot, else as it is now (it may have been replaced later)
    let signedFile: Row | null = null;
    let stored: Row | undefined;
    if (head.signed_document_file_id) {
      const snap = documentFiles.find((f: Row) => f.source_file_id === head.signed_document_file_id);
      const [live] = snap ? [undefined] : await q(`SELECT * FROM ${CRM.applicationDocumentFiles} WHERE id=?`, [head.signed_document_file_id]);
      const f = snap ?? live;
      const who = await userNames([f?.uploaded_by]);
      signedFile = {
        id: head.signed_document_file_id,
        name: f?.original_file_name || f?.file_name || null,
        storedName: f?.file_name ?? null,
        path: f?.storage_path ?? null,
        size: f?.file_size ?? null,
        mimeType: f?.mime_type ?? null,
        uploadedAt: f?.uploaded_at ?? null,
        uploadedBy: f ? who(f.uploaded_by) : null,
      };
      stored = (await q(`SELECT * FROM ${CRM.preanalysisDocumentOcrComparisons} WHERE document_file_id=? ORDER BY created_at DESC LIMIT 1`, [head.signed_document_file_id]))[0];
    }
    // only the frozen copy is read: a later Re-scan or remarks edit of the same file never changes an archived version
    const discrepancies = (frozenDiffs as Row[]).map(x => ({
      section: x.section_name,
      field: x.cell_key,
      label: x.field_label,
      systemValue: x.system_value,
      ocrValue: x.ocr_value,
      similarity: x.similarity === null || x.similarity === undefined ? null : Number(x.similarity),
      statusDetail: x.status_detail ?? null,
      resolution: x.resolution_status,
    }));
    // a free text that matched below 100 percent is kept with the resolution ACCEPTED_SYSTEM: it is not a difference
    const differences = discrepancies.filter(d => d.resolution !== 'ACCEPTED_SYSTEM');
    const compared = !!stored || discrepancies.length > 0;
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
      preAnalysisNumber: head.pre_analysis_number ?? null,
      signedFile,
      // NO_FILE: no signed Pre-analysis was uploaded; NOT_COMPARED: a file but no scan result; else what the scan found
      comparisonState: !signedFile ? 'NO_FILE' : !compared ? 'NOT_COMPARED' : differences.length ? 'HAS_DIFFERENCES' : 'MATCHED',
      differencesCount: differences.length,
      openCount: discrepancies.filter(d => d.resolution === 'OPEN').length,
      notReadCount: discrepancies.filter(d => d.statusDetail === 'NOT_READ').length,
      comparisonRemarks: head.comparison_remarks ?? null,
      decision: frozenDecision(head.status_code_at_freeze, approvalSteps, groupProgress),
      discrepancies,
      form: form ? {data: form.form, names: form.names} : null,
      snapshot: {
        application: head,
        documentChecklists: documentChecklists.map((c: Row) => ({...c, files: documentFiles.filter((f: Row) => f.frozen_checklist_id === c.id).map(({pdf_password_hash, ...f}: Row) => ({...f, password_protected: !!pdf_password_hash}))})),
        groupProgress,
        stageProgress,
        approvalSteps,
      },
    };
  }
}
