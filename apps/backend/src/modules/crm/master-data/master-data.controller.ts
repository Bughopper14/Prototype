import {Controller, Delete, Get, Patch, Post, Put, Res} from '@nestjs/common';
import {z} from 'zod';
import {API_PREFIX, ApiReq, type ApiRequest, type ApiResponse} from '../../../core/http/api-request';
import {requireAuthority, requireCrmAccess} from '../../users/auth/session';
import {MasterDataService} from './master-data.service';
import {BusinessRulesRepository} from './repositories/business-rules.repository';
import {DocumentMastersRepository} from './repositories/document-masters.repository';
import {MandatoryRulesRepository} from './repositories/mandatory-rules.repository';
import {MasterUsageRepository} from './repositories/master-usage.repository';
import {userId} from '../../../core/db/user-id';

const groupKeyParam = (v: string) => z.string().trim().min(1).max(60).parse(v);
const valueParam = (v: string) => z.string().trim().min(1).max(150).parse(v);
const idParam = (v: string) => z.string().trim().uuid().parse(v);
const fieldCodeParam = (v: string) => z.string().trim().min(1).max(100).parse(v);
const documentCodeParam = (v: string) => z.string().trim().min(1).max(60).parse(v);

@Controller(API_PREFIX)
export class MasterDataController {
  constructor(
    private readonly masterData: MasterDataService,
    private readonly mandatoryRules: MandatoryRulesRepository,
    private readonly usage: MasterUsageRepository,
    private readonly businessRules: BusinessRulesRepository,
    private readonly documentMasters: DocumentMastersRepository,
  ) {}

  @Get('master-data')
  async catalog(@ApiReq() req: ApiRequest, @Res() res: ApiResponse) {
    requireCrmAccess(req.actor);
    const data = await this.masterData.load();
    const etag = `W/"master-${data.revision}-${this.masterData.gzip(data).length}"`;
    res.setHeader('ETag', etag).setHeader('Cache-Control', 'private, no-cache');
    if (req.headers.get('if-none-match') === etag) return res.status(304).end();
    if (String(req.headers.get('accept-encoding') || '').includes('gzip')) {
      res.setHeader('Content-Type', 'application/json; charset=utf-8').setHeader('Content-Encoding', 'gzip');
      return res.send(this.masterData.gzip(data));
    }
    return data;
  }

  @Get('master-data/overview')
  overview(@ApiReq() req: ApiRequest, @Res() res: ApiResponse) {
    requireAuthority(req.actor, 'CRM_MASTER-DATA_VIEW', 'CRM_MASTER-DATA_MANAGE');
    return this.usage.overview();
  }

  @Get('master-data/groups/:groupKey/usage')
  groupUsage(@ApiReq() req: ApiRequest, @Res() res: ApiResponse) {
    requireAuthority(req.actor, 'CRM_MASTER-DATA_VIEW', 'CRM_MASTER-DATA_MANAGE');
    return this.usage.groupUsage(groupKeyParam(req.params.groupKey));
  }

  @Get('master-data/groups/:groupKey/items/:value/usage')
  itemUsage(@ApiReq() req: ApiRequest, @Res() res: ApiResponse) {
    requireAuthority(req.actor, 'CRM_MASTER-DATA_VIEW', 'CRM_MASTER-DATA_MANAGE');
    const parentValue = req.query?.parentValue ? String(req.query.parentValue) : undefined;
    return this.usage.itemDetails(
      groupKeyParam(req.params.groupKey),
      valueParam(req.params.value),
      parentValue,
    );
  }

  /** Quick add (an option added from a form): adds one item to a list and never edits or switches off an existing one. */
  @Post('master-data/groups/:groupKey/items')
  addItem(@ApiReq() req: ApiRequest, @Res() res: ApiResponse) {
    requireAuthority(req.actor, 'CRM_MASTER-DATA_MANAGE', 'CRM_MASTER-DATA_QUICK-ADD');
    res.status(201);
    return this.masterData.saveGroup(groupKeyParam(req.params.groupKey), [], req.body?.revision, userId(req.actor), req.body?.item);
  }

  /** Saves or edits a single ZIP code (including changing the ZIP code string and linking Sub-Districts / Villages). */
  @Put('master-data/postal-codes')
  savePostalCode(@ApiReq() req: ApiRequest, @Res() res: ApiResponse) {
    requireAuthority(req.actor, 'CRM_MASTER-DATA_MANAGE');
    return this.masterData.savePostalCode(req.body || {}, userId(req.actor));
  }

  /** Saves lists or the whole catalog (Master Data screen): edits existing items, so only the manager may. */
  @Put('master-data')
  saveCatalog(@ApiReq() req: ApiRequest, @Res() res: ApiResponse) {
    requireAuthority(req.actor, 'CRM_MASTER-DATA_MANAGE');
    const by = userId(req.actor);
    if (req.body.group && Array.isArray(req.body.items))
      return this.masterData.saveGroup(String(req.body.group), req.body.items, req.body.revision, by);
    // one item of a list added or replaced (edit, switch off), so the screen does not send a list of 84,000 villages for one change
    if (req.body.group && req.body.item) return this.masterData.saveGroup(String(req.body.group), [], req.body.revision, by, undefined, req.body.item);
    return this.masterData.saveCatalog(req.body.catalog, req.body.revision, by);
  }

