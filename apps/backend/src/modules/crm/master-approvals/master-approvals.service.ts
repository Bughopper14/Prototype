import type {PoolConnection} from 'mysql2/promise';
import crypto from 'node:crypto';
import {Injectable, type OnModuleInit} from '@nestjs/common';
import {z} from 'zod';
import {registerAuthorityUsage} from '../../../core/db/authority-usage-port';
import {CrmDatabase} from '../../../core/db/crm-database';
import {diffApprovals, summarize, type ApprovalContent} from '../workflows/workflow-diff';
import {CRM} from '../../../core/db/crm-tables';
import {Problem, ensure} from '../../../core/domain';
import {toCode} from '../../../core/domain/code';
import {UsersNamesLookup} from '../approvals/users-names.lookup';
import {WorkflowFreezeRepository} from '../workflows/workflow-freeze.repository';
import {userName} from '../../../core/db/user-names';
import {type UserId} from '../../../core/db/user-id';
import {parseOrProblem} from '../../../core/db/parse-or-problem';
import {placeholders} from '../../../core/db/placeholders';

export const approvalInput = z.object({
  name: z.string().trim().min(1, 'Give the approval a name').max(100),
  description: z.string().trim().max(500).nullish(),
  /** The levels: levels run in ascending levelNo; rows with the same levelNo run in parallel. One authority per row, or the PIC Marketing of the application. */
  levels: z
    .array(
      z
        .object({
          levelNo: z.number().int().min(1).max(100),
          /** Empty when the approver of this row is the PIC Marketing of the application. */
          authorityName: z.string().trim().max(100).default(''),
          isPicMarketing: z.boolean().default(false),
        })
        .refine(l => l.isPicMarketing || l.authorityName.length > 0, {message: 'Choose who approves', path: ['authorityName']}),
    )
    .min(1, 'An approval needs at least one level'),
});
export type ApprovalInput = z.infer<typeof approvalInput>;

const parseApprovalInput = (raw: unknown): ApprovalInput => parseOrProblem(approvalInput, raw);

/**
 * Master approval: an approval that stands on its own, outside any workflow. It is a code, a name and levels; a level names an
 * authority (free text made in User Management; this file only stores the name and never writes users tables). A workflow only points
 * at an approval code.
 *
 * An approval can be edited at any time. Every create or edit makes a new freeze (see WorkflowFreezeRepository), and the workflows that use the
 * approval are frozen again so new applications get the change; applications already running keep the freeze they started with.
 */
@Injectable()
export class MasterApprovalsService implements OnModuleInit {
  constructor(
    private readonly db: CrmDatabase,
    private readonly users: UsersNamesLookup,
    private readonly freezes: WorkflowFreezeRepository,
  ) {}

  /** User Management asks before it deletes an authority: the names of the Master Approvals that still use it (same query as before, now on the CRM side). */
  onModuleInit() {
    registerAuthorityUsage(async (appId, authorityName) => {
      const [rows] = await this.db.pool.query<any[]>(
        `SELECT DISTINCT COALESCE(ma.name, mal.approval_code) AS name
         FROM ${CRM.masterApprovalLevels} mal
         LEFT JOIN ${CRM.masterApprovals} ma ON ma.code = mal.approval_code
         WHERE mal.app_id = ? AND mal.authority_name = ?
         ORDER BY name`,
        [appId, authorityName],
      );
      return rows.map(r => String(r.name));
    });
  }

  /** The authorities a level can use (from User Management). */
  authorities() {
    return this.users.approvalAuthorities();
  }

  /** Places of the master workflows that point at the approval, and applications running on a workflow freeze that uses it. */
  private readonly usageColumns = `(SELECT COUNT(*) FROM ${CRM.workflowApprovalAssignments} x JOIN ${CRM.workflows} xw ON xw.code=x.workflow_code AND xw.deleted_at IS NULL WHERE x.approval_code=a.code) AS used_in,
              (SELECT COUNT(*) FROM ${CRM.applications} ap WHERE ap.deleted_at IS NULL AND ap.workflow_freeze_id IN
                (SELECT DISTINCT x.workflow_freeze_id FROM ${CRM.frozenWorkflowApprovalAssignments} x WHERE x.approval_code=a.code)) AS apps`;

