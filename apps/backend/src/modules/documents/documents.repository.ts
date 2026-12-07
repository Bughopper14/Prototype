import crypto from 'node:crypto';
import {Injectable} from '@nestjs/common';
import {approverLabel, COMPARISON_SECTION, DEED_SECTION, screenOfForm} from '@liugong/shared';
import type {PoolConnection} from 'mysql2/promise';
import {CrmDatabase} from '../../core/db/crm-database';
import {CRM} from '../../core/db/crm-tables';
import {ensure} from '../../core/domain';
import {comparisonState} from './comparison-state';
import {userNames} from '../../core/db/user-names';
import {type UserId} from '../../core/db/user-id';
import {type Actor} from '../auth/session';
import {visibleApplicationIdsForActor} from '../applications/application-visibility';

type Conn = Pick<PoolConnection, 'query' | 'execute'>;

/** The signed FAP form (crm_master_document_types.code); uploading it unlocks "Submit FAP stage". */
export const FAP_DOCUMENT_CODE = 'FAP';

const fileModel = (f: any, who: (id: unknown) => string | null, isCurrent = true) => ({
  id: f.id,
  checklistId: f.checklist_id,
  applicationId: f.application_id,
  stakeholderId: (f.stakeholder_id as string | null | undefined) || null,
  fileName: f.file_name,
  storagePath: f.storage_path,
  isCurrent,
  fileSize: Number(f.file_size),
  mimeType: f.mime_type,
  uploadedBy: who(f.uploaded_by),
  createdAt: f.uploaded_at || f.created_at,
  approvalStatus: (f.approval_status as string | undefined) || 'NOT_STARTED',
  approvedAt: f.approved_at || null,
  approvedBy: who(f.approved_by),
  isActive: f.is_active === undefined || f.is_active === null ? true : Number(f.is_active) === 1,
});

/**
 * Document checklist of an application (crm_application_document_checklists): the default documents of its workflow
 * stages plus what was added for it (crm_application_document_overrides), and the uploaded files
 * (crm_application_document_files, versioned, soft-deleted).
 */
/**
 * Whether a checklist document is mandatory is not stored on the checklist: it follows the workflow. The override of the
 * application wins, then the document of the workflow stage. Needs the aliases o (override) and sd (workflow stage
 * document).
 */
const MANDATORY = 'COALESCE(o.is_mandatory,sd.is_mandatory,0)';

export type DocumentMapping = {
  documentCode: string;
  targetType: 'FORM' | 'SECTION';
  targetCode: string;
  inheritApproval: boolean;
  blockManualUpload: boolean;
};

@Injectable()
export class DocumentsRepository {
  constructor(private readonly db: CrmDatabase) {}

  /** Internal document -> parent (FORM or SECTION) mapping from crm_master_mapping_documents. */
  async mappings(conn: Conn = this.db.pool): Promise<Map<string, DocumentMapping>> {
    const [rows] = await conn.execute<any[]>(
      `SELECT document_code, target_type, target_code, inherit_approval, block_manual_upload
       FROM ${CRM.masterMappingDocuments}`,
    );
    return new Map(
      rows.map(r => [
        String(r.document_code).toUpperCase(),
        {
          documentCode: String(r.document_code).toUpperCase(),
          targetType: String(r.target_type).toUpperCase() as 'FORM' | 'SECTION',
          targetCode: String(r.target_code),
          inheritApproval: Number(r.inherit_approval) === 1,
          blockManualUpload: Number(r.block_manual_upload) === 1,
        },
      ]),
    );
  }

  /**
   * Adds the checklist rows the application does not have yet: the default documents of every stage of its workflow
   * (is_default=1) minus the ones removed for this application, plus the documents added for it (pool documents,
   * other master documents, free-name documents). Safe to run again: existing rows are kept.
   */
  async seedChecklist(conn: Conn, applicationId: string, workflowFreezeId: string, by: UserId): Promise<number> {
    const [res1]: any = await conn.execute(
      `INSERT IGNORE INTO ${CRM.applicationDocumentChecklists}
         (id,application_id,workflow_freeze_id,stage_code,document_type_id,document_code,source_type,override_id,assigned_role,
          created_by)
       SELECT UUID(),?,sd.workflow_freeze_id,sd.stage_code,sd.document_type_id,t.code,IF(sd.is_default=1,'DEFAULT','ADDED'),o.id,
              COALESCE(o.department_code,st.department_code),?
       FROM ${CRM.frozenWorkflowStageDocuments} sd
       JOIN ${CRM.frozenWorkflowStages} st ON st.workflow_freeze_id=sd.workflow_freeze_id AND st.code=sd.stage_code
       JOIN ${CRM.masterDocumentTypes} t ON t.id=sd.document_type_id
       LEFT JOIN ${CRM.applicationDocumentOverrides} o
              ON o.application_id=? AND o.stage_code=sd.stage_code AND o.document_code=sd.document_code AND o.document_type_id IS NULL AND o.custom_name IS NULL AND o.is_active=1
       WHERE sd.workflow_freeze_id=?
         AND ((sd.is_default=1 AND NOT (o.id IS NOT NULL AND o.action='REMOVE')) OR (sd.is_default=0 AND o.action='ADD'))
         AND NOT EXISTS (
           SELECT 1 FROM ${CRM.applicationDocumentChecklists} ex
           WHERE ex.application_id=? AND ex.stage_code=sd.stage_code AND ex.document_type_id=sd.document_type_id
         )`,
      [applicationId, by, applicationId, workflowFreezeId, applicationId],
    );
    const [res2]: any = await conn.execute(
      `INSERT IGNORE INTO ${CRM.applicationDocumentChecklists}
         (id,application_id,workflow_freeze_id,stage_code,document_type_id,document_code,source_type,override_id,assigned_role,created_by)
       SELECT UUID(),o.application_id,o.workflow_freeze_id,o.stage_code,o.document_type_id,o.document_code,'ADDED',o.id,
              COALESCE(o.department_code,st.department_code),?
       FROM ${CRM.applicationDocumentOverrides} o
       JOIN ${CRM.frozenWorkflowStages} st ON st.workflow_freeze_id=o.workflow_freeze_id AND st.code=o.stage_code
       WHERE o.application_id=? AND o.action='ADD' AND o.is_active=1 AND (o.document_type_id IS NOT NULL OR o.custom_name IS NOT NULL)
         AND NOT EXISTS (
           SELECT 1 FROM ${CRM.applicationDocumentChecklists} ex
           WHERE ex.application_id=? AND ex.override_id=o.id
         )`,
      [by, applicationId, applicationId],
    );
    return Number(res1?.affectedRows || 0) + Number(res2?.affectedRows || 0);
  }

  /**
   * The department codes the CRM already uses on a stage or on a document override. The list a person chooses from is made by the
   * workflow service (the departments of User Management plus these), because this file may only name CRM tables.
   */
  async departments(): Promise<{code: string; name: string}[]> {
    const [rows] = await this.db.pool.query<any[]>(
      `SELECT department_code FROM (
         SELECT department_code FROM ${CRM.frozenWorkflowStages}
         UNION SELECT department_code FROM ${CRM.applicationDocumentOverrides}
       ) d WHERE department_code IS NOT NULL AND department_code<>'' ORDER BY department_code`,
    );
    return rows.map(r => ({code: String(r.department_code), name: String(r.department_code)}));
  }

  /** A checklist row with no file and no approval can be removed without losing work. */
  private async untouched(conn: Conn, checklistId: string) {
    const [rows] = await conn.execute<any[]>(
      `SELECT c.status,c.approval_status,
              (SELECT COUNT(*) FROM ${CRM.applicationDocumentFiles} f WHERE f.checklist_id=c.id AND f.deleted_at IS NULL AND f.is_active=1) AS files
       FROM ${CRM.applicationDocumentChecklists} c WHERE c.id=? FOR UPDATE`,
      [checklistId],
    );
    const r = rows[0];
    return !r || (Number(r.files) === 0 && r.status === 'PENDING' && r.approval_status === 'NOT_STARTED');
  }

