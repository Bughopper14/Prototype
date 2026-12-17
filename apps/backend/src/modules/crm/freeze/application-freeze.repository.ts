import crypto from 'node:crypto';
import {Injectable} from '@nestjs/common';
import type {PoolConnection} from 'mysql2/promise';
import {CRM} from '../../../core/db/crm-tables';
import {ensure} from '../../../core/domain';
import {UsersNamesLookup} from '../approvals/users-names.lookup';
import {placeholders} from '../../../core/db/placeholders';

type Conn = Pick<PoolConnection, 'execute' | 'query'>;
type Row = Record<string, unknown>;

/** The user who freezes (frozen_by_user_id refers to users_users.id, without a foreign key). */
export type FreezeActor = {portalUserId?: number; name?: string; username?: string; role?: string; displayRole?: string};

/** Why a freeze was made: a signed FAP file was uploaded, a stage was submitted, or its approval was decided. */
export type FreezeResult = 'UPLOADED' | 'SUBMITTED' | 'APPROVED' | 'REJECTED';

async function insert(conn: Conn, table: string, row: Row) {
  const cols = Object.keys(row);
  await conn.execute(
    `INSERT INTO ${table} (${cols.join(',')}) VALUES (${placeholders(cols.length)})`,
    cols.map(c => (row[c] === undefined ? null : (row[c] as any))),
  );
}

/**
 * Application freeze: an immutable copy of what belongs to the whole application and not to one form: the approval state of every group
 * and stage of its workflow, every approval step so far (all rounds), the document checklist with every file. It is the one place the
 * form snapshots (FAP, Pre-analysis) point to through application_freeze_id, so a snapshot can always be read together with the approvals
 * and documents of the same moment, and the workflow version it ran on (workflow_freeze_id).
 *
 * Every freeze is a new version, never an update: the previous one stays and loses is_latest_freeze. Master values are stored as literal
 * codes and names, so later Master Data changes do not alter the snapshot. The file paths are the ones at the moment of the freeze: a file
 * deleted later moves to bin/. No foreign key leaves the frozen tables (the references to live rows are plain ids, like the live
 * crm_application_approval_steps.subject_id).
 */
@Injectable()
export class ApplicationFreezeRepository {
  constructor(private readonly users: UsersNamesLookup) {}

  /**
   * Freezes the application inside the caller's transaction. `stageCode` is the stage that was submitted or decided (the first one when a
   * decision settles several), `result` says which happened. Returns the new freeze id and its version.
   */
  async freeze(conn: Conn, applicationId: string, stageCode: string, actor: FreezeActor, result: FreezeResult) {
    const [[app]] = await conn.query<any[]>(
      `SELECT a.*,br.code AS branch_code,br.name AS branch_name
       FROM ${CRM.applications} a
       LEFT JOIN ${CRM.masterBranches} br ON br.id=a.branch_id
       WHERE a.id=? AND a.deleted_at IS NULL FOR UPDATE`,
      [applicationId],
    );
    ensure(app, 'Application not found', 404);
    const [[last]] = await conn.query<any[]>(
      `SELECT COALESCE(MAX(freeze_version),0) AS version FROM ${CRM.frozenApplications} WHERE source_application_id=?`,
      [applicationId],
    );
    const version = Number(last.version) + 1;
    const freezeId = crypto.randomUUID();
    const base = {application_freeze_id: freezeId, source_application_id: applicationId};

    const picNames = await this.users.names(app.mkt_pic_id ? [Number(app.mkt_pic_id)] : [], conn);
    // Earlier freezes stay; only the newest is the latest.
    await conn.execute(`UPDATE ${CRM.frozenApplications} SET is_latest_freeze=0 WHERE source_application_id=? AND is_latest_freeze=1`, [applicationId]);
    await insert(conn, CRM.frozenApplications, {
      id: freezeId,
      source_application_id: applicationId,
      source_business_partner_id: app.business_partner_id,
      application_number: app.application_number,
      application_date: app.application_date,
      customer_category: app.customer_category ?? 'NEW',
      workflow_freeze_id: app.workflow_freeze_id,
      freeze_version: version,
      is_latest_freeze: 1,
      stage_code_at_freeze: stageCode || '',
      // an application has no stored status; the frozen copy records whether a stage was uploaded, submitted, approved or rejected
      status_code_at_freeze: result,
      frozen_by_user_id: Number.isInteger(Number(actor.portalUserId)) && Number(actor.portalUserId) > 0 ? Number(actor.portalUserId) : null,
      frozen_by_name: String(actor.name || actor.username || 'User').slice(0, 150),
      frozen_by_role: (actor.displayRole || actor.role || null)?.slice(0, 30) ?? null,
      branch_code: app.branch_code,
      branch_name: app.branch_name,
      mkt_pic_user_id: app.mkt_pic_id,
      mkt_pic_name: app.mkt_pic_id ? picNames.get(Number(app.mkt_pic_id))?.slice(0, 150) : null,
    });

    const frozenRows = await this.freezeDocuments(conn, applicationId, base);
    await this.freezeApprovals(conn, app, base, frozenRows);
    return {freezeId, version};
  }

