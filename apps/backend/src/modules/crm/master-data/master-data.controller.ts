import {Controller, Delete, Get, Post, Put, Res} from '@nestjs/common';
import {z} from 'zod';
import {API_PREFIX, ApiReq, type ApiRequest, type ApiResponse} from '../../../core/http/api-request';
import {requireAuthority} from '../../users/auth/session';
import {MasterDataService} from './master-data.service';
import {MandatoryRulesRepository} from './repositories/mandatory-rules.repository';
import {MasterUsageRepository} from './repositories/master-usage.repository';
import {userId} from '../../../core/db/user-id';

const groupKeyParam = (v: string) => z.string().trim().min(1).max(60).parse(v);
const valueParam = (v: string) => z.string().trim().min(1).max(150).parse(v);

@Controller(API_PREFIX)
export class MasterDataController {
  constructor(
    private readonly masterData: MasterDataService,
    private readonly mandatoryRules: MandatoryRulesRepository,
    private readonly usage: MasterUsageRepository,
  ) {}

  @Get('master-data')
  async catalog(@ApiReq() req: ApiRequest, @Res() res: ApiResponse) {
    requireAuthority(req.actor, 'CRM_DASHBOARD_ACCESS');
    const data = await this.masterData.load();
    const etag = `W/"master-${data.revision}-${data.allowedDocumentFileTypes.join(',')}-${this.masterData.gzip(data).length}"`;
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

  @Delete('master-data/groups/:groupKey/items/:value')
  deleteItem(@ApiReq() req: ApiRequest, @Res() res: ApiResponse) {
    requireAuthority(req.actor, 'CRM_MASTER-DATA_MANAGE');
    const parentValue = req.query?.parentValue ? String(req.query.parentValue) : undefined;
    return this.masterData.deleteItem(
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
    return this.masterData.saveCatalog(req.body.catalog, req.body.revision, by);
  }

  /** Mandatory rules of a workflow (?workflowId=), default the active one. They are edited in Workflow setup. */
  @Get('mandatory')
  mandatoryList(@ApiReq() req: ApiRequest, @Res() res: ApiResponse) {
    requireAuthority(req.actor, 'CRM_DASHBOARD_ACCESS');
    const workflowId = req.query?.workflowId ? String(req.query.workflowId) : undefined;
    return this.mandatoryRules.list(workflowId);
  }
}