  /** What a user can add to one application's checklist, and what has been customised already. */
  async overrideOptions(applicationId: string, workflowFreezeId: string) {
    const [pool] = await this.db.pool.execute<any[]>(
      `SELECT sd.stage_code,t.code,t.name,sd.is_mandatory
       FROM ${CRM.frozenWorkflowStageDocuments} sd
       JOIN ${CRM.masterDocumentTypes} t ON t.id=sd.document_type_id
       WHERE sd.workflow_freeze_id=? AND sd.is_default=0
         AND NOT EXISTS (SELECT 1 FROM ${CRM.applicationDocumentOverrides} o
                         WHERE o.application_id=? AND o.stage_code=sd.stage_code AND o.document_code=sd.document_code AND o.document_type_id IS NULL AND o.custom_name IS NULL AND o.is_active=1)
       ORDER BY sd.stage_code,sd.sort_order`,
      [workflowFreezeId, applicationId],
    );
    const [masters] = await this.db.pool.execute<any[]>(
      `SELECT t.code,t.name FROM ${CRM.masterDocumentTypes} t
       WHERE NOT EXISTS (SELECT 1 FROM ${CRM.frozenWorkflowStageDocuments} sd
                         WHERE sd.workflow_freeze_id=? AND sd.document_type_id=t.id)
         AND NOT EXISTS (SELECT 1 FROM ${CRM.applicationDocumentOverrides} o
                         WHERE o.application_id=? AND o.document_type_id=t.id AND o.is_active=1)
       ORDER BY t.sort_order`,
      [workflowFreezeId, applicationId],
    );
    const [overrides] = await this.db.pool.execute<any[]>(
      `SELECT o.id,o.action,o.stage_code,o.reason,o.custom_name,
              o.department_code,o.is_mandatory,o.created_by,o.created_at,
              COALESCE(t.code,t2.code) AS code,COALESCE(t.name,t2.name,o.custom_name) AS name
       FROM ${CRM.applicationDocumentOverrides} o
       LEFT JOIN ${CRM.masterDocumentTypes} t ON t.id=o.document_type_id
       LEFT JOIN ${CRM.masterDocumentTypes} t2 ON t2.code=o.document_code
       WHERE o.application_id=? AND o.is_active=1 ORDER BY o.created_at`,
      [applicationId],
    );
    const who = await userNames(overrides.map(r => r.created_by));
    return {
      pool: pool.map(r => ({
        stageCode: r.stage_code,
        code: r.code,
        name: r.name,
        isMandatory: !!r.is_mandatory,
      })),
      masters: masters.map(r => ({code: r.code, name: r.name})),
      overrides: overrides.map(r => ({
        id: r.id,
        action: r.action,
        stageCode: r.stage_code,
        code: r.code,
        name: r.name,
        customName: r.custom_name,
        departmentCode: r.department_code,
        isMandatory: r.is_mandatory === null ? null : !!r.is_mandatory,
        reason: r.reason,
        by: who(r.created_by),
        at: r.created_at,
      })),
    };
  }

  /**
   * ADD or REMOVE one document for one application. REMOVE only works on a default document of the application's
   * workflow, and only while it holds no file and no check.
   */
  async addOverride(
    conn: Conn,
    o: {
      applicationId: string;
      workflowFreezeId: string;
      stageCode: string;
      action: 'ADD' | 'REMOVE';
      /** A document the workflow offers in this stage (stage + document code). */
      workflowDocumentCode?: string | null;
      /** Another master document type. */
      documentCode?: string | null;
      customName?: string | null;
      description?: string | null;
      departmentCode?: string | null;
      isMandatory?: boolean | null;
      reason?: string | null;
      /** Added by the system (a scan or a deed file that has no checklist row yet): the department is the stage's own, which may be empty. */
      systemAdded?: boolean;
      by: UserId;
    },
  ) {
    const [stage] = await conn.execute<any[]>(`SELECT code FROM ${CRM.frozenWorkflowStages} WHERE code=? AND workflow_freeze_id=?`, [o.stageCode, o.workflowFreezeId]);
    ensure(stage.length, 'Stage does not belong to the workflow of this application', 422);
    const wsdCode = o.workflowDocumentCode || null;
    let typeId: string | null = null;
    let sd: any = null;
    if (wsdCode) {
      const [rows] = await conn.execute<any[]>(
        `SELECT * FROM ${CRM.frozenWorkflowStageDocuments} WHERE workflow_freeze_id=? AND stage_code=? AND document_code=?`,
        [o.workflowFreezeId, o.stageCode, wsdCode],
      );
      sd = rows[0];
      ensure(sd, 'Document is not part of this stage', 422);
    }
    if (o.action === 'REMOVE') {
      ensure(sd && sd.is_default, 'Only a default document of the stage can be removed', 422);
      const [row] = await conn.execute<any[]>(
        `SELECT id FROM ${CRM.applicationDocumentChecklists} WHERE application_id=? AND stage_code=? AND document_code=?`,
        [o.applicationId, o.stageCode, wsdCode],
      );
      if (row[0]) {
        ensure(await this.untouched(conn, row[0].id), 'This document already has a file or a check and cannot be removed', 409);
        await conn.execute(`DELETE FROM ${CRM.applicationDocumentChecklists} WHERE id=?`, [row[0].id]);
      }
    } else if (wsdCode) {
      ensure(!sd.is_default, 'This document is already on the checklist', 409);
      ensure(o.departmentCode || o.systemAdded, 'Choose the department responsible for the document', 422);
    } else if (o.documentCode) {
      ensure(o.departmentCode || o.systemAdded, 'Choose the department responsible for the document', 422);
      const [rows] = await conn.execute<any[]>(`SELECT id FROM ${CRM.masterDocumentTypes} WHERE code=?`, [o.documentCode as string]);
      ensure(rows[0], 'Document type not found', 404);
      typeId = rows[0].id;
      const [dup] = await conn.execute<any[]>(
        `SELECT id FROM ${CRM.applicationDocumentChecklists} WHERE application_id=? AND stage_code=? AND document_type_id=?`,
        [o.applicationId, o.stageCode, typeId],
      );
      ensure(!dup.length, 'This document is already on the checklist of the stage', 409);
    } else {
      ensure(String(o.customName || '').trim(), 'Give the document a name', 422);
      ensure(o.departmentCode || o.systemAdded, 'Choose the department responsible for the document', 422);
      // the same name twice in one stage is the same document: refused like the master and workflow documents are
      const [same] = await conn.execute<any[]>(
        `SELECT id FROM ${CRM.applicationDocumentOverrides}
         WHERE application_id=? AND stage_code=? AND action='ADD' AND is_active=1 AND LOWER(TRIM(custom_name))=LOWER(?)`,
        [o.applicationId, o.stageCode, String(o.customName).trim()],
      );
      ensure(!same.length, 'A document with this name is already on the checklist of the stage', 409);
    }
    // one live customisation per document of a stage (the old unique key on the workflow document did this)
    const docCode = wsdCode ?? o.documentCode ?? null;
    if (docCode) {
      const [live] = await conn.execute<any[]>(
        `SELECT id FROM ${CRM.applicationDocumentOverrides} WHERE application_id=? AND stage_code=? AND document_code=? AND is_active=1 FOR UPDATE`,
        [o.applicationId, o.stageCode, docCode],
      );
      ensure(!live.length, 'This document was already customised for this application. Undo that first.', 409);
    }
    if (wsdCode)
      await conn.execute(
        `DELETE FROM ${CRM.applicationDocumentOverrides} WHERE application_id=? AND stage_code=? AND document_code=? AND document_type_id IS NULL AND custom_name IS NULL AND is_active=0`,
        [o.applicationId, o.stageCode, wsdCode],
      );
    const id = crypto.randomUUID();
    await conn.execute(
      `INSERT INTO ${CRM.applicationDocumentOverrides}
         (id,application_id,workflow_freeze_id,stage_code,action,document_type_id,document_code,custom_name,description,
          department_code,is_mandatory,reason,added_by_user_id,created_by)
       VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?)`,
      [
        id,
        o.applicationId,
        o.workflowFreezeId,
        o.stageCode,
        o.action,
        typeId,
        wsdCode ?? o.documentCode ?? null,
        wsdCode || typeId ? null : String(o.customName).trim(),
        o.description || null,
        o.action === 'ADD' ? (o.departmentCode ?? null) : null,
        o.isMandatory === undefined || o.isMandatory === null ? null : o.isMandatory ? 1 : 0,
        o.reason || null,
        o.by,
        o.by,
      ],
    );
    await this.seedChecklist(conn, o.applicationId, o.workflowFreezeId, o.by);
    return id;
  }

