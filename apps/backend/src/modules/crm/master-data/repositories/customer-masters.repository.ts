import type {PoolConnection} from 'mysql2/promise';
import {Injectable} from '@nestjs/common';
import type {MasterCatalog} from '@liugong/shared';
import {CRM} from '../../../../core/db/crm-tables';
import {MasterTableRepository, type MasterTable, type MasterTableExtra} from './master-table';
import {type UserId} from '../../../../core/db/user-id';

const sheetExtras = (prefix: 'seg' | 'role'): MasterTableExtra[] => [
  {
    column: 'param_key',
    field: 'paramKey',
    write: (v, item, existing) => {
      const explicit = typeof v === 'string' ? v.trim() : '';
      if (explicit) return explicit;
      if (existing) return existing;
      const slug = String(item.value || '').trim().toLowerCase().replace(/[^a-z0-9]+/g, '');
      return slug ? `fap-cell-${prefix}-${slug}` : null;
    },
  },
  {
    column: 'is_visible',
    field: 'visible',
    read: v => (v === undefined || v === null ? true : !!v),
    write: (v, _item, existing) => (v === undefined || v === null ? (existing ?? 1) : v ? 1 : 0),
  },
];

const tables: MasterTable[] = [
  {key: 'branchCode', table: CRM.masterBranches},
  {key: 'companyType', table: CRM.masterBusinessCategories},
  {key: 'industrySegment', table: CRM.masterSegmentation, extras: sheetExtras('seg')},
  {key: 'businessRole', table: CRM.masterMainBusiness, extras: sheetExtras('role')},
  {key: 'position', table: CRM.masterPicPositions},
  {key: 'locationStatus', table: CRM.masterPremiseStatuses},
];

/** Customer & PIC masters: branch, business category, industry, business role, PIC position, premise status. */
@Injectable()
export class CustomerMastersRepository {
  static readonly groups = tables.map(t => t.key);
  constructor(private readonly masterTables: MasterTableRepository) {}

  catalog(catalog: MasterCatalog) {
    return this.masterTables.read(tables, catalog);
  }

  save(catalog: MasterCatalog, by: UserId, conn?: PoolConnection) {
    return this.masterTables.save(tables, catalog, by, conn);
  }
}