  async list() {
    const [approvals] = await this.db.pool.query<any[]>(
      `SELECT a.*,${this.usageColumns}
       FROM ${CRM.masterApprovals} a ORDER BY a.name,a.code`,
    );
    const [levels] = await this.db.pool.query<any[]>(
      `SELECT approval_code,level_no,authority_name,is_pic_marketing FROM ${CRM.masterApprovalLevels} ORDER BY approval_code,level_no,is_pic_marketing,authority_name`,
    );
    // the workflows that use each approval (to open them from the card)
    const [uses] = await this.db.pool.query<any[]>(
      `SELECT DISTINCT a.approval_code,w.id,w.name FROM ${CRM.workflowApprovalAssignments} a JOIN ${CRM.workflows} w ON w.code=a.workflow_code AND w.deleted_at IS NULL ORDER BY w.name, w.id`,
    );
    return approvals.map(a => ({
      ...this.shape(a, levels.filter(l => l.approval_code === a.code)),
      workflows: uses.filter(u => u.approval_code === a.code).map(u => ({id: u.id as string, name: u.name as string})),
    }));
  }

  async get(code: string) {
    const [rows] = await this.db.pool.query<any[]>(
      `SELECT a.*,${this.usageColumns}
       FROM ${CRM.masterApprovals} a WHERE a.code=?`,
      [code],
    );
    ensure(rows[0], 'Approval not found', 404);
    const [levels] = await this.db.pool.query<any[]>(
      `SELECT approval_code,level_no,authority_name,is_pic_marketing FROM ${CRM.masterApprovalLevels} WHERE approval_code=? ORDER BY level_no,is_pic_marketing,authority_name`,
      [code],
    );
    const used = await this.usedBy(code);
    return {...this.shape(rows[0], levels), usedBy: used};
  }

  private shape(a: any, levels: any[]) {
    return {
      code: a.code as string,
      name: a.name as string,
      description: (a.description ?? null) as string | null,
      usedIn: Number(a.used_in ?? 0),
      /** Applications running on a workflow freeze that uses this approval. */
      applications: Number(a.apps ?? 0),
      levels: levels.map(l => ({levelNo: Number(l.level_no), authorityName: (l.authority_name ?? '') as string, isPicMarketing: !!l.is_pic_marketing})),
    };
  }

  /** The workflow places that point at this approval. */
  private async usedBy(code: string) {
    const [rows] = await this.db.pool.query<any[]>(
      `SELECT a.workflow_code,w.name AS workflow_name,a.scope_type,a.group_code,g.name AS group_name,a.stage_code,s.name AS stage_name,
              a.section_code,ms.name AS section_name,a.document_code,dt.name AS document_name
       FROM ${CRM.workflowApprovalAssignments} a
       JOIN ${CRM.workflows} w ON w.code=a.workflow_code AND w.deleted_at IS NULL
       LEFT JOIN ${CRM.workflowStageGroups} g ON g.workflow_code=a.workflow_code AND g.code=a.group_code
       LEFT JOIN ${CRM.workflowStages} s ON s.workflow_code=a.workflow_code AND s.code=a.stage_code
       LEFT JOIN ${CRM.masterFormSections} ms ON ms.code=a.section_code
       LEFT JOIN ${CRM.masterDocumentTypes} dt ON dt.code=a.document_code
       WHERE a.approval_code=? ORDER BY w.name,a.scope_type`,
      [code],
    );
    return rows.map(r => ({
      workflowCode: r.workflow_code as string,
      workflowName: (r.workflow_name ?? r.workflow_code) as string,
      scope: r.scope_type as string,
      /** What the approval is on, in words: "Stage FAP Stage", "Section Legal Deeds & Amendments (in stage FAP Stage)"... */
      place:
        r.scope_type === 'GROUP'
          ? `Group ${r.group_name ?? r.group_code}`
          : r.scope_type === 'STAGE'
            ? `Stage ${r.stage_name ?? r.stage_code}`
            : r.scope_type === 'SECTION'
              ? `Section ${r.section_name ?? r.section_code} (stage ${r.stage_name ?? r.stage_code})`
              : `Document ${r.document_name ?? r.document_code} (stage ${r.stage_name ?? r.stage_code})`,
    }));
  }