  /** Cancels a customisation: the document goes back to what the workflow says. */
  async cancelOverride(conn: Conn, applicationId: string, workflowFreezeId: string, overrideId: string, by: UserId) {
    const [rows] = await conn.execute<any[]>(
      `SELECT * FROM ${CRM.applicationDocumentOverrides} WHERE id=? AND application_id=? AND is_active=1 FOR UPDATE`,
      [overrideId, applicationId],
    );
    const o = rows[0];
    ensure(o, 'Customisation not found', 404);
    if (o.action === 'ADD') {
      const [row] = await conn.execute<any[]>(`SELECT id FROM ${CRM.applicationDocumentChecklists} WHERE application_id=? AND override_id=?`, [
        applicationId,
        overrideId,
      ]);
      if (row[0]) {
        ensure(await this.untouched(conn, row[0].id), 'This document already has a file or a check and cannot be taken off', 409);
        await conn.execute(`DELETE FROM ${CRM.applicationDocumentChecklists} WHERE id=?`, [row[0].id]);
      }
    }
    await conn.execute(`UPDATE ${CRM.applicationDocumentOverrides} SET is_active=0,updated_by=? WHERE id=?`, [by, overrideId]);
    await this.seedChecklist(conn, applicationId, workflowFreezeId, by);
  }

  /**
   * Ensures an optional checklist row exists for a master document code (e.g. `DEED` attached from the Legal modal)
   * when the application's workflow did not seed it onto any stage checklist yet.
   */
  async ensureMasterChecklistRow(conn: Conn, applicationId: string, documentCode: string, by: UserId) {
    const code = String(documentCode || '').trim().toUpperCase();
    const existing = await this.checklistRow(conn, applicationId, code);
    if (existing) return existing;

    const [[app]] = await conn.execute<any[]>(`SELECT workflow_freeze_id FROM ${CRM.applications} WHERE id=? LIMIT 1`, [applicationId]);
    ensure(app, 'Application not found', 404);
    const [[master]] = await conn.execute<any[]>(`SELECT id,code FROM ${CRM.masterDocumentTypes} WHERE code=? LIMIT 1`, [code]);
    ensure(master, 'Checklist item not found', 404);

    const [stages] = await conn.execute<any[]>(
      `SELECT st.code,st.department_code,st.form_code,
              EXISTS(
                SELECT 1 FROM ${CRM.frozenWorkflowApprovalAssignments} a
                WHERE a.workflow_freeze_id=st.workflow_freeze_id AND a.stage_code=st.code AND a.scope_type='SECTION' AND a.section_code=?
              ) AS has_deed_approval
       FROM ${CRM.frozenWorkflowStages} st
       WHERE st.workflow_freeze_id=?
       ORDER BY st.sort_order`,
      [DEED_SECTION, app.workflow_freeze_id],
    );
    const targetStage =
      (code === 'DEED' ? stages.find(s => Boolean(s.has_deed_approval)) : null) ||
      stages.find(s => screenOfForm(s.form_code) === 'FAP') ||
      stages[0];
    ensure(targetStage, 'No workflow stage available for document checklist', 422);

    const [[sd]] = await conn.execute<any[]>(
      `SELECT is_default FROM ${CRM.frozenWorkflowStageDocuments} WHERE workflow_freeze_id=? AND stage_code=? AND document_code=? LIMIT 1`,
      [app.workflow_freeze_id, targetStage.code, code],
    );
    if (sd && Number(sd.is_default) === 1) {
      const [[removed]] = await conn.execute<any[]>(
        `SELECT id FROM ${CRM.applicationDocumentOverrides}
         WHERE application_id=? AND stage_code=? AND document_code=? AND action='REMOVE' AND is_active=1 LIMIT 1`,
        [applicationId, targetStage.code, code],
      );
      if (removed?.id) {
        await this.cancelOverride(conn, applicationId, app.workflow_freeze_id, removed.id, by);
      } else {
        await this.seedChecklist(conn, applicationId, app.workflow_freeze_id, by);
      }
    } else {
      await this.addOverride(conn, {
        applicationId,
        workflowFreezeId: app.workflow_freeze_id,
        stageCode: targetStage.code,
        action: 'ADD',
        ...(sd ? {workflowDocumentCode: code} : {documentCode: code}),
        departmentCode: targetStage.department_code || null,
        systemAdded: true,
        isMandatory: false,
        reason: 'Attached from Legal deed',
        by,
      });
    }

    const created = await this.checklistRow(conn, applicationId, code);
    ensure(created, 'Checklist item not found', 404);
    return created;
  }

  /** Checklist rows with their files, in the shape the Documents tab uses. */
  async read(applicationId: string, conn: Conn = this.db.pool) {
    const [rows] = await conn.execute<any[]>(
      `SELECT c.*,COALESCE(t.code,CONCAT('CUSTOM_',LEFT(c.id,8))) AS code,COALESCE(t.name,o.custom_name) AS name,
              COALESCE(s.code,c.stage_code) AS stage_code,COALESCE(s.name,c.stage_code) AS stage_name,${MANDATORY} AS is_mandatory
       FROM ${CRM.applicationDocumentChecklists} c
       LEFT JOIN ${CRM.frozenWorkflowStages} s ON (s.workflow_freeze_id=c.workflow_freeze_id OR s.workflow_freeze_id=(SELECT workflow_freeze_id FROM ${CRM.applications} WHERE id=c.application_id)) AND s.code=c.stage_code
       LEFT JOIN ${CRM.masterDocumentTypes} t ON t.id=c.document_type_id OR (c.document_type_id IS NULL AND t.code=c.document_code)
       LEFT JOIN ${CRM.applicationDocumentOverrides} o ON o.id=c.override_id
       LEFT JOIN ${CRM.frozenWorkflowStageDocuments} sd ON (sd.workflow_freeze_id=c.workflow_freeze_id OR sd.workflow_freeze_id=(SELECT workflow_freeze_id FROM ${CRM.applications} WHERE id=c.application_id)) AND sd.stage_code=c.stage_code AND sd.document_code=c.document_code
       WHERE c.application_id=? ORDER BY COALESCE(t.sort_order,100000),c.created_at`,
      [applicationId],
    );
    const [files] = await conn.execute<any[]>(
      `SELECT * FROM ${CRM.applicationDocumentFiles} WHERE application_id=? AND deleted_at IS NULL
       ORDER BY uploaded_at,created_at,id`,
      [applicationId],
    );
    const who = await userNames([...files.flatMap(f => [f.uploaded_by, f.approved_by]), ...rows.map(r => r.decided_by)], conn);
    return rows.map(d => {
      const allRowFiles = files.filter(f => f.checklist_id === d.id);
      const activeFiles = allRowFiles.filter(f => f.is_active === undefined || f.is_active === null || Number(f.is_active) === 1);
      const historicalFiles = allRowFiles.filter(f => f.is_active !== undefined && f.is_active !== null && Number(f.is_active) === 0);
      return {
        id: d.id,
        applicationId: d.application_id,
        documentCode: d.code,
        documentName: d.name,
        /** Workflow stage the document belongs to (crm_application_document_checklists.stage_code). */
        stageCode: d.stage_code,
        stageName: d.stage_name,
        /** DEFAULT = from the workflow; ADDED = added for this application only. */
        source: d.source_type,
        overrideId: d.override_id,
        assignedRole: d.assigned_role,
        isMandatory: !!d.is_mandatory,
        /** PENDING / UPLOADED / SUBMITTED / APPROVED (see applications/workflow/checklist-status). */
        status: d.status,
        approvalStatus: d.approval_status,
        approvalRemarks: d.approval_remarks ?? null,
        decidedBy: who(d.decided_by),
        decidedAt: d.decided_at ?? null,
        files: activeFiles.map((f, idx) => fileModel(f, who, idx === activeFiles.length - 1)),
        historicalFiles: historicalFiles.map(f => fileModel(f, who, false)),
      };
    });
  }

  async readFile(fileId: string) {
    const [rows] = await this.db.pool.execute<any[]>(
      `SELECT * FROM ${CRM.applicationDocumentFiles} WHERE id=? AND deleted_at IS NULL`,
      [fileId],
    );
    return rows[0] ? fileModel(rows[0], await userNames([rows[0].uploaded_by, rows[0].approved_by])) : null;
  }

  /** The checklist row of a document with the number of files it has and the stage and document code it comes from (for its approval). */
  async approvalRow(applicationId: string, checklistId: string) {
    const [rows] = await this.db.pool.execute<any[]>(
      `SELECT c.stage_code,c.document_code,(SELECT COUNT(*) FROM ${CRM.applicationDocumentFiles} f WHERE f.checklist_id=c.id AND f.deleted_at IS NULL AND f.is_active=1) AS n
       FROM ${CRM.applicationDocumentChecklists} c WHERE c.id=? AND c.application_id=?`,
      [checklistId, applicationId],
    );
    return rows[0] ? {stageCode: rows[0].stage_code as string, documentCode: rows[0].document_code as string | null, fileCount: Number(rows[0].n)} : null;
  }