  /** Documents: checklist state and approval of each row, with every file the row has. Returns live checklist id -> frozen id and name. */
  private async freezeDocuments(conn: Conn, applicationId: string, base: Row) {
    const [checklist] = await conn.query<any[]>(
      // every row of the checklist is frozen, also a document typed by name for this application (it has no master type)
      `SELECT c.*,COALESCE(t.code,c.document_code,CONCAT('CUSTOM_',LEFT(c.id,8))) AS code,COALESCE(t.name,o.custom_name) AS name,
              COALESCE(o.is_mandatory,sd.is_mandatory,0) AS is_mandatory
       FROM ${CRM.applicationDocumentChecklists} c
       LEFT JOIN ${CRM.masterDocumentTypes} t ON t.id=c.document_type_id
       LEFT JOIN ${CRM.applicationDocumentOverrides} o ON o.id=c.override_id
       LEFT JOIN ${CRM.frozenWorkflowStageDocuments} sd ON sd.workflow_freeze_id=c.workflow_freeze_id AND sd.stage_code=c.stage_code AND sd.document_code=c.document_code
       WHERE c.application_id=? ORDER BY COALESCE(t.sort_order,100000),c.created_at`,
      [applicationId],
    );
    const frozenRows = new Map<string, {id: string; name: string}>();
    for (const c of checklist) {
      const frozenChecklistId = crypto.randomUUID();
      frozenRows.set(c.id, {id: frozenChecklistId, name: c.name});
      await insert(conn, CRM.frozenApplicationDocumentChecklists, {
        id: frozenChecklistId,
        ...base,
        stage_code: c.stage_code,
        document_code: c.code ?? '',
        document_name: String(c.name ?? c.code ?? '').slice(0, 150),
        source_type: c.source_type,
        assigned_role: c.assigned_role ?? '',
        is_mandatory: c.is_mandatory ? 1 : 0,
        status: c.status ?? 'PENDING',
        approval_status: c.approval_status,
        approval_remarks: c.approval_remarks,
        decided_by: c.decided_by,
        decided_at: c.decided_at,
      });
    }
    const [files] = await conn.query<any[]>(
      `SELECT f.*,TRIM(CONCAT_WS(' ',NULLIF(s.first_name,''),NULLIF(s.middle_name,''),NULLIF(s.last_name,''))) AS stakeholder_name
       FROM ${CRM.applicationDocumentFiles} f
       LEFT JOIN ${CRM.fapLegalStakeholders} s ON s.id=f.stakeholder_id
       WHERE f.application_id=? AND f.deleted_at IS NULL AND f.is_active=1 ORDER BY f.uploaded_at,f.created_at,f.id`,
      [applicationId],
    );
    for (const f of files) {
      const row = frozenRows.get(f.checklist_id);
      if (!row) continue;
      await insert(conn, CRM.frozenApplicationDocumentFiles, {
        id: crypto.randomUUID(),
        ...base,
        frozen_checklist_id: row.id,
        source_file_id: f.id,
        file_name: f.file_name,
        original_file_name: f.original_file_name,
        storage_path: f.storage_path,
        file_size: f.file_size,
        mime_type: f.mime_type,
        pdf_password_hash: f.pdf_password_hash ?? null,
        stakeholder_name: f.stakeholder_name || null,
        uploaded_by: f.uploaded_by,
        uploaded_at: f.uploaded_at,
      });
    }
    return frozenRows;
  }