  /** The authority names of the input must all exist in User Management; returns name → app id (a level keeps both). */
  private async checkAuthorities(input: ApprovalInput) {
    const known = new Map((await this.users.approvalAuthorities()).map(a => [a.name, a.appId]));
    const missing = [...new Set(input.levels.filter(l => !l.isPicMarketing).map(l => l.authorityName))].filter(n => !known.has(n));
    if (missing.length)
      throw new Problem(
        422,
        `The authority ${missing.join(', ')} does not exist in User Management (or does not start with CRM_ and end with APPROVE, APPROVAL or APPROVER). Create it there first.`,
      );
    const seen = new Set<string>();
    for (const l of input.levels) {
      const key = `${l.levelNo}|${l.isPicMarketing ? 'PIC' : l.authorityName}`;
      if (seen.has(key)) throw new Problem(422, `Level ${l.levelNo} lists the same approver twice.`);
      seen.add(key);
    }
    return known;
  }

  private async nextCode(name: string) {
    const base = toCode(name) || 'APPROVAL';
    for (let n = 1; n < 1000; n++) {
      // the suffix is part of the 60 characters (cutting after adding it would give the same code again and again for a long name)
      const suffix = n === 1 ? '' : `-${n}`;
      const candidate = base.slice(0, 60 - suffix.length).replace(/-+$/, '') + suffix;
      // taken for good: the versions of a deleted approval stay, a new approval must not inherit them
      const [rows] = await this.db.pool.query<any[]>(`SELECT 1 FROM ${CRM.masterApprovals} WHERE code=? UNION ALL SELECT 1 FROM ${CRM.frozenApprovals} WHERE source_approval_code=?`, [candidate, candidate]);
      if (!rows.length) return candidate;
    }
    throw new Problem(409, 'There is no free code left for this approval name; choose another name');
  }

  private describe(levels: {levelNo: number; authorityName: string; isPicMarketing?: boolean}[]) {
    return [...levels].sort((a, b) => a.levelNo - b.levelNo).map(l => `${l.levelNo}: ${l.isPicMarketing ? 'PIC Marketing' : l.authorityName}`).join('; ');
  }

  async create(raw: unknown, by: UserId) {
    const input = parseApprovalInput(raw);
    const apps = await this.checkAuthorities(input);
    const code = await this.nextCode(input.name);
    await this.db.transaction(async conn => {
      await conn.execute(`INSERT INTO ${CRM.masterApprovals} (id,code,name,approval_type,description,created_by) VALUES (?,?,?,'SEQUENTIAL',?,?)`, [
        crypto.randomUUID(),
        code,
        input.name,
        input.description || null,
        by,
      ]);
      await this.writeLevels(conn, code, input, apps, by);
      await this.log(conn, code, 'CREATE', `Created ${input.name}`, null, this.describe(input.levels), by);
      await this.freezes.freezeApproval(conn, code, by);
    });
    return this.get(code);
  }

  async update(code: string, raw: unknown, by: UserId) {
    const input = parseApprovalInput(raw);
    await this.get(code); // 404 first
    const apps = await this.checkAuthorities(input);
    await this.db.transaction(async conn => {
      // the row is locked before the 'before' value is read, so two edits at once do not log the same 'before'
      const before = await this.lockApproval(conn, code);
      await conn.execute(`UPDATE ${CRM.masterApprovals} SET name=?,description=?,updated_by=? WHERE code=?`, [input.name, input.description || null, by, code]);
      await conn.execute(`DELETE FROM ${CRM.masterApprovalLevels} WHERE approval_code=?`, [code]);
      await this.writeLevels(conn, code, input, apps, by);
      await this.log(conn, code, 'UPDATE', `Changed ${input.name}`, this.describe(before.levels), this.describe(input.levels), by);
      await this.freezes.freezeApproval(conn, code, by);
      await this.freezes.refreezeWorkflowsUsing(conn, code, by);
    });
    return this.get(code);
  }