  /** Every active file of the application's checklist (the ones the checklist lists), with its document and stage, for the ZIP. */
  async filesForZip(applicationId: string) {
    const [rows] = await this.db.pool.execute<any[]>(
      // a document typed by name for one application has no master type: it is listed (and zipped) like any other
      `SELECT f.id,f.file_name,f.storage_path,COALESCE(t.code,c.document_code,CONCAT('CUSTOM_',LEFT(c.id,8))) AS code,s.name AS stage_name
       FROM ${CRM.applicationDocumentFiles} f
       JOIN ${CRM.applicationDocumentChecklists} c ON c.id=f.checklist_id
       LEFT JOIN ${CRM.masterDocumentTypes} t ON t.id=c.document_type_id
       LEFT JOIN ${CRM.frozenWorkflowStages} s ON s.workflow_freeze_id=c.workflow_freeze_id AND s.code=c.stage_code
       WHERE f.application_id=? AND f.deleted_at IS NULL AND f.is_active=1
       ORDER BY COALESCE(t.sort_order,100000),f.uploaded_at,f.created_at,f.id`,
      [applicationId],
    );
    return rows.map(r => ({
      id: r.id as string,
      fileName: r.file_name as string,
      storagePath: r.storage_path as string,
      code: r.code as string,
      stageName: (r.stage_name as string | null) ?? '',
    }));
  }

  /** The checklist row by its id or by its document type code. */
  async checklistRow(conn: Conn, applicationId: string, idOrCode: string) {
    const [rows] = await conn.execute<any[]>(
      `SELECT c.*,COALESCE(t.code,c.document_code,CONCAT('CUSTOM_',LEFT(c.id,8))) AS code FROM ${CRM.applicationDocumentChecklists} c
       LEFT JOIN ${CRM.masterDocumentTypes} t ON t.id=c.document_type_id
       WHERE c.application_id=? AND (c.id=? OR t.code=? OR c.document_code=?) FOR UPDATE`,
      [applicationId, idOrCode, String(idOrCode).toUpperCase(), String(idOrCode).toUpperCase()],
    );
    return rows[0] || null;
  }

  /**
   * Stores a new active file on the checklist row.
   * For single-slot documents (FAP, NIB, NPWP Usaha, or a specific stakeholder's KTP/Passport/KITAS/NPWP), pass `replace`: the earlier active
   * files become history (`is_active = 0`, `deleted_at` stays NULL, the file stays where it is). Only a deleted file goes to bin/ (deleteFile).
   */
  async addFile(
    conn: Conn,
    applicationId: string,
    checklistIdOrCode: string,
    file: {fileName: string; originalFileName: string | null; storagePath: string; size: number; mimeType: string; stakeholderId?: string | null},
    by: UserId,
    /** A replaced file that was never submitted (not in `submitted`) is a plain replace: deleted and moved to the bin by `toBin`; any other stays as history. */
    replace?: {mode: 'SINGLE_DOC' | 'STAKEHOLDER_PREFIX'; prefix?: string; toBin?: (storagePath: string) => Promise<string>; submitted?: Set<string>},
  ) {
    const row = await this.checklistRow(conn, applicationId, checklistIdOrCode);
    ensure(row, 'Checklist item not found', 404);

    const removed: string[] = [];
    if (replace) {
      let existingRows: any[] = [];
      if (replace.mode === 'SINGLE_DOC') {
        // the document's own file only: a stakeholder's file filed on the same row (their NPWP on NPWP) is another document
        const [rows] = await conn.execute<any[]>(
          `SELECT id,approval_status,storage_path FROM ${CRM.applicationDocumentFiles}
           WHERE checklist_id=? AND stakeholder_id IS NULL AND deleted_at IS NULL AND is_active=1 FOR UPDATE`,
          [row.id],
        );
        existingRows = rows;
      } else if (replace.mode === 'STAKEHOLDER_PREFIX' && file.stakeholderId && replace.prefix) {
        const [rows] = await conn.execute<any[]>(
          `SELECT id,approval_status,storage_path FROM ${CRM.applicationDocumentFiles}
           WHERE checklist_id=? AND stakeholder_id=? AND deleted_at IS NULL AND is_active=1 AND file_name LIKE ? FOR UPDATE`,
          [row.id, file.stakeholderId, `${replace.prefix.replace(/_/g, '\\_')}%`],
        );
        existingRows = rows;
      }

      for (const old of existingRows) {
        // submitted before, also when the rejection of its stage opened it again: it is in a submitted FAP snapshot, or it is a
        // signed FAP whose review was closed (workflows without an approval for the deeds or the FAP leave no other trace)
        const [[past]] = await conn.execute<any[]>(
          `SELECT EXISTS(SELECT 1 FROM ${CRM.frozenFapDocumentFiles} WHERE source_file_id=?)
               OR EXISTS(SELECT 1 FROM ${CRM.fapDocumentOcrComparisons} WHERE document_file_id=? AND comparison_status='APPROVED') AS submitted`,
          [old.id, old.id],
        );
        // never submitted: a plain replace, thrown away like a deleted file
        if (replace.toBin && !Number(past.submitted) && !replace.submitted?.has(old.id) && !['IN_APPROVAL', 'APPROVED', 'REJECTED'].includes(old.approval_status)) {
          const binPath = await replace.toBin(old.storage_path);
          await conn.execute(`UPDATE ${CRM.applicationDocumentFiles} SET deleted_at=CURRENT_TIMESTAMP(3),is_active=0,storage_path=?,updated_by=? WHERE id=?`, [binPath, by, old.id]);
          removed.push(old.id);
          continue;
        }
        // the replaced file stays as history of the document (is_active=0, still in storage/documents)
        await conn.execute(`UPDATE ${CRM.applicationDocumentFiles} SET is_active=0,updated_by=? WHERE id=?`, [by, old.id]);
      }
    }

    const id = crypto.randomUUID();
    await conn.execute(
      `INSERT INTO ${CRM.applicationDocumentFiles}
         (id,checklist_id,application_id,stakeholder_id,file_name,original_file_name,storage_path,file_size,mime_type,
          uploaded_by,is_active,created_by)
       VALUES (?,?,?,?,?,?,?,?,?,?,1,?)`,
      [id, row.id, applicationId, file.stakeholderId ?? null, file.fileName, file.originalFileName, file.storagePath, file.size, file.mimeType, by, by],
    );
    // A new file makes the document UPLOADED again, also when it was verified: the checklist document is one bundle, so it needs its approval again
    // (the approval of a document that changed after it was approved can be asked for once more: see ApprovalsService.startScope).
    await this.setFileStatus(conn, row.id, 'UPLOADED', by);
    await this.syncFapUploaded(conn, applicationId, by);
    return {id, checklistId: row.id, documentCode: row.code, removed};
  }

  /**
   * Soft-deletes an active unapproved file (sets deleted_at & is_active=0) and moves it to bin/.
   * Already-approved files and files in an ongoing approval round cannot be removed.
   */
  async deleteFile(
    conn: Conn,
    applicationId: string,
    fileId: string,
    by: UserId,
    moveToBin?: (storagePath: string) => Promise<string>,
  ) {
    const [rows] = await conn.execute<any[]>(
      `SELECT checklist_id,storage_path,approval_status FROM ${CRM.applicationDocumentFiles} WHERE id=? AND application_id=? AND deleted_at IS NULL AND is_active=1 FOR UPDATE`,
      [fileId, applicationId],
    );
    ensure(rows.length, 'File not found in this application', 404);
    const checklistId = rows[0].checklist_id;
    const fileApprovalStatus = String(rows[0].approval_status || 'NOT_STARTED').toUpperCase();
    const [running] = await conn.execute<any[]>(
      `SELECT 1 FROM ${CRM.applicationApprovalSteps} WHERE document_checklist_id=? AND status IN ('PENDING','WAITING') LIMIT 1`,
      [checklistId],
    );
    ensure(!running.length && fileApprovalStatus !== 'APPROVED', 'The file of a document that is being verified, or is already approved, cannot be deleted', 409);
    const binPath = moveToBin ? await moveToBin(rows[0].storage_path) : rows[0].storage_path;
    await conn.execute(
      `UPDATE ${CRM.applicationDocumentFiles} SET deleted_at=CURRENT_TIMESTAMP(3),is_active=0,storage_path=?,updated_by=? WHERE id=?`,
      [binPath, by, fileId],
    );
    const [remaining] = await conn.execute<any[]>(
      `SELECT id FROM ${CRM.applicationDocumentFiles} WHERE checklist_id=? AND deleted_at IS NULL AND is_active=1 LIMIT 1`,
      [checklistId],
    );
    await this.setFileStatus(conn, checklistId, remaining.length ? 'UPLOADED' : 'PENDING', by);
    await this.restoreDecision(conn, checklistId, by);
    await this.syncFapUploaded(conn, applicationId, by);
  }

