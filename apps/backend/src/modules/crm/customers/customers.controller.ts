import {Controller, Get, Post, Res} from '@nestjs/common';
import {COMPANY_EMAIL_FIELD, COMPANY_NAME_FIELD, NIB_FIELD, NPWP_FIELD, WEBSITE_FIELD, formatCompanyName, validateDateInputs} from '@liugong/shared';
import {CrmDatabase} from '../../../core/db/crm-database';
import {ensure} from '../../../core/domain';
import {newValueRuleBreak} from '../applications/workflow/business-rule-check';
import {loadAttachedRules} from '../master-data/repositories/business-rules.repository';
import {API_PREFIX, ApiReq, type ApiRequest, type ApiResponse} from '../../../core/http/api-request';
import {Problem} from '../../../core/domain';
import {requireAuthority} from '../../users/auth/session';
import {BusinessPartnersRepository} from './business-partners.repository';
import {userId} from '../../../core/db/user-id';

@Controller(API_PREFIX)
export class CustomersController {
  constructor(
    private readonly partners: BusinessPartnersRepository,
    private readonly db: CrmDatabase,
  ) {}

  @Get('customers')
  list(@ApiReq() req: ApiRequest, @Res() res: ApiResponse) {
    requireAuthority(req.actor, 'CRM_CUSTOMER_VIEW', 'CRM_CUSTOMER_VIEW_ALL', 'CRM_APPLICATION_CREATE');
    return this.partners.list(req.actor);
  }

  /** New debtor from the "new application" form; returns the existing customer when the NPWP is already known. */
  @Post('customers')
  async create(@ApiReq() req: ApiRequest, @Res() res: ApiResponse) {
    requireAuthority(req.actor, 'CRM_CUSTOMER_MANAGE');
    try {
      validateDateInputs(req.body || {});
    } catch (err: any) {
      throw new Problem(422, err?.message || 'Invalid date input.');
    }
    // the company name, NIB and NPWP pass the business rules of their fields (Master Data)
    const rules = await loadAttachedRules(this.db.pool);
    const name = req.body?.companyName;
    if (typeof name === 'string' && name.trim()) {
      const broken = newValueRuleBreak(rules, COMPANY_NAME_FIELD, formatCompanyName(name.trim()));
      ensure(!broken, broken, 422);
    }
    for (const [code, raw] of [
      [NIB_FIELD, String(req.body?.nib ?? '').trim()],
      [NPWP_FIELD, String(req.body?.npwp ?? '').replace(/\D/g, '')],
    ] as const) {
      const broken = raw ? newValueRuleBreak(rules, code, raw) : '';
      ensure(!broken, broken, 422);
    }
    // the website and the company email pass the rules of their fields (Valid website, Valid email), wherever the body holds them
    for (const part of [req.body, req.body?.profile, req.body?.customer]) {
      if (!part || typeof part !== 'object') continue;
      for (const [code, raw] of [
        [WEBSITE_FIELD, part.website],
        [COMPANY_EMAIL_FIELD, part.companyEmail ?? part.email],
      ] as const) {
        const text = typeof raw === 'string' ? raw.trim() : '';
        const broken = text ? newValueRuleBreak(rules, code, text) : '';
        ensure(!broken, broken, 422);
      }
    }
    const created = await this.partners.create(req.body || {}, userId(req.actor));
    return {...created!.customer, id: created!.id};
  }
}