  async usageDetails(code: string) {
    const [[head]] = await this.db.pool.query<any[]>(
      `SELECT name FROM ${CRM.masterApprovals} WHERE code=?`,
      [code],
    );
    ensure(head, 'Approval not found', 404);

    const workflowPlaces = await this.usedBy(code);

    const [frozenWorkflowRows] = await this.db.pool.query<any[]>(
      `SELECT DISTINCT w.id AS freeze_id, w.name AS workflow_name, w.freeze_version,
              (SELECT COUNT(*) FROM ${CRM.applications} ap WHERE ap.deleted_at IS NULL AND ap.workflow_freeze_id = w.id) AS app_count
       FROM ${CRM.frozenWorkflowApprovalAssignments} x
       JOIN ${CRM.frozenWorkflows} w ON w.id = x.workflow_freeze_id
       WHERE x.approval_code = ?
          OR x.approval_freeze_id IN (SELECT fa.id FROM ${CRM.frozenApprovals} fa WHERE fa.source_approval_code = ?)
       ORDER BY w.name, w.freeze_version DESC`,
      [code, code],
    );

    const frozenWorkflows = frozenWorkflowRows.map(r => ({
      freezeId: String(r.freeze_id),
      workflowName: String(r.workflow_name),
      freezeVersion: Number(r.freeze_version),
      applicationsCount: Number(r.app_count || 0),
    }));

    const freezeIds = frozenWorkflows.map(w => w.freezeId);
    let runningApplications: {
      id: string;
      applicationNumber: string;
      companyName: string;
      workflowName: string;
      freezeVersion: number;
    }[] = [];
    let runningApplicationsCount = 0;

    if (freezeIds.length > 0) {
      const marks = placeholders(freezeIds.length);
      const [appRows] = await this.db.pool.query<any[]>(
        `SELECT ap.id,
                COALESCE(NULLIF(ap.application_number, ''), ap.id) AS application_number,
                COALESCE(NULLIF(fp.company_name, ''), NULLIF(bp.company_name, ''), 'Unnamed customer') AS company_name,
                w.name AS workflow_name,
                w.freeze_version
         FROM ${CRM.applications} ap
         JOIN ${CRM.frozenWorkflows} w ON w.id = ap.workflow_freeze_id
         LEFT JOIN ${CRM.fapApplicationProfiles} fp ON fp.application_id = ap.id
         LEFT JOIN ${CRM.masterBusinessPartners} bp ON bp.id = ap.business_partner_id
         WHERE ap.deleted_at IS NULL AND ap.workflow_freeze_id IN (${marks})
         ORDER BY ap.created_at DESC`,
        freezeIds,
      );
      runningApplicationsCount = appRows.length;
      runningApplications = appRows.slice(0, 50).map(r => ({
        id: String(r.id),
        applicationNumber: String(r.application_number),
        companyName: String(r.company_name),
        workflowName: String(r.workflow_name),
        freezeVersion: Number(r.freeze_version),
      }));
    }

    const blockReasons: string[] = [];
    if (workflowPlaces.length > 0) {
      blockReasons.push(
        workflowPlaces.length === 1 ? '1 active workflow assignment' : `${workflowPlaces.length} active workflow assignments`,
      );
    }
    if (frozenWorkflows.length > 0) {
      blockReasons.push(
        frozenWorkflows.length === 1 ? '1 frozen workflow version' : `${frozenWorkflows.length} frozen workflow versions`,
      );
    }
    if (runningApplicationsCount > 0) {
      blockReasons.push(runningApplicationsCount === 1 ? '1 application' : `${runningApplicationsCount} applications`);
    }

    return {
      code,
      name: String(head.name),
      usedInWorkflowsCount: workflowPlaces.length,
      workflowPlaces: workflowPlaces.map(p => ({
        workflowCode: p.workflowCode,
        workflowName: p.workflowName,
        place: p.place,
      })),
      frozenWorkflowsCount: frozenWorkflows.length,
      frozenWorkflows,
      runningApplicationsCount,
      runningApplications,
      canDelete: workflowPlaces.length === 0 && frozenWorkflows.length === 0 && runningApplicationsCount === 0,
      blockReasons,
    };
  }