  /**
   * After a file is taken away, what is left can be exactly what was already decided (the file added since is gone): the document goes back to
   * that decision. While a file without a decision is left it stays NOT_STARTED.
   */
  private async restoreDecision(conn: Conn, checklistId: string, by: UserId) {
    await conn.execute(
      `UPDATE ${CRM.applicationDocumentChecklists} c
       JOIN (SELECT checklist_id,
                    IF(SUM(approval_status='APPROVED')=COUNT(*),'APPROVED',
                       IF(SUM(approval_status IN ('APPROVED','REJECTED'))=COUNT(*),'REJECTED',NULL)) AS decided,
                    MAX(approved_at) AS approved_at
             FROM ${CRM.applicationDocumentFiles} WHERE checklist_id=? AND deleted_at IS NULL AND is_active=1 GROUP BY checklist_id) f ON f.checklist_id=c.id
       SET c.approval_status=f.decided,c.decided_at=IF(f.decided='APPROVED',f.approved_at,NULL),c.updated_by=?
       WHERE c.id=? AND f.decided IS NOT NULL AND c.approval_status='NOT_STARTED'`,
      [checklistId, by, checklistId],
    );
  }

  /**
   * The state of a checklist row is stored on the row (not computed: the lists read it for every application; a stored value costs 2 ms where the
   * computed one cost 57 s for 552 applications, measured). Two writers, so each fact has one place:
   *  - setFileStatus: `status` follows the FILES (PENDING without a file, UPLOADED with one; saveStatuses then makes it SUBMITTED or APPROVED). A new or removed file also takes the approval back to
   *    NOT_STARTED (the checklist document is one bundle, so it needs its approval again); while a round is still running it stays IN_APPROVAL.
   *  - setApproval: `approval_status` + approval_remarks + decided_by / decided_at follow the approval round of the document.
   */
  async setFileStatus(conn: Conn, checklistId: string, status: 'PENDING' | 'UPLOADED', by: UserId) {
    await conn.execute(
      `UPDATE ${CRM.applicationDocumentChecklists}
       SET status=?,
           approval_status=IF(EXISTS(SELECT 1 FROM ${CRM.applicationApprovalSteps} s WHERE s.document_checklist_id=? AND s.status IN ('PENDING','WAITING')),'IN_APPROVAL','NOT_STARTED'),
           approval_remarks=NULL,decided_by=NULL,decided_at=NULL,updated_by=? WHERE id=?`,
      [status, checklistId, by, checklistId],
    );
  }

  /** Stores the worked-out status of checklist rows; it is not a change someone made, so updated_at stays. */
  async saveStatuses(applicationId: string, docs: {id: string; status: string}[]) {
    for (const d of docs)
      await this.db.pool.execute(
        `UPDATE ${CRM.applicationDocumentChecklists} SET status=?,updated_at=updated_at WHERE id=? AND application_id=? AND status<>?`,
        [d.status, d.id, applicationId, d.status],
      );
  }

  async setApproval(conn: Conn, checklistId: string, status: 'IN_APPROVAL' | 'REJECTED' | 'APPROVED', by: UserId, remarks: string | null = null, reopened = false) {
    const decided = status !== 'IN_APPROVAL';
    await conn.execute(
      `UPDATE ${CRM.applicationDocumentChecklists}
       SET approval_status=?,approval_remarks=?,decided_by=?,decided_at=${decided ? 'CURRENT_TIMESTAMP(3)' : 'NULL'},updated_by=? WHERE id=?`,
      [status, decided ? remarks : null, decided ? by : null, by, checklistId],
    );
    // Per-file approval tracking: files that were already APPROVED keep their APPROVED status and original approved_at date
    // (including when a higher-level stage/group rejection reopens the checklist scope: the file's own past approval stays until a new round starts on FAP).
    if (status === 'APPROVED') {
      await conn.execute(
        `UPDATE ${CRM.applicationDocumentFiles}
         SET approval_status='APPROVED',
             approved_at=CURRENT_TIMESTAMP(3),
             approved_by=?,
             updated_by=?
         WHERE checklist_id=? AND deleted_at IS NULL AND is_active=1 AND approval_status <> 'APPROVED'`,
        [by, by, checklistId],
      );
    } else if (status === 'IN_APPROVAL') {
      await conn.execute(
        `UPDATE ${CRM.applicationDocumentFiles}
         SET approval_status='IN_APPROVAL',updated_by=?
         WHERE checklist_id=? AND deleted_at IS NULL AND is_active=1 AND (approval_status <> 'APPROVED' OR EXISTS(SELECT 1 FROM ${CRM.masterDocumentTypes} t JOIN ${CRM.applicationDocumentChecklists} c ON c.document_type_id=t.id WHERE c.id=? AND t.code='FAP'))`,
        [by, checklistId, checklistId],
      );
    } else if (status === 'REJECTED' && !reopened) {
      await conn.execute(
        `UPDATE ${CRM.applicationDocumentFiles}
         SET approval_status='REJECTED',updated_by=?
         WHERE checklist_id=? AND deleted_at IS NULL AND is_active=1 AND approval_status <> 'APPROVED'`,
        [by, checklistId],
      );
    }
  }

  /** Marks active files of documents mapped to a Legal deed as APPROVED once that deed finishes its approval. */
  async approveDeedFiles(conn: Conn, applicationId: string, workflowFreezeId: string, deedId: string, by: UserId) {
    await conn.execute(
      `UPDATE ${CRM.applicationDocumentFiles} f
       JOIN ${CRM.applicationDocumentChecklists} c ON c.id=f.checklist_id
       JOIN ${CRM.masterMappingDocuments} m ON m.document_code=c.document_code AND m.target_type='SECTION' AND m.target_code='${DEED_SECTION}' AND m.inherit_approval=1
       SET f.approval_status='APPROVED', f.approved_at=CURRENT_TIMESTAMP(3), f.approved_by=?, f.updated_by=?
       WHERE f.application_id=? AND f.deleted_at IS NULL AND f.is_active=1 AND f.approval_status <> 'APPROVED'
         AND NOT EXISTS (
           SELECT 1 FROM ${CRM.frozenWorkflowApprovalAssignments} a
           WHERE a.workflow_freeze_id=? AND a.scope_type='DOCUMENT' AND a.stage_code=c.stage_code AND a.document_code=c.document_code
         )
         AND (f.stakeholder_id IS NULL OR f.stakeholder_id IN (SELECT id FROM ${CRM.fapLegalStakeholders} WHERE deed_id=?))`,
      [by, by, applicationId, workflowFreezeId, deedId],
    );
  }

  /** Marks active files of documents mapped to a stage's form (e.g. NIB, NPWP) as APPROVED once that stage finishes its approval. */
  async approveFormFiles(conn: Conn, applicationId: string, workflowFreezeId: string, formCode: string, by: UserId) {
    await conn.execute(
      `UPDATE ${CRM.applicationDocumentFiles} f
       JOIN ${CRM.applicationDocumentChecklists} c ON c.id=f.checklist_id
       JOIN ${CRM.masterMappingDocuments} m ON m.document_code=c.document_code AND m.target_type='FORM' AND m.target_code=? AND m.inherit_approval=1
       SET f.approval_status='APPROVED', f.approved_at=CURRENT_TIMESTAMP(3), f.approved_by=?, f.updated_by=?
       WHERE f.application_id=? AND f.deleted_at IS NULL AND f.is_active=1 AND f.approval_status <> 'APPROVED'
         AND NOT EXISTS (
           SELECT 1 FROM ${CRM.frozenWorkflowApprovalAssignments} a
           WHERE a.workflow_freeze_id=? AND a.scope_type='DOCUMENT' AND a.stage_code=c.stage_code AND a.document_code=c.document_code
         )`,
      [formCode, by, by, applicationId, workflowFreezeId],
    );
  }

  /** Is a round of the Document Comparison approval (the one about the signed FAP file) still waiting for a decision? */
  async comparisonRunning(applicationId: string, conn: Conn = this.db.pool) {
    const [rows] = await conn.execute<any[]>(
      `SELECT 1 FROM ${CRM.applicationApprovalSteps}
       WHERE application_id=? AND scope_type='SECTION' AND section_code='${COMPARISON_SECTION}' AND status IN ('PENDING','WAITING') LIMIT 1`,
      [applicationId],
    );
    return rows.length > 0;
  }

