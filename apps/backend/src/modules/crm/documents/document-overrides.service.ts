import {Injectable} from '@nestjs/common';
import type {PoolConnection} from 'mysql2/promise';
import {CrmDatabase} from '../../../core/db/crm-database';
import {CRM} from '../../../core/db/crm-tables';
import {userId} from '../../../core/db/user-id';
import {ensure} from '../../../core/domain';
import type {Actor} from '../../../core/http/session-port';
import {ACTIVITY_ITEM, recordActivity} from '../activity/activity-log';
import {notifyUsers} from '../activity/notifications';
import {holdersOf} from '../activity/users/recipients';
import {ApplicationsRepository} from '../applications/repositories/applications.repository';
import {assertCanViewApplication} from '../applications/application-visibility';
import {ApprovalsService} from '../approvals/approvals.service';
import {ApprovalsRepository} from '../approvals/approvals.repository';
import {WorkflowConfigRepository} from '../applications/workflow/workflow-config.repository';
import {WorkflowsService} from '../workflows/workflows.service';
import {DocumentsRepository} from './documents.repository';

export type OverrideInput = {
  action: 'ADD' | 'REMOVE';
  stageCode: string;
  workflowDocumentCode?: string | null;
  documentCode?: string | null;
  customName?: string | null;
  description?: string | null;
  departmentCode?: string | null;
  isMandatory?: boolean | null;
  reason?: string | null;
};

/** Documents of one application: add or remove against the workflow's checklist (the overrides of one application). */
@Injectable()
export class DocumentOverridesService {
  constructor(
    private readonly db: CrmDatabase,
    private readonly apps: ApplicationsRepository,
    private readonly documents: DocumentsRepository,
    private readonly workflowRepo: WorkflowConfigRepository,
    private readonly workflows: WorkflowsService,
    private readonly approvals: ApprovalsService,
    private readonly approvalSteps: ApprovalsRepository,
  ) {}

  /**
   * Who may change the checklist of an application: Marketing (CRM_DOCUMENT_MANAGE), or an approver while a step of this
   * application waits for their decision (they can request a document, or take one off with a reason). Returns true for the approver.
   */
  private async assertMayChange(app: {id: string; workflow_freeze_id: string}, actor: Actor) {
    if ((actor.authorities || []).includes('CRM_DOCUMENT_MANAGE')) return false;
    const wf = await this.workflowRepo.load(app.workflow_freeze_id);
    const view = await this.approvals.view(app.id, app.workflow_freeze_id, actor, undefined, g => wf.stages.filter(x => x.groupCode === g).map(x => x.code));
    ensure(view.actionable, 'Only Marketing, or an approver while a step of this application waits for them, can change its documents.', 403);
    return true;
  }

  async options(applicationId: string, actor?: Actor) {
    const app = await this.apps.get(applicationId);
    ensure(app, 'Application not found', 404);
    await assertCanViewApplication(this.db.pool, actor, app);
    const wf = await this.workflowRepo.load(app.workflow_freeze_id);
    return {
      ...(await this.documents.overrideOptions(app.id, app.workflow_freeze_id)),
      stages: wf.stages.map(s => ({code: s.code, name: s.name, departmentCode: s.departmentCode})),
      departments: await this.workflows.departments(),
    };
  }