  /** Locks the row of an approval (FOR UPDATE) and reads its name and levels on the same connection. */
  private async lockApproval(conn: PoolConnection, code: string) {
    const [rows] = await conn.query<any[]>(`SELECT code,name FROM ${CRM.masterApprovals} WHERE code=? FOR UPDATE`, [code]);
    ensure(rows[0], 'Approval not found', 404);
    const [levels] = await conn.query<any[]>(
      `SELECT approval_code,level_no,authority_name,is_pic_marketing FROM ${CRM.masterApprovalLevels} WHERE approval_code=? ORDER BY level_no,is_pic_marketing,authority_name`,
      [code],
    );
    return {name: rows[0].name as string, levels: levels.map(l => ({levelNo: Number(l.level_no), authorityName: (l.authority_name ?? '') as string, isPicMarketing: !!l.is_pic_marketing}))};
  }

  /** An approval used in active workflows, frozen workflow versions, or applications cannot be removed. */
  async remove(code: string, by: UserId) {
    await this.db.transaction(async conn => {
      // locked first: nothing can start using the approval between the usage check and the delete
      const before = await this.lockApproval(conn, code);
      const usage = await this.usageDetails(code);
      ensure(
        usage.canDelete,
        `This approval is used in ${usage.blockReasons.join(', ')}, so it cannot be deleted.`,
        409,
      );
      try {
        await conn.execute(`DELETE FROM ${CRM.masterApprovals} WHERE code=?`, [code]);
      } catch (e: any) {
        if (e?.errno === 1451 || e?.code === 'ER_ROW_IS_REFERENCED_2' || e?.sqlState === '23000') {
          throw new Problem(409, 'This approval is referenced by workflow assignments and cannot be deleted.');
        }
        throw e;
      }
      await this.log(conn, code, 'DELETE', `Removed ${before.name}`, this.describe(before.levels), null, by);
    });
    return {removed: code};
  }

  private async writeLevels(conn: {execute: (sql: string, args: any[]) => Promise<unknown>}, code: string, input: ApprovalInput, apps: Map<string, number>, by: UserId) {
    for (const l of input.levels)
      await conn.execute(
        `INSERT INTO ${CRM.masterApprovalLevels} (id,approval_code,level_no,app_id,authority_name,is_pic_marketing,created_by) VALUES (?,?,?,?,?,?,?)`,
        [crypto.randomUUID(), code, l.levelNo, l.isPicMarketing ? null : apps.get(l.authorityName)!, l.isPicMarketing ? null : l.authorityName, +l.isPicMarketing, by],
      );
  }

  private async log(conn: PoolConnection, code: string, action: 'CREATE' | 'UPDATE' | 'DELETE', summary: string, before: string | null, after: string | null, by: UserId) {
    await conn.execute(
      `INSERT INTO ${CRM.masterApprovalLogs} (id,approval_code,action,summary,before_text,after_text,actor_name) VALUES (?,?,?,?,?,?,?)`,
      [crypto.randomUUID(), code, action, summary.slice(0, 500), before, after, await userName(by, conn)],
    );
  }

  async history(code: string) {
    const [rows] = await this.db.pool.query<any[]>(
      `SELECT action,summary,before_text,after_text,acted_at,actor_name FROM ${CRM.masterApprovalLogs} WHERE approval_code=? ORDER BY acted_at DESC`,
      [code],
    );
    return rows.map(r => ({action: r.action, summary: r.summary, before: r.before_text, after: r.after_text, at: r.acted_at, by: r.actor_name}));
  }