  /** Business rules (Master Data > Business Rules): every rule with how many fields use it. */
  @Get('master-data/document-mappings')
  documentMappingList(@ApiReq() req: ApiRequest, @Res() res: ApiResponse) {
    requireAuthority(req.actor, 'CRM_MASTER-DATA_VIEW', 'CRM_MASTER-DATA_MANAGE');
    return this.documentMasters.mappingList();
  }

  @Get('master-data/business-rules')
  businessRuleList(@ApiReq() req: ApiRequest, @Res() res: ApiResponse) {
    requireAuthority(req.actor, 'CRM_MASTER-DATA_VIEW', 'CRM_MASTER-DATA_MANAGE');
    return this.businessRules.list();
  }

  @Post('master-data/business-rules')
  async addBusinessRule(@ApiReq() req: ApiRequest, @Res() res: ApiResponse) {
    requireAuthority(req.actor, 'CRM_MASTER-DATA_MANAGE');
    res.status(201);
    const rule = await this.businessRules.create(req.body || {}, userId(req.actor));
    this.masterData.invalidate();
    return rule;
  }

  /** Edits a rule (type, operator, value, name, active). Values saved before stay valid: rules check input only. */
  @Patch('master-data/business-rules/:id')
  async editBusinessRule(@ApiReq() req: ApiRequest, @Res() res: ApiResponse) {
    requireAuthority(req.actor, 'CRM_MASTER-DATA_MANAGE');
    const rule = await this.businessRules.update(idParam(req.params.id), req.body || {}, userId(req.actor));
    this.masterData.invalidate();
    return rule;
  }

  @Delete('master-data/business-rules/:id')
  async deleteBusinessRule(@ApiReq() req: ApiRequest, @Res() res: ApiResponse) {
    requireAuthority(req.actor, 'CRM_MASTER-DATA_MANAGE');
    await this.businessRules.remove(idParam(req.params.id));
    this.masterData.invalidate();
    return {ok: true};
  }

  /** Every form field with its value type and its rules (Master Data > Form Field Rules). */
  @Get('master-data/form-field-rules')
  formFieldRules(@ApiReq() req: ApiRequest, @Res() res: ApiResponse) {
    requireAuthority(req.actor, 'CRM_MASTER-DATA_VIEW', 'CRM_MASTER-DATA_MANAGE');
    return this.businessRules.fields();
  }

  /** Replaces the rules of one form field: {ruleCodes: [...]}. */
  @Put('master-data/form-field-rules/:fieldCode')
  setFormFieldRules(@ApiReq() req: ApiRequest, @Res() res: ApiResponse) {
    requireAuthority(req.actor, 'CRM_MASTER-DATA_MANAGE');
    return this.businessRules.setFieldRules(fieldCodeParam(req.params.fieldCode), req.body?.ruleCodes, userId(req.actor));
  }

  /** Every document type (including OTHER) with its attached FILE business rules (Master Data > Document Rules). */
  @Get('master-data/document-rules')
  documentRules(@ApiReq() req: ApiRequest, @Res() res: ApiResponse) {
    requireAuthority(req.actor, 'CRM_MASTER-DATA_VIEW', 'CRM_MASTER-DATA_MANAGE');
    return this.businessRules.documents();
  }

  /** Replaces the FILE business rules of one document type: {ruleCodes: [...]}. */
  @Put('master-data/document-rules/:documentCode')
  async setDocumentRules(@ApiReq() req: ApiRequest, @Res() res: ApiResponse) {
    requireAuthority(req.actor, 'CRM_MASTER-DATA_MANAGE');
    const saved = await this.businessRules.setDocumentRules(documentCodeParam(req.params.documentCode), req.body?.ruleCodes, userId(req.actor));
    this.masterData.invalidate();
    return saved;
  }

  /** The active FILE rules of every document type, for the upload hints and client-side file checks across the CRM. */
  @Get('document-rules')
  attachedDocumentRules(@ApiReq() req: ApiRequest, @Res() res: ApiResponse) {
    requireCrmAccess(req.actor);
    return this.businessRules.attachedDocuments();
  }

  /** The active rules of every form field, for the red message under a field on the application screens. */
  @Get('field-rules')
  attachedFieldRules(@ApiReq() req: ApiRequest, @Res() res: ApiResponse) {
    requireCrmAccess(req.actor);
    return this.businessRules.attached();
  }

  /** Mandatory rules of a workflow (?workflowId=), default the active one. They are edited in Workflow setup. */
  @Get('mandatory')
  mandatoryList(@ApiReq() req: ApiRequest, @Res() res: ApiResponse) {
    requireCrmAccess(req.actor);
    const workflowId = req.query?.workflowId ? String(req.query.workflowId) : undefined;
    return this.mandatoryRules.list(workflowId);
  }
}