  /** Was a FAP file uploaded after the newest Document Comparison round started? That round then says nothing about it. */
  async comparisonStale(conn: Conn, applicationId: string) {
    const [rows] = await conn.execute<any[]>(
      `SELECT 1 FROM ${CRM.applicationDocumentFiles} f
       JOIN ${CRM.applicationDocumentChecklists} c ON c.id=f.checklist_id AND c.document_code='FAP'
       WHERE f.application_id=? AND f.deleted_at IS NULL AND f.is_active=1
         AND f.uploaded_at > (SELECT MIN(s.started_at) FROM ${CRM.applicationApprovalSteps} s
              WHERE s.application_id=? AND s.scope_type='SECTION' AND s.section_code='${COMPARISON_SECTION}'
                AND s.round_no=(SELECT MAX(x.round_no) FROM ${CRM.applicationApprovalSteps} x
                     WHERE x.application_id=? AND x.scope_type='SECTION' AND x.section_code='${COMPARISON_SECTION}'))
       LIMIT 1`,
      [applicationId, applicationId, applicationId],
    );
    return rows.length > 0;
  }

  /** The FAP profile's is_fap_doc_uploaded follows whether the signed FAP form has an active file. */
  async syncFapUploaded(conn: Conn, applicationId: string, by: UserId) {
    const [rows] = await conn.execute<any[]>(
      `SELECT COUNT(f.id) AS n FROM ${CRM.applicationDocumentFiles} f
       JOIN ${CRM.applicationDocumentChecklists} c ON c.id=f.checklist_id
       JOIN ${CRM.masterDocumentTypes} t ON t.id=c.document_type_id
       WHERE f.application_id=? AND f.deleted_at IS NULL AND f.is_active=1 AND t.code=?`,
      [applicationId, FAP_DOCUMENT_CODE],
    );
    await conn.execute(`UPDATE ${CRM.fapApplicationProfiles} SET is_fap_doc_uploaded=?,updated_by=? WHERE application_id=?`, [
      Number(rows[0].n) > 0 ? 1 : 0,
      by,
      applicationId,
    ]);
  }

  /** The current file of the signed FAP form, if any. */
  async currentFapFile(applicationId: string) {
    const docs = await this.read(applicationId);
    const fap = docs.find(d => d.documentCode === FAP_DOCUMENT_CODE);
    const file = fap?.files.find(f => f.isCurrent) || fap?.files[fap.files.length - 1];
    return {fap, file};
  }

  /**
   * FAP checklist rows whose own approval is done while the Document Comparison approval still decides, keyed by checklist id: what the lists show
   * instead of APPROVED (the same rule as the application detail).
   */
  async comparisonHolds(): Promise<Map<string, 'WAITING_COMPARISON' | 'REJECTED'>> {
    const [rows] = await this.db.pool.query<any[]>(
      `SELECT c.id,s.round_no,s.status,s.decision,s.started_at,
              (SELECT MAX(f.uploaded_at) FROM ${CRM.applicationDocumentFiles} f WHERE f.checklist_id=c.id AND f.deleted_at IS NULL AND f.is_active=1) AS uploaded_at
       FROM ${CRM.applicationDocumentChecklists} c
       LEFT JOIN ${CRM.applicationApprovalSteps} s ON s.application_id=c.application_id AND s.scope_type='SECTION' AND s.section_code='${COMPARISON_SECTION}'
       WHERE c.document_code=? AND c.approval_status='APPROVED'
         AND EXISTS(SELECT 1 FROM ${CRM.frozenWorkflowApprovalAssignments} a WHERE a.workflow_freeze_id=c.workflow_freeze_id AND a.scope_type='DOCUMENT' AND a.document_code=c.document_code)
         AND EXISTS(SELECT 1 FROM ${CRM.frozenWorkflowApprovalAssignments} a WHERE a.workflow_freeze_id=c.workflow_freeze_id AND a.scope_type='SECTION' AND a.section_code='${COMPARISON_SECTION}')`,
      [FAP_DOCUMENT_CODE],
    );
    const byRow = new Map<string, any[]>();
    for (const r of rows) byRow.set(r.id, [...(byRow.get(r.id) || []), r]);
    const holds = new Map<string, 'WAITING_COMPARISON' | 'REJECTED'>();
    for (const [id, list] of byRow) {
      const last = Math.max(...list.map(r => Number(r.round_no || 0)));
      const steps = list
        .filter(r => r.status && Number(r.round_no) === last)
        .map(r => ({status: r.status, reopened: r.status === 'REJECTED' && r.decision === 'APPROVED', startedAt: r.started_at}));
      const state = comparisonState(steps, list[0].uploaded_at ? [list[0].uploaded_at] : []);
      if (state !== 'APPROVED') holds.set(id, state === 'REJECTED' || state === 'REOPENED' ? 'REJECTED' : 'WAITING_COMPARISON');
    }
    return holds;
  }