  /** The approval state of every group and stage of the application's workflow, and every approval step so far (all rounds). */
  private async freezeApprovals(conn: Conn, app: any, base: Row, frozenRows: Map<string, {id: string; name: string}>) {
    const [groups] = await conn.query<any[]>(
      `SELECT g.code,g.name,g.sort_order,p.approval_status,p.approval_remarks,p.decided_by,p.decided_at
       FROM ${CRM.frozenWorkflowStageGroups} g
       LEFT JOIN ${CRM.applicationGroupProgress} p ON p.application_id=? AND p.group_code=g.code
       WHERE g.workflow_freeze_id=? ORDER BY g.sort_order,g.name`,
      [app.id, app.workflow_freeze_id],
    );
    for (const [index, g] of groups.entries())
      await insert(conn, CRM.frozenApplicationGroupProgress, {
        id: crypto.randomUUID(),
        ...base,
        group_code: g.code,
        group_name: g.name,
        sort_order: index + 1,
        approval_status: g.approval_status ?? 'NOT_STARTED',
        approval_remarks: g.approval_remarks,
        decided_by: g.decided_by,
        decided_at: g.decided_at,
      });

    const [stages] = await conn.query<any[]>(
      `SELECT s.group_code,s.code,s.name,p.approval_status,p.approval_remarks,p.decided_by,p.decided_at,p.submitted_at,p.completed_at
       FROM ${CRM.frozenWorkflowStages} s
       JOIN ${CRM.frozenWorkflowStageGroups} g ON g.workflow_freeze_id=s.workflow_freeze_id AND g.code=s.group_code
       LEFT JOIN ${CRM.applicationStageProgress} p ON p.application_id=? AND p.stage_code=s.code
       WHERE s.workflow_freeze_id=? ORDER BY g.sort_order,g.name,s.sort_order,s.name`,
      [app.id, app.workflow_freeze_id],
    );
    for (const [index, s] of stages.entries())
      await insert(conn, CRM.frozenApplicationStageProgress, {
        id: crypto.randomUUID(),
        ...base,
        group_code: s.group_code,
        stage_code: s.code,
        stage_name: s.name,
        // the order in the whole workflow (stage numbers start again in every group)
        sort_order: index + 1,
        approval_status: s.approval_status ?? 'NOT_STARTED',
        approval_remarks: s.approval_remarks,
        decided_by: s.decided_by,
        decided_at: s.decided_at,
        submitted_at: s.submitted_at,
        completed_at: s.completed_at,
      });

    const [steps] = await conn.query<any[]>(
      `SELECT * FROM ${CRM.applicationApprovalSteps} WHERE application_id=? ORDER BY scope_type,round_no,sort_order,code`,
      [app.id],
    );
    // the name of a deed step's subject: the deed number as typed (a deed removed later still names its steps)
    const [deeds] = await conn.query<any[]>(`SELECT id,deed_number FROM ${CRM.fapLegalDeeds} WHERE application_id=?`, [app.id]);
    const deedName = new Map<string, string>(deeds.map(d => [d.id as string, `Deed ${d.deed_number ?? ''}`.trim()]));
    // who decided, and who a PIC Marketing level waits for
    const names = await this.users.names(steps.flatMap(s => [s.decided_by_user_id, s.approver_user_id]).filter(id => id !== null).map(Number), conn);
    const nameOf = (id: unknown) => (id === null ? null : (names.get(Number(id)) ?? `User ${id}`).slice(0, 150));
    for (const s of steps) {
      const row = s.document_checklist_id ? frozenRows.get(s.document_checklist_id) : undefined;
      const subject =
        s.scope_type === 'GROUP'
          ? groups.find(g => g.code === s.group_code)?.name
          : s.scope_type === 'STAGE'
            ? stages.find(x => x.code === s.stage_code)?.name
            : (row?.name ?? (s.subject_id ? deedName.get(s.subject_id) : undefined));
      await insert(conn, CRM.frozenApplicationApprovalSteps, {
        id: crypto.randomUUID(),
        ...base,
        source_step_id: s.id,
        scope_type: s.scope_type,
        group_code: s.group_code,
        stage_code: s.stage_code,
        section_code: s.section_code,
        document_code: s.document_code,
        frozen_checklist_id: row?.id,
        subject_id: s.subject_id,
        subject_name: subject?.slice(0, 200),
        round_no: s.round_no,
        code: s.code,
        name: s.name,
        sort_order: s.sort_order,
        authority_name: s.authority_name,
        is_pic_marketing: s.is_pic_marketing ? 1 : 0,
        approver_user_id: s.approver_user_id,
        approver_name: nameOf(s.approver_user_id),
        status: s.status,
        decision: s.decision,
        decided_by_user_id: s.decided_by_user_id,
        decided_by_name: nameOf(s.decided_by_user_id),
        decided_at: s.decided_at,
        decided_via: s.decided_via,
        decision_remarks: s.decision_remarks,
        started_at: s.started_at,
        completed_at: s.completed_at,
      });
    }
  }

  /**
   * Removes the application snapshots of the given freezes (children first: steps and files point to checklists), then renumbers which one is
   * the latest of the application. Used with the FAP snapshot made at an upload when the file is thrown away before it was submitted.
   */
  async remove(conn: Conn, applicationId: string, freezeIds: string[]) {
    if (!freezeIds.length) return;
    for (const table of [
      CRM.frozenApplicationApprovalSteps,
      CRM.frozenApplicationDocumentFiles,
      CRM.frozenApplicationDocumentChecklists,
      CRM.frozenApplicationStageProgress,
      CRM.frozenApplicationGroupProgress,
    ])
      await conn.query(`DELETE FROM ${table} WHERE application_freeze_id IN (?)`, [freezeIds]);
    await conn.query(`DELETE FROM ${CRM.frozenApplications} WHERE id IN (?)`, [freezeIds]);
    await conn.query(
      `UPDATE ${CRM.frozenApplications} f JOIN (SELECT MAX(freeze_version) v FROM ${CRM.frozenApplications} WHERE source_application_id=?) m
       SET f.is_latest_freeze=(f.freeze_version=m.v) WHERE f.source_application_id=?`,
      [applicationId, applicationId],
    );
  }
}