  async add(applicationId: string, body: OverrideInput, actor: Actor) {
    ensure(body.action !== 'REMOVE' || body.reason, 'Give the reason for removing the document', 422);
    ensure(body.action !== 'ADD' || body.departmentCode, 'Choose the department responsible for the document', 422);
    ensure(body.action !== 'ADD' || (await this.workflows.departments()).some(d => d.code === body.departmentCode), 'Department not found', 422);
    const app = await this.apps.get(applicationId);
    ensure(app, 'Application not found', 404);
    await assertCanViewApplication(this.db.pool, actor, app);
    const byApprover = await this.assertMayChange(app, actor);
    const wf = await this.workflowRepo.load(app.workflow_freeze_id);
    const stage = wf.stageByCode.get(body.stageCode);
    ensure(stage, 'Stage not found in the workflow of this application', 422);
    await this.db.transaction(async conn => {
      await this.assertStageOpen(conn, app.id, stage.code, `The checklist of stage ${stage.name} cannot be changed because it is already submitted. It opens again if the stage is rejected.`);
      await this.documents.addOverride(conn, {
        applicationId: app.id,
        workflowFreezeId: wf.id,
        stageCode: stage.code,
        action: body.action,
        workflowDocumentCode: body.workflowDocumentCode,
        documentCode: body.documentCode,
        customName: body.customName,
        description: body.description,
        departmentCode: body.departmentCode,
        isMandatory: body.isMandatory,
        reason: body.reason,
        by: userId(actor),
      });
    });
    const options = await this.documents.overrideOptions(app.id, app.workflow_freeze_id);
    // the entry names the document (its name, not its code): the override just saved is the newest of this stage and action
    const saved = [...(options.overrides as any[])].reverse().find(o => o.stageCode === stage.code && o.action === body.action);
    const name = body.customName || saved?.name || body.documentCode || body.workflowDocumentCode;
    await recordActivity(
      {
        applicationId: app.id,
        stageCode: stage.code,
        ...ACTIVITY_ITEM.checklist,
        actionType: 'UPDATE',
        title: body.action === 'ADD' ? `Document added to the checklist: ${name}` : `Document removed from the checklist: ${name}`,
        details: [`Stage ${stage.name}`, body.reason ? `Reason: ${body.reason}` : null].filter(Boolean).join('. '),
      },
      actor,
    );
    if (body.action === 'REMOVE') {
      // Marketing hears of every removal; the approvers of the stage when the document is mandatory or an approver took it off
      const actorLabel = actor.name || actor.username || 'Team member';
      const notice = {
        applicationId: app.id,
        stageCode: stage.code,
        type: 'DOCUMENT',
        action: 'INFO',
        title: `${saved?.wasMandatory ? 'Mandatory document removed' : 'Document removed from checklist'}: ${name}`,
        message: `${name} was removed from ${stage.name} by ${actorLabel}. Reason: ${body.reason}`,
      };
      const approvers =
        saved?.wasMandatory || byApprover
          ? await holdersOf([
              ...new Set((await this.approvalSteps.templatesOf(wf.id)).filter(t => t.scope === 'STAGE' && t.stageCode === stage.code && !t.isPicMarketing).map(t => t.authorityName)),
            ])
          : [];
      // one notice per person (someone holding several of the stage's authorities gets it once), never to the one who removed it
      const recipients = [...new Set([app.mkt_pic_id, app.created_by, ...approvers].map(Number).filter(n => Number.isInteger(n) && n > 0))];
      await notifyUsers(recipients, actor, notice);
    }
    if (body.action === 'ADD') {
      const actorLabel = actor.name || actor.username || 'Team member';
      const docLabel = body.customName || body.documentCode || body.workflowDocumentCode || 'Document';
      const recipients = [app.mkt_pic_id, app.created_by].map(Number).filter(n => Number.isInteger(n) && n > 0);
      await notifyUsers(recipients, actor, {
        applicationId: app.id,
        stageCode: stage.code,
        type: 'DOCUMENT',
        action: 'INFO',
        title: `Document added to checklist: ${docLabel}`,
        message: `${docLabel} was added to ${stage.name} by ${actorLabel}`,
      });
    }
    return options;
  }

  async cancel(applicationId: string, overrideId: string, actor: Actor) {
    const app = await this.apps.get(applicationId);
    ensure(app, 'Application not found', 404);
    await assertCanViewApplication(this.db.pool, actor, app);
    await this.assertMayChange(app, actor);
    const [[ov]] = await this.db.pool.query<any[]>(
      `SELECT o.stage_code,o.action,o.custom_name,o.document_code,o.added_by_user_id,COALESCE(o.custom_name,t.name,t2.name,o.document_code) AS name
       FROM ${CRM.applicationDocumentOverrides} o
       LEFT JOIN ${CRM.masterDocumentTypes} t ON t.id=o.document_type_id
       LEFT JOIN ${CRM.masterDocumentTypes} t2 ON t2.code=o.document_code
       WHERE o.id=? AND o.application_id=? AND o.is_active=1 LIMIT 1`,
      [overrideId, app.id],
    );
    await this.db.transaction(async conn => {
      if (ov?.stage_code) await this.assertStageOpen(conn, app.id, ov.stage_code, 'The checklist of a submitted stage cannot be changed. It opens again if the stage is rejected.');
      await this.documents.cancelOverride(conn, app.id, app.workflow_freeze_id, overrideId, userId(actor));
    });
    await recordActivity(
      {
        applicationId: app.id,
        stageCode: ov?.stage_code,
        ...ACTIVITY_ITEM.checklist,
        actionType: 'UPDATE',
        title: 'Checklist customization cancelled',
        details: `${ov?.action === 'ADD' ? 'Added document taken off' : 'Removed document put back'}: ${ov?.name || ''}`,
      },
      actor,
    );
    if (ov) {
      const actorLabel = actor.name || actor.username || 'Team member';
      const docLabel = ov.custom_name || ov.document_code || 'Document';
      const recipients = [ov.added_by_user_id, app.mkt_pic_id, app.created_by]
        .map(Number)
        .filter(n => Number.isInteger(n) && n > 0);
      await notifyUsers(
        recipients,
        actor,
        {
          applicationId: app.id,
          stageCode: ov.stage_code ?? null,
          type: 'DOCUMENT',
          action: 'DELETED',
          title: `${ov.action === 'ADD' ? 'Document requirement deleted' : 'Document removal deleted'}: ${docLabel}`,
          message: `${docLabel} deleted by ${actorLabel}`,
        },
        undefined,
        {includeActor: true},
      );
    }
    return this.documents.overrideOptions(app.id, app.workflow_freeze_id);
  }

  /** The checklist of a stage can change only while the stage is not submitted or approved: checked inside the transaction, with the progress row locked, so an approval cannot slip in between. */
  private async assertStageOpen(conn: PoolConnection, applicationId: string, stageCode: string, message: string) {
    const [[sp]] = await conn.query<any[]>(
      `SELECT completed_at, approval_status, is_locked FROM ${CRM.applicationStageProgress} WHERE application_id=? AND stage_code=? LIMIT 1 FOR UPDATE`,
      [applicationId, stageCode],
    );
    ensure(!sp?.completed_at && !Number(sp?.is_locked || 0) && String(sp?.approval_status || '').toUpperCase() !== 'APPROVED', message, 409);
  }
}
