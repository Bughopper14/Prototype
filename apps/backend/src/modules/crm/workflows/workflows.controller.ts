import {Controller, Delete, Get, Post, Put, Res} from '@nestjs/common';
import {z} from 'zod';
import {API_PREFIX, ApiReq, type ApiRequest, type ApiResponse} from '../../../core/http/api-request';
import {requireAuthority} from '../../users/auth/session';
import type {Actor} from '../../../core/http/session-port';
import {APPLICATION_VIEW_AUTHORITIES} from '../applications/application-visibility';
import {DocumentOverridesService} from '../documents/document-overrides.service';
import {WorkflowsService} from './workflows.service';
import {userId} from '../../../core/db/user-id';

/** Workflow setup is for administrators (Super Admin); the authorities below are checked for the rest. */
const WORKFLOW_VIEW = 'CRM_WORKFLOW_VIEW';
const WORKFLOW_EDIT = 'CRM_WORKFLOW_EDIT';
/** Reading needs the view authority (or the edit one); changing needs the edit authority. Administrators pass both. */
const requireView = (actor: Actor) => requireAuthority(actor, WORKFLOW_VIEW, WORKFLOW_EDIT);
const requireEdit = (actor: Actor) => requireAuthority(actor, WORKFLOW_EDIT);

const uuidParam = (v: string) => z.string().uuid().parse(v);

@Controller(API_PREFIX)
export class WorkflowsController {
  constructor(
    private readonly workflows: WorkflowsService,
    private readonly overrides: DocumentOverridesService,
  ) {}

  /* ---------- Workflow setup (administrators) ---------- */

  @Get('workflows')
  list(@ApiReq() req: ApiRequest, @Res() res: ApiResponse) {
    requireView(req.actor);
    return this.workflows.list();
  }

  /** The log of all workflows (also the deleted ones). */
  @Get('workflows/activity')
  activityAll(@ApiReq() req: ApiRequest, @Res() res: ApiResponse) {
    requireView(req.actor);
    return this.workflows.activity();
  }

  @Get('workflows/catalog')
  catalog(@ApiReq() req: ApiRequest, @Res() res: ApiResponse) {
    requireView(req.actor);
    return this.workflows.catalog();
  }

  @Post('workflows')
  async create(@ApiReq() req: ApiRequest, @Res() res: ApiResponse) {
    requireEdit(req.actor);
    const body = z
      .object({
        name: z.string().trim().min(1).max(150),
        description: z.string().trim().max(500).nullish(),
        definition: z.record(z.unknown()).optional(),
      })
      .parse(req.body || {});
    res.status(201);
    return this.workflows.create(body, userId(req.actor));
  }

  @Get('workflows/:id')
  get(@ApiReq() req: ApiRequest, @Res() res: ApiResponse) {
    requireView(req.actor);
    return this.workflows.get(uuidParam(req.params.id));
  }

  @Post('workflows/:id/duplicate')
  duplicate(@ApiReq() req: ApiRequest, @Res() res: ApiResponse) {
    requireEdit(req.actor);
    res.status(201);
    return this.workflows.duplicate(uuidParam(req.params.id), userId(req.actor));
  }

  @Put('workflows/:id/definition')
  saveDefinition(@ApiReq() req: ApiRequest, @Res() res: ApiResponse) {
    requireEdit(req.actor);
    return this.workflows.saveDefinition(uuidParam(req.params.id), req.body, userId(req.actor));
  }

  @Post('workflows/:id/validate')
  validate(@ApiReq() req: ApiRequest, @Res() res: ApiResponse) {
    requireView(req.actor);
    res.status(200);
    return this.workflows.validate(uuidParam(req.params.id));
  }

  @Post('workflows/:id/activate')
  activate(@ApiReq() req: ApiRequest, @Res() res: ApiResponse) {
    requireEdit(req.actor);
    res.status(200);
    return this.workflows.activate(uuidParam(req.params.id), userId(req.actor));
  }

  @Post('workflows/:id/deactivate')
  deactivate(@ApiReq() req: ApiRequest, @Res() res: ApiResponse) {
    requireEdit(req.actor);
    res.status(200);
    return this.workflows.deactivate(uuidParam(req.params.id), userId(req.actor));
  }

  /** Deletes a workflow no application ever used; its freezes stay. */
  @Delete('workflows/:id')
  remove(@ApiReq() req: ApiRequest, @Res() res: ApiResponse) {
    requireEdit(req.actor);
    return this.workflows.remove(uuidParam(req.params.id), userId(req.actor));
  }

  /** The log of one workflow. */
  @Get('workflows/:id/activity')
  activityOf(@ApiReq() req: ApiRequest, @Res() res: ApiResponse) {
    requireView(req.actor);
    return this.workflows.activity(uuidParam(req.params.id));
  }

  /** The freezes of a workflow (every create or edit). */
  @Get('workflows/:id/history')
  history(@ApiReq() req: ApiRequest, @Res() res: ApiResponse) {
    requireView(req.actor);
    return this.workflows.history(uuidParam(req.params.id));
  }

  /** The content of one freeze of a workflow (read only). */
  @Get('workflows/:id/history/:freezeId')
  version(@ApiReq() req: ApiRequest, @Res() res: ApiResponse) {
    requireView(req.actor);
    return this.workflows.version(uuidParam(req.params.id), uuidParam(req.params.freezeId));
  }

  /** The applications running on one version of a workflow (paged, searchable). */
  @Get('workflows/:id/history/:freezeId/applications')
  versionApplications(@ApiReq() req: ApiRequest, @Res() res: ApiResponse) {
    requireView(req.actor);
    return this.workflows.versionApplications(uuidParam(req.params.id), uuidParam(req.params.freezeId), String(req.query?.q ?? '').slice(0, 100), Number(req.query?.page) || 1);
  }

  /* ---------- Documents of one application: add or remove against the workflow's checklist (see DocumentOverridesService) ---------- */

  @Get('applications/:id/document-options')
  async documentOptions(@ApiReq() req: ApiRequest, @Res() res: ApiResponse) {
    requireAuthority(req.actor, ...APPLICATION_VIEW_AUTHORITIES);
    return this.overrides.options(uuidParam(req.params.id), req.actor);
  }

  @Post('applications/:id/document-overrides')
  async addOverride(@ApiReq() req: ApiRequest, @Res() res: ApiResponse) {
    // Marketing (CRM_DOCUMENT_MANAGE) or the approver a step waits for: the service checks which
    requireAuthority(req.actor, ...APPLICATION_VIEW_AUTHORITIES);
    const body = z
      .object({
        action: z.enum(['ADD', 'REMOVE']),
        stageCode: z.string().trim().min(1),
        /** The code of a document the workflow offers in this stage. */
        workflowDocumentCode: z.string().trim().max(60).nullish(),
        documentCode: z.string().trim().max(60).nullish(),
        customName: z.string().trim().max(150).nullish(),
        description: z.string().trim().max(500).nullish(),
        departmentCode: z.string().trim().max(30).nullish(),
        isMandatory: z.boolean().nullish(),
        reason: z.string().trim().max(500).nullish(),
      })
      .parse(req.body || {});
    const options = await this.overrides.add(uuidParam(req.params.id), body, req.actor);
    res.status(201);
    return options;
  }

  @Delete('applications/:id/document-overrides/:overrideId')
  async cancelOverride(@ApiReq() req: ApiRequest, @Res() res: ApiResponse) {
    requireAuthority(req.actor, ...APPLICATION_VIEW_AUTHORITIES);
    return this.overrides.cancel(uuidParam(req.params.id), uuidParam(req.params.overrideId), req.actor);
  }
}