  /**
   * Checklist rows across active applications for the Document Desk.
   * For non-admin users, scoped to documents directed to that user for approval based on their authorities
   * (or PIC Marketing assignment) and the approval rules configured on each document and its parent section/stage/group.
   */
  async desk(actor?: Actor) {
    const [rows] = await this.db.pool.query<any[]>(
      `SELECT c.id AS checklist_id,c.application_id,a.application_number,a.workflow_freeze_id,a.mkt_pic_id,a.created_by,
              COALESCE(t.code,c.document_code,CONCAT('CUSTOM_',LEFT(c.id,8))) AS document_code,
              COALESCE(t.name,o.custom_name,c.document_code) AS document_name,c.stage_code,COALESCE(s.name,c.stage_code) AS stage_name,
              s.form_code AS stage_form_code,
              c.assigned_role,${MANDATORY} AS is_mandatory,c.status,c.approval_status AS approvalStatus,
              c.decided_by,c.decided_at,c.created_at,c.updated_at,p.company_name,
              (SELECT COUNT(*) FROM ${CRM.applicationDocumentFiles} f WHERE f.checklist_id=c.id AND f.deleted_at IS NULL AND f.is_active=1) AS file_count,
              (SELECT MAX(COALESCE(f.uploaded_at,f.created_at)) FROM ${CRM.applicationDocumentFiles} f WHERE f.checklist_id=c.id AND f.deleted_at IS NULL AND f.is_active=1) AS latest_uploaded_at
       FROM ${CRM.applicationDocumentChecklists} c
       LEFT JOIN ${CRM.masterDocumentTypes} t ON t.id=c.document_type_id
       LEFT JOIN ${CRM.applicationDocumentOverrides} o ON o.id=c.override_id
       LEFT JOIN ${CRM.frozenWorkflowStageDocuments} sd ON sd.workflow_freeze_id=c.workflow_freeze_id AND sd.stage_code=c.stage_code AND sd.document_code=c.document_code
       LEFT JOIN ${CRM.frozenWorkflowStages} s ON s.workflow_freeze_id=c.workflow_freeze_id AND s.code=c.stage_code
       JOIN ${CRM.applications} a ON a.id=c.application_id AND a.deleted_at IS NULL
       LEFT JOIN ${CRM.fapApplicationProfiles} p ON p.application_id=a.id
       ORDER BY COALESCE(c.updated_at,c.created_at) ASC,COALESCE(t.sort_order,100000)`,
    );
    const [holds, docMappings, [stepRows], [frozenStages], [templateRows]] = await Promise.all([
      this.comparisonHolds(),
      this.mappings(),
      this.db.pool.query<any[]>(
        `SELECT s.application_id,s.scope_type,s.group_code,s.section_code,s.stage_code,s.document_checklist_id,
                s.subject_id,s.round_no,s.sort_order,s.authority_name,s.is_pic_marketing,s.approver_user_id,s.status,
                s.decision,s.decided_by_user_id,s.started_at,s.decided_at,s.updated_at
         FROM ${CRM.applicationApprovalSteps} s
         JOIN ${CRM.applications} a ON a.id=s.application_id AND a.deleted_at IS NULL
         WHERE s.status<>'CANCELLED'
         ORDER BY s.round_no DESC,s.sort_order ASC`,
      ),
      this.db.pool.query<any[]>(
        `SELECT workflow_freeze_id,code,form_code,group_code FROM ${CRM.frozenWorkflowStages}`,
      ),
      this.db.pool.query<any[]>(
        `SELECT a.workflow_freeze_id,a.scope_type,a.group_code,a.stage_code,a.section_code,a.document_code,
                l.authority_name,l.is_pic_marketing
         FROM ${CRM.frozenWorkflowApprovalAssignments} a
         JOIN ${CRM.frozenApprovalLevels} l ON l.approval_freeze_id=a.approval_freeze_id`,
      ),
    ]);

    const stagesByFreeze = new Map<string, {code: string; formCode: string | null; groupCode: string | null}[]>();
    for (const st of frozenStages) {
      stagesByFreeze.set(st.workflow_freeze_id, [
        ...(stagesByFreeze.get(st.workflow_freeze_id) || []),
        {code: st.code, formCode: st.form_code ?? null, groupCode: st.group_code ?? null},
      ]);
    }

    type ApprovalTarget = {authorityName: string | null; isPicMarketing: boolean; approverUserId?: number | null};
    const docTpl = new Map<string, ApprovalTarget[]>();
    const sectionTpl = new Map<string, ApprovalTarget[]>();
    const stageTpl = new Map<string, ApprovalTarget[]>();
    const groupTpl = new Map<string, ApprovalTarget[]>();
    const pushTpl = (map: Map<string, ApprovalTarget[]>, key: string, target: ApprovalTarget) => {
      map.set(key, [...(map.get(key) || []), target]);
    };

    for (const t of templateRows) {
      const target: ApprovalTarget = {authorityName: t.authority_name ?? null, isPicMarketing: !!t.is_pic_marketing};
      if (t.scope_type === 'DOCUMENT' && t.stage_code && t.document_code) {
        pushTpl(docTpl, `${t.workflow_freeze_id}:${t.stage_code}:${String(t.document_code).toUpperCase()}`, target);
      } else if (t.scope_type === 'SECTION' && t.section_code) {
        pushTpl(sectionTpl, `${t.workflow_freeze_id}:${t.section_code}`, target);
      } else if (t.scope_type === 'STAGE' && t.stage_code) {
        pushTpl(stageTpl, `${t.workflow_freeze_id}:${t.stage_code}`, target);
      } else if (t.scope_type === 'GROUP' && t.group_code) {
        pushTpl(groupTpl, `${t.workflow_freeze_id}:${t.group_code}`, target);
      }
    }

    const actorAuths = new Set(actor?.authorities || []);
    const canManageDesk = actorAuths.has('CRM_DOCUMENT-DESK_MANAGE');
    const actorUserId = actor && Number.isInteger(actor.portalUserId) ? Number(actor.portalUserId) : null;

    const matchesTarget = (t: ApprovalTarget, mktPicId: unknown) => {
      if (t.isPicMarketing) {
        const pic = t.approverUserId ?? (mktPicId !== null && mktPicId !== undefined ? Number(mktPicId) : null);
        return actorUserId !== null && pic === actorUserId;
      }
      return !!t.authorityName && actorAuths.has(t.authorityName);
    };

    const groupLatest = (steps: any[], keyFn: (s: any) => string | null) => {
      const best = new Map<string, number>();
      for (const s of steps) {
        const k = keyFn(s);
        if (!k) continue;
        best.set(k, Math.max(best.get(k) || 0, Number(s.round_no || 1)));
      }
      const out = new Map<string, any[]>();
      for (const s of steps) {
        const k = keyFn(s);
        if (!k || Number(s.round_no || 1) !== best.get(k)) continue;
        out.set(k, [...(out.get(k) || []), s]);
      }
      return out;
    };

    const docStepsByChecklist = groupLatest(
      stepRows.filter(s => s.scope_type === 'DOCUMENT' && s.document_checklist_id),
      s => s.document_checklist_id,
    );
    const sectionStepsBySubject = groupLatest(
      stepRows.filter(s => s.scope_type === 'SECTION' && s.section_code),
      s => `${s.application_id}:${s.section_code}:${s.subject_id || ''}`,
    );
    const sectionStepsByKey = new Map<string, any[]>();
    for (const [subjKey, list] of sectionStepsBySubject.entries()) {
      const lastSep = subjKey.lastIndexOf(':');
      const key = lastSep >= 0 ? subjKey.slice(0, lastSep) : subjKey;
      sectionStepsByKey.set(key, [...(sectionStepsByKey.get(key) || []), ...list]);
    }
    const stageStepsByKey = groupLatest(
      stepRows.filter(s => s.scope_type === 'STAGE' && s.stage_code),
      s => `${s.application_id}:${s.stage_code}`,
    );
    const groupStepsByKey = groupLatest(
      stepRows.filter(s => s.scope_type === 'GROUP' && s.group_code),
      s => `${s.application_id}:${s.group_code}`,
    );

    const openLowerCountByAppStage = new Map<string, number>();
    for (const list of [...docStepsByChecklist.values(), ...sectionStepsBySubject.values()]) {
      const head = list[0];
      if (!head?.application_id || !head?.stage_code) continue;
      if (list.some(s => s.status !== 'APPROVED')) {
        const k = `${head.application_id}:${head.stage_code}`;
        openLowerCountByAppStage.set(k, (openLowerCountByAppStage.get(k) || 0) + 1);
      }
    }

    const resolveApprovalContext = (r: any) => {
      const wfId = r.workflow_freeze_id;
      const docCode = String(r.document_code || '').toUpperCase();
      const mapping = docCode ? docMappings.get(docCode) : undefined;
      const wfStages = stagesByFreeze.get(wfId) || [];
      const rowStage = wfStages.find(s => s.code === r.stage_code);

      const ownTpls = docCode ? docTpl.get(`${wfId}:${r.stage_code}:${docCode}`) || [] : [];
      const ownSteps = docStepsByChecklist.get(r.checklist_id) || [];
      const hasSectionMapping = !!mapping && mapping.inheritApproval && mapping.targetType === 'SECTION';
      const secTpls = hasSectionMapping ? sectionTpl.get(`${wfId}:${mapping.targetCode}`) || [] : [];
      const secSteps = hasSectionMapping ? sectionStepsByKey.get(`${r.application_id}:${mapping.targetCode}`) || [] : [];

      const targets: ApprovalTarget[] = [];
      let inheritedStageCode = r.stage_code;
      let useGroupSteps = false;

      if (ownTpls.length || ownSteps.length) {
        targets.push(...ownTpls, ...ownSteps.map(s => ({authorityName: s.authority_name, isPicMarketing: !!s.is_pic_marketing, approverUserId: s.approver_user_id})));
        if (hasSectionMapping) {
          targets.push(...secTpls, ...secSteps.map(s => ({authorityName: s.authority_name, isPicMarketing: !!s.is_pic_marketing, approverUserId: s.approver_user_id})));
        }
      } else if (hasSectionMapping) {
        targets.push(...secTpls, ...secSteps.map(s => ({authorityName: s.authority_name, isPicMarketing: !!s.is_pic_marketing, approverUserId: s.approver_user_id})));
      } else {
        if (mapping && mapping.inheritApproval && mapping.targetType === 'FORM') {
          inheritedStageCode = wfStages.find(s => s.formCode === mapping.targetCode)?.code || r.stage_code;
        }
        const stTpls = stageTpl.get(`${wfId}:${inheritedStageCode}`) || [];
        const stSteps = stageStepsByKey.get(`${r.application_id}:${inheritedStageCode}`) || [];
        if (stTpls.length || stSteps.length) {
          targets.push(...stTpls, ...stSteps.map(s => ({authorityName: s.authority_name, isPicMarketing: !!s.is_pic_marketing, approverUserId: s.approver_user_id})));
        } else {
          const grpCode = (wfStages.find(s => s.code === inheritedStageCode) || rowStage)?.groupCode || null;
          if (grpCode) {
            useGroupSteps = true;
            const grpTpls = groupTpl.get(`${wfId}:${grpCode}`) || [];
            const grpSteps = groupStepsByKey.get(`${r.application_id}:${grpCode}`) || [];
            targets.push(...grpTpls, ...grpSteps.map(s => ({authorityName: s.authority_name, isPicMarketing: !!s.is_pic_marketing, approverUserId: s.approver_user_id})));
          }
        }
      }

      const grpCode = (wfStages.find(s => s.code === inheritedStageCode) || rowStage)?.groupCode || null;
      const isStageInherited =
        !docStepsByChecklist.get(r.checklist_id) &&
        !(hasSectionMapping && sectionStepsByKey.get(`${r.application_id}:${mapping.targetCode}`));
      const stepsForStatus =
        docStepsByChecklist.get(r.checklist_id) ||
        (hasSectionMapping ? sectionStepsByKey.get(`${r.application_id}:${mapping.targetCode}`) : undefined) ||
        stageStepsByKey.get(`${r.application_id}:${inheritedStageCode}`) ||
        (useGroupSteps && grpCode ? groupStepsByKey.get(`${r.application_id}:${grpCode}`) : undefined) ||
        [];

      return {targets, stepsForStatus, isStageInherited, inheritedStageCode};
    };

    const uniqueApps = Array.from(
      new Map(
        rows.map(r => [
          r.application_id,
          {
            id: r.application_id,
            workflow_freeze_id: r.workflow_freeze_id,
            created_by: r.created_by,
            mkt_pic_id: r.mkt_pic_id,
          },
        ]),
      ).values(),
    );
    const visibleAppIds = actor
      ? await visibleApplicationIdsForActor(this.db.pool, actor, uniqueApps)
      : new Set(uniqueApps.map(a => a.id));

    const visibleRows = rows.filter(r => visibleAppIds.has(r.application_id));
    const scopedRows =
      !actor || canManageDesk
        ? visibleRows
        : visibleRows.filter(r => {
            const {targets} = resolveApprovalContext(r);
            return targets.some(t => matchesTarget(t, r.mkt_pic_id));
          });

    const roleDisplay = (authorityName?: string | null, isPicMarketing?: boolean) => {
      if (isPicMarketing) return 'PIC Marketing';
      const raw = String(authorityName || '').trim();
      if (!raw) return 'Approver';
      if (/pic\s*marketing/i.test(raw)) return 'PIC Marketing';
      const match = raw.match(/_([A-Za-z0-9]+)_(?:APPROVE|APPROVAL|REVIEW|VERIFY)$/i) || raw.match(/_([A-Za-z0-9]+)$/i);
      const token = (match?.[1] || '').toUpperCase();
      const ROLE_NAMES: Record<string, string> = {
        CA: 'Credit Analyst',
        BP: 'Business Partner',
        BS: 'Business Support',
        MGMT: 'Management',
        MANAGEMENT: 'Management',
        LEGAL: 'Legal',
        MKT: 'Marketing',
        PIC: 'PIC Marketing',
        QA: 'Quality Assurance',
        FIN: 'Finance',
        FINANCE: 'Finance',
        BM: 'Branch Manager',
        BOD: 'Board of Directors',
        RISK: 'Risk',
      };
      if (token && ROLE_NAMES[token]) return ROLE_NAMES[token];
      return approverLabel(raw, isPicMarketing);
    };

    const summarizeRound = (steps: any[], desired: 'REJECTED' | 'WAITING' | 'APPROVED') => {
      if (!steps?.length) return null;
      if (desired === 'REJECTED') {
        const rej = steps.find(s => s.status === 'REJECTED') || steps[0];
        return {
          actor: roleDisplay(rej.authority_name, !!rej.is_pic_marketing),
          at: rej.decided_at || rej.updated_at || rej.started_at || null,
        };
      }
      if (desired === 'WAITING') {
        const pending = steps.filter(s => s.status === 'PENDING');
        const active = pending.length ? pending : steps.filter(s => s.status === 'WAITING');
        if (!active.length) return null;
        return {
          actor: [...new Set(active.map(s => roleDisplay(s.authority_name, !!s.is_pic_marketing)))].join(', '),
          at: active[0].started_at || active[0].updated_at || null,
        };
      }
      const approved = [...steps]
        .filter(s => s.status === 'APPROVED')
        .sort((a, b) => new Date(b.decided_at || b.updated_at || 0).getTime() - new Date(a.decided_at || a.updated_at || 0).getTime());
      const last = approved[0];
      return last
        ? {actor: roleDisplay(last.authority_name, !!last.is_pic_marketing), at: last.decided_at || last.updated_at || null}
        : null;
    };

    const extractDeptFromTarget = (t: ApprovalTarget): string | null => {
      if (t.isPicMarketing) return 'MKT';
      const raw = String(t.authorityName || '').trim();
      if (!raw) return null;
      if (/pic\s*marketing/i.test(raw)) return 'MKT';
      // Authority format: CRM_<kegunaan>_<departmentName>_APPROVE
      const m =
        raw.match(/^CRM_[^_]+_([A-Za-z0-9-]+)_(?:APPROVE|APPROVAL|APPROVER)$/i) ||
        raw.match(/_([A-Za-z0-9-]+)_(?:APPROVE|APPROVAL|APPROVER)$/i);
      const token = (m?.[1] || '').toUpperCase();
      if (!token) return null;
      if (token === 'MGMT' || token === 'MGT' || token === 'MANAGEMENT') return 'MANAGEMENT';
      if (token === 'MARKETING' || token === 'MKT' || token === 'PIC') return 'MKT';
      if (token === 'LEGAL' || token === 'LEGAL_BIZ' || token === 'LEGAL_COMP') return 'LEGAL';
      return token;
    };

    const who = await userNames(scopedRows.map(r => r.decided_by));
    return scopedRows.map(r => {
      const held = holds.get(r.checklist_id);
      const approvalStatus = held ?? r.approvalStatus;
      const isVerified = approvalStatus === 'APPROVED' || (!held && r.status === 'APPROVED');
      const isRejected = approvalStatus === 'REJECTED';
      const hasFiles = Number(r.file_count || 0) > 0;
      const {targets, stepsForStatus, isStageInherited, inheritedStageCode} = resolveApprovalContext(r);
      const approvalDepartments = [...new Set(targets.map(extractDeptFromTarget).filter((x): x is string => !!x))];
      const steps = held
        ? sectionStepsByKey.get(`${r.application_id}:${COMPARISON_SECTION}`) || []
        : stepsForStatus;
      const stageLocked =
        !held &&
        isStageInherited &&
        (openLowerCountByAppStage.get(`${r.application_id}:${inheritedStageCode}`) || 0) > 0;

      const stepMatchesActor = (s: any) =>
        matchesTarget(
          {
            authorityName: s.authority_name ?? null,
            isPicMarketing: !!s.is_pic_marketing,
            approverUserId:
              s.approver_user_id === null || s.approver_user_id === undefined ? null : Number(s.approver_user_id),
          },
          r.mkt_pic_id,
        );

      const canActSteps =
        !isRejected && !isVerified && hasFiles && !stageLocked
          ? steps.filter(
              s =>
                s.status === 'PENDING' &&
                stepMatchesActor(s) &&
                !(actorUserId !== null && s.decided_by_user_id !== null && Number(s.decided_by_user_id) === actorUserId),
            )
          : [];
      const needsMyAction = canActSteps.length > 0;
      const approvedByMeWaitingOthers =
        !isRejected &&
        !isVerified &&
        hasFiles &&
        !needsMyAction &&
        steps.some(
          s =>
            s.status === 'APPROVED' &&
            ((actorUserId !== null && s.decided_by_user_id !== null && Number(s.decided_by_user_id) === actorUserId) ||
              stepMatchesActor(s)),
        );
      const waitingPendingActors = [
        ...new Set(
          steps
            .filter(s => s.status === 'PENDING')
            .map(s => roleDisplay(s.authority_name, !!s.is_pic_marketing)),
        ),
      ];

      const desired = isRejected ? 'REJECTED' : isVerified ? 'APPROVED' : 'WAITING';
      const roundInfo = summarizeRound(steps, desired);
      const fallbackDecider = !held && r.decided_by ? who(r.decided_by) : null;
      const myActionActor = needsMyAction
        ? [...new Set(canActSteps.map(s => roleDisplay(s.authority_name, !!s.is_pic_marketing)))].join(', ')
        : null;
      const myActionAt = needsMyAction
        ? canActSteps[0].started_at || canActSteps[0].updated_at || null
        : null;
      const activityAt =
        myActionAt ||
        roundInfo?.at ||
        (isVerified || isRejected ? r.decided_at : null) ||
        (hasFiles ? r.latest_uploaded_at : null) ||
        r.updated_at ||
        r.created_at;

      return {
        ...r,
        approvalStatus,
        approvalDepartments,
        needsMyAction,
        approvedByMeWaitingOthers,
        waitingOn: waitingPendingActors.length ? waitingPendingActors.join(', ') : null,
        statusActor: myActionActor || roundInfo?.actor || fallbackDecider || null,
        statusAt: activityAt,
      };
    });
  }

  /** Approved and total checklist rows per application (application list). */
  async counts(): Promise<Map<string, {approved: number; total: number}>> {
    const [rows] = await this.db.pool.query<any[]>(
      `SELECT application_id,SUM(approval_status='APPROVED') AS approved,COUNT(*) AS total
       FROM ${CRM.applicationDocumentChecklists} GROUP BY application_id`,
    );
    return new Map(rows.map(r => [r.application_id, {approved: Number(r.approved), total: Number(r.total)}]));
  }
}