  /** The versions of an approval, newest first: what changed, the workflows that use each one and the applications on those workflows. */
  async versions(code: string) {
    const [rows] = await this.db.pool.query<any[]>(`SELECT * FROM ${CRM.frozenApprovals} WHERE source_approval_code=? ORDER BY freeze_version ASC`, [code]);
    if (!rows.length) throw new Problem(404, 'This approval has no versions.');
    const ids = rows.map(r => r.id);
    const marks = placeholders(ids.length);
    const [lv] = await this.db.pool.query<any[]>(
      `SELECT approval_freeze_id,level_no,authority_name,is_pic_marketing FROM ${CRM.frozenApprovalLevels} WHERE approval_freeze_id IN (${marks}) ORDER BY level_no,is_pic_marketing,authority_name`,
      ids,
    );
    const [uses] = await this.db.pool.query<any[]>(
      `SELECT x.approval_freeze_id,x.workflow_freeze_id,w.name,w.freeze_version,x.scope_type,x.group_code,x.stage_code,x.section_code,x.document_code,
              g.name AS group_name,st.name AS stage_name,sec.name AS section_name,doc.name AS document_name
       FROM ${CRM.frozenWorkflowApprovalAssignments} x JOIN ${CRM.frozenWorkflows} w ON w.id=x.workflow_freeze_id
       LEFT JOIN ${CRM.frozenWorkflowStageGroups} g ON g.workflow_freeze_id=x.workflow_freeze_id AND g.code=x.group_code
       LEFT JOIN ${CRM.frozenWorkflowStages} st ON st.workflow_freeze_id=x.workflow_freeze_id AND st.code=x.stage_code
       LEFT JOIN ${CRM.masterFormSections} sec ON sec.code=x.section_code
       LEFT JOIN ${CRM.masterDocumentTypes} doc ON doc.code=x.document_code
       WHERE x.approval_freeze_id IN (${marks}) ORDER BY w.name,w.freeze_version DESC,x.scope_type,x.stage_code`,
      ids,
    );
    const apps = await this.freezes.applicationsOn([...new Set(uses.map(u => u.workflow_freeze_id as string))]);
    const placeText = (u: any) =>
      u.scope_type === 'GROUP'
        ? `Whole group ${u.group_name ?? u.group_code}`
        : u.scope_type === 'STAGE'
          ? `Stage ${u.stage_name ?? u.stage_code}`
          : u.scope_type === 'DOCUMENT'
            ? `Document ${u.document_name ?? u.document_code} (in stage ${u.stage_name ?? u.stage_code})`
            : `Form section ${u.section_name ?? u.section_code} (in stage ${u.stage_name ?? u.stage_code})`;
    const out = [];
    let before: ApprovalContent | null = null;
    for (const r of rows) {
      const content: ApprovalContent = {
        name: r.name,
        approvalType: r.approval_type,
        description: r.description ?? null,
        levels: lv.filter(l => l.approval_freeze_id === r.id).map(l => ({levelNo: Number(l.level_no), label: l.is_pic_marketing ? 'PIC Marketing' : (l.authority_name as string)})),
      };
      const changes = before ? diffApprovals(before, content) : null;
      before = content;
      const mine = uses.filter(u => u.approval_freeze_id === r.id);
      const seen = new Map<string, {id: string; applicationNumber: string | null; companyName: string | null; createdAt: string}>();
      let total = 0;
      // one workflow version counts once, however many places in it use this approval
      for (const freezeId of new Set(mine.map(u => u.workflow_freeze_id as string))) {
        const e = apps.get(freezeId);
        total += e?.total ?? 0;
        for (const a of e?.items ?? []) seen.set(a.id, a);
      }
      out.push({
        id: r.id,
        freezeVersion: Number(r.freeze_version),
        at: r.frozen_at,
        by: r.frozen_by_name,
        name: r.name,
        isLatest: !!r.is_latest_freeze,
        action: changes ? 'EDITED' : 'CREATED',
        changes,
        summary: summarize(changes),
        levels: content.levels,
        workflows: [...new Set(mine.map(u => u.workflow_freeze_id as string))].map(fid => {
          const rows = mine.filter(u => u.workflow_freeze_id === fid);
          return {freezeId: fid, name: rows[0].name as string, freezeVersion: Number(rows[0].freeze_version), places: rows.map(placeText)};
        }),
        applications: total,
        applicationList: [...seen.values()].slice(0, 3),
      });
    }
    return out.reverse();
  }

  /** The applications running on the workflows that use one version of an approval (paged, searchable). */
  async versionApplications(code: string, freezeId: string, search: string, page: number) {
    const [[head]] = await this.db.pool.query<any[]>(`SELECT id FROM ${CRM.frozenApprovals} WHERE id=? AND source_approval_code=?`, [freezeId, code]);
    if (!head) throw new Problem(404, 'That version does not belong to this approval.');
    const [uses] = await this.db.pool.query<any[]>(`SELECT DISTINCT workflow_freeze_id FROM ${CRM.frozenWorkflowApprovalAssignments} WHERE approval_freeze_id=?`, [freezeId]);
    return this.freezes.applicationsPage(uses.map(u => u.workflow_freeze_id as string), search, page);
  }
}
