import type {PoolConnection} from 'mysql2/promise';
import {Injectable} from '@nestjs/common';
import type {MasterCatalog} from '@liugong/shared';
import {CRM} from '../../../../core/db/crm-tables';
import {MasterTableRepository, type MasterTable} from './master-table';
import {type UserId} from '../../../../core/db/user-id';

const tables: MasterTable[] = [
  {key: 'preanInvestmentPlanOptions', table: CRM.masterPreanalysisInvestmentOptions},
  // the screen colours a recommendation red when it is negative
  {key: 'preanRecommendations', table: CRM.masterPreanalysisRecommendations, extras: [{column: 'is_negative', field: 'negative', read: v => !!v, write: v => (v ? 1 : 0)}]},
  // a status that needs remarks (Others) makes the form ask for them
  {key: 'preanProjectStatuses', table: CRM.masterPreanalysisProjectStatuses, extras: [{column: 'requires_remarks', field: 'requiresRemarks', read: v => !!v, write: v => (v ? 1 : 0)}]},
  {key: 'preanSignatoryRoles', table: CRM.masterPreanalysisSignatoryRoles},
];

/** Pre-analysis masters: investment plan options, recommendations, project statuses and signatory roles (crm_master_preanalysis_*). */
@Injectable()
export class PreanalysisMastersRepository {
  static readonly groups = tables.map(t => t.key);
  constructor(private readonly masterTables: MasterTableRepository) {}

  catalog(catalog: MasterCatalog) {
    return this.masterTables.read(tables, catalog);
  }

  save(catalog: MasterCatalog, by: UserId, conn?: PoolConnection) {
    return this.masterTables.save(tables, catalog, by, conn);
  }
}
