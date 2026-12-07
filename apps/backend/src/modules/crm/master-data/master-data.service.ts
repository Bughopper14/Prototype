import zlib from 'node:zlib';
import {Injectable} from '@nestjs/common';
import type {PoolConnection} from 'mysql2/promise';
import {
  emptyMasterCatalog,
  validateMasterCatalog,
  validateMasterGroupItems,
  type MasterCatalog,
} from '@liugong/shared';
import {CrmDatabase} from '../../../core/db/crm-database';
import {CRM} from '../../../core/db/crm-tables';
import {Problem, ensure} from '../../../core/domain';
import {BusinessMastersRepository} from './repositories/business-masters.repository';
import {CustomerMastersRepository} from './repositories/customer-masters.repository';
import {DocumentMastersRepository} from './repositories/document-masters.repository';
import {EquipmentMastersRepository} from './repositories/equipment-masters.repository';
import {FinanceMastersRepository} from './repositories/finance-masters.repository';
import {LegalMastersRepository} from './repositories/legal-masters.repository';
import {LocationRepository} from './repositories/location.repository';
import {WorkflowMastersRepository} from './repositories/workflow-masters.repository';
import {PreanalysisMastersRepository} from './repositories/preanalysis-masters.repository';
import {MasterUsageRepository} from './repositories/master-usage.repository';
import {type UserId} from '../../../core/db/user-id';
import {configuredAllowedDocumentFileTypes} from '../documents/document-file-validation';

type Queryable = Pick<PoolConnection, 'query'>;
type CatalogData = {catalog: MasterCatalog; revision: number; allowedDocumentFileTypes: string[]};

/** Every crm_ master table the catalog is built from; a change in any of them changes the revision. */
const REVISION_TABLES = [
  CRM.masterBranches,
  CRM.masterBusinessCategories,
  CRM.masterSegmentation,
  CRM.masterMainBusiness,
  CRM.masterPicPositions,
  CRM.masterPremiseStatuses,
  CRM.masterCountries,
  CRM.masterProvinces,
  CRM.masterCities,
  CRM.masterDistricts,
  CRM.masterPostalCodes,
  CRM.masterVillages,
  CRM.masterFinancialInstitutions,
  CRM.masterProjectRoles,
  CRM.masterApplicationSources,
  CRM.masterEquipmentCategories,
  CRM.masterEquipmentBrands,
  CRM.masterEquipmentTypes,
  CRM.masterEquipmentModels,
  CRM.masterEquipmentAssets,
  CRM.masterFacilityPurposes,
  CRM.masterFinancingPurposeOptions,
  CRM.masterFinancingMethods,
  CRM.masterCurrencies,
  CRM.masterPaymentTimings,
  CRM.masterFapDocumentRequirements,
  CRM.masterLegalRemarkCategories,
  CRM.masterLegalRepresentativeTypes,
  CRM.masterLegalDesignations,
  CRM.masterStakeholderPositions,
  CRM.masterDocumentTypes,
  CRM.workflowStages,
  CRM.masterPreanalysisInvestmentOptions,
  CRM.masterPreanalysisRecommendations,
  CRM.masterPreanalysisProjectStatuses,
  CRM.masterPreanalysisSignatoryRoles,
];

/** One master-data save at a time: a MySQL named lock held by one connection while the save runs. */
const SAVE_LOCK = 'crm_master_data_save';

/** A cached read trusts the revision for this long before it asks the 36 master tables again (saves always bypass the cache). */
const REVISION_CHECK_TTL_MS = 2000;

const STALE = 'The master data changed. Reload, then save again.';
const KEEP_OLD = 'Existing data must be kept. Set an item to inactive to switch it off.';

/**
 * The master-data catalog: built from the crm_ master tables, cached in memory with its gzip form, and saved back
 * through the repository of each group.
 */
@Injectable()
export class MasterDataService {
  private cached: CatalogData | null = null;
  private cachedGzip: Buffer | null = null;
  /** When the cached revision was last compared with the tables: the 36-table revision query runs at most once per TTL on cached reads. */
  private validatedAt = 0;

  constructor(
    private readonly db: CrmDatabase,
    private readonly location: LocationRepository,
    private readonly customer: CustomerMastersRepository,
    private readonly business: BusinessMastersRepository,
    private readonly legal: LegalMastersRepository,
    private readonly finance: FinanceMastersRepository,
    private readonly equipment: EquipmentMastersRepository,
    private readonly documents: DocumentMastersRepository,
    private readonly workflowMasters: WorkflowMastersRepository,
    private readonly preanalysis: PreanalysisMastersRepository,
    private readonly usage: MasterUsageRepository,
  ) {}

  /**
   * The catalog revision, derived from the master tables themselves (row count and latest change of each table). Two
   * admins editing at the same time get "Master data telah berubah" instead of overwriting each other.
   */
  async revision(conn?: Queryable): Promise<number> {
    const sql = REVISION_TABLES.map(
      t => `SELECT COUNT(*) AS n, MAX(COALESCE(updated_at, created_at)) AS t FROM ${t}`,
    ).join(' UNION ALL ');
    const [rows] = await (conn || this.db.pool).query<any[]>(sql);
    const text = rows.map(r => `${r.n}|${r.t ? new Date(r.t).getTime() : 0}`).join(',');
    let hash = 0x811c9dc5; // FNV-1a, 32 bit
    for (let i = 0; i < text.length; i++) hash = Math.imul(hash ^ text.charCodeAt(i), 0x01000193) >>> 0;
    return hash;
  }

  invalidate() {
    this.cached = null;
    this.cachedGzip = null;
    this.validatedAt = 0;
  }

  gzip(data: unknown) {
    return (this.cachedGzip ??= zlib.gzipSync(Buffer.from(JSON.stringify(data), 'utf-8')));
  }

  /** The whole catalog. Served from memory unless `forceRefresh` or a connection (inside a save) is given. */
  async load(conn?: Queryable, forceRefresh = false): Promise<CatalogData> {
    // The revision is derived from tables that other screens write too (for example the stages of a workflow), so the cache checks it before it is
    // used: a stale cache would answer an old revision and every save would be refused with "Master data telah berubah" until a restart.
    if (this.cached && !forceRefresh && !conn) {
      if (Date.now() - this.validatedAt < REVISION_CHECK_TTL_MS) return this.cached;
      if ((await this.revision()) === this.cached.revision) {
        this.validatedAt = Date.now();
        return this.cached;
      }
      this.invalidate();
    }
    let catalog = await this.location.catalog(emptyMasterCatalog());
    catalog = await this.customer.catalog(catalog);
    catalog = await this.business.catalog(catalog);
    catalog = await this.legal.catalog(catalog);
    catalog = await this.finance.catalog(catalog);
    catalog = await this.equipment.catalog(catalog);
    catalog = await this.documents.catalog(catalog);
    catalog = await this.workflowMasters.catalog(catalog);
    catalog = await this.preanalysis.catalog(catalog);
    const result = {
      catalog,
      revision: await this.revision(conn),
      allowedDocumentFileTypes: configuredAllowedDocumentFileTypes(),
    };
    if (!conn) {
      this.cached = result;
      this.validatedAt = Date.now();
    }
    return result;
  }

  /** Saves the whole catalog (Master Data screen, "save all"). */
  async saveCatalog(input: unknown, revision: unknown, by: UserId): Promise<CatalogData> {
    let catalog: MasterCatalog;
    try {
      catalog = validateMasterCatalog(input);
    } catch (e: any) {
      throw new Problem(422, e.message);
    }
    await this.withSaveLock(async conn => {
      const previous = await this.load(conn, true);
      ensure(revision === previous.revision, STALE, 409);
      this.keepOldValues(previous.catalog, catalog, Object.keys(catalog));
      // one transaction for every list: when one of them fails nothing is saved
      await this.db.transaction(async tx => {
        await this.location.save(catalog, previous.catalog, by, tx);
        await this.customer.save(catalog, by, tx);
        await this.business.save(catalog, by, tx);
        await this.legal.save(catalog, by, tx);
        await this.finance.save(catalog, by, tx);
        await this.equipment.save(catalog, by, tx);
        await this.documents.save(catalog, by, tx);
        await this.preanalysis.save(catalog, by, tx);
      });
    });
    this.invalidate();
    return this.load(undefined, true);
  }

  /** Saves one group only (adding an option from a form, or one list in Master Data). */
  async saveGroup(group: string, rawItems: unknown[], revision: unknown, by: UserId, added?: unknown): Promise<CatalogData> {
    // Only a group with a repository behind it can be saved. Others are read only here (derived from the workflow or from the FAP form) or do not exist:
    // answering 200 for them would look like a save that never happened.
    const editable = this.groupSavers().flatMap(x => x.groups);
    if (!editable.includes(group)) throw new Problem(422, `The list "${group}" cannot be edited here (it does not exist or is read only).`);
    let items: ReturnType<typeof validateMasterGroupItems> = [];
    if (added === undefined) {
      try {
        items = validateMasterGroupItems(group, rawItems);
      } catch (e: any) {
        throw new Problem(422, e.message);
      }
    }
    await this.withSaveLock(async conn => {
      const previous = await this.load(conn, true);
      ensure(revision === previous.revision, STALE, 409);
      if (added !== undefined) {
        // Adding only: the stored items stay exactly as they are, the new one must not exist yet (quick add never edits a list).
        ensure(added && typeof added === 'object' && !Array.isArray(added), 'The item is required.', 422);
        const existing = (previous.catalog[group] || []) as {value: string; parentValue?: string | null}[];
        const key = (x: {value: string; parentValue?: string | null}) => `${x.parentValue ?? ''}|${x.value}`;
        ensure(!existing.some(x => key(x) === key(added as any)), 'This item already exists.', 409);
        try {
          items = validateMasterGroupItems(group, [...existing, added]);
        } catch (e: any) {
          throw new Problem(422, e.message);
        }
      }
      this.keepOldValues(previous.catalog, {[group]: items}, [group]);
      const catalog = {...previous.catalog, [group]: items} as MasterCatalog;
      await this.db.transaction(async tx => {
        const saver = this.groupSavers().find(x => x.groups.includes(group));
        if (saver) await saver.save(catalog, previous.catalog, by, tx);
      });
    });
    this.invalidate();
    return this.load(undefined, true);
  }

  /** Creates or updates a ZIP code (allowing code edits) and syncs its linked Sub-Districts / Villages. */
  async savePostalCode(
    input: {
      revision?: unknown;
      originalPostalCode?: string;
      originalCityId?: string;
      cityId?: string;
      postalCode?: string;
      active?: boolean;
      villageIds?: unknown;
    },
    by: UserId,
  ): Promise<CatalogData> {
    const villageIds = Array.isArray(input?.villageIds)
      ? input.villageIds.filter((x): x is string => typeof x === 'string')
      : [];
    await this.withSaveLock(async conn => {
      const previous = await this.load(conn, true);
      ensure(input?.revision === previous.revision, STALE, 409);
      await this.db.transaction(async tx => {
        await this.location.savePostalCode(
          tx,
          {
            originalPostalCode: typeof input?.originalPostalCode === 'string' ? input.originalPostalCode : undefined,
            originalCityId: typeof input?.originalCityId === 'string' ? input.originalCityId : undefined,
            cityId: String(input?.cityId || ''),
            postalCode: String(input?.postalCode || ''),
            active: input?.active !== false,
            villageIds,
          },
          by,
        );
      });
    });
    this.invalidate();
    return this.load(undefined, true);
  }

  /** Removes an unused master row after checking every reference across applications, customers, workflows, and child masters. */
  async deleteItem(group: string, value: string, parentValue?: string): Promise<CatalogData> {
    await this.withSaveLock(async conn => {
      const details = await this.usage.itemDetails(group, value, parentValue, conn);
      if (!details.canDelete) {
        const reason = details.blockReasons.length ? ` Used in ${details.blockReasons.join(', ')}.` : '';
        throw new Problem(409, `"${details.name}" can't be deleted.${reason} Deactivate it instead.`);
      }
      await this.usage.deleteItemRow(conn, group, value, parentValue);
    });
    this.invalidate();
    return this.load(undefined, true);
  }

  private keepOldValues(previous: MasterCatalog, next: MasterCatalog, groups: string[]) {
    for (const group of groups) {
      const kept = new Set((next[group] || []).map(x => x.value));
      for (const row of previous[group] || []) ensure(kept.has(row.value), KEEP_OLD);
    }
  }

  /** One registry for the group routing: the master-data groups of each repository and how it saves them. */
  private groupSavers(): {groups: string[]; save: (catalog: MasterCatalog, previous: MasterCatalog, by: UserId, conn: PoolConnection) => Promise<unknown>}[] {
    return [
      {groups: LocationRepository.groups, save: (c, p, by, conn) => this.location.save(c, p, by, conn)},
      {groups: CustomerMastersRepository.groups, save: (c, _p, by, conn) => this.customer.save(c, by, conn)},
      {groups: BusinessMastersRepository.groups, save: (c, _p, by, conn) => this.business.save(c, by, conn)},
      {groups: LegalMastersRepository.groups, save: (c, _p, by, conn) => this.legal.save(c, by, conn)},
      {groups: FinanceMastersRepository.groups, save: (c, _p, by, conn) => this.finance.save(c, by, conn)},
      {groups: EquipmentMastersRepository.groups, save: (c, _p, by, conn) => this.equipment.save(c, by, conn)},
      {groups: DocumentMastersRepository.groups, save: (c, _p, by, conn) => this.documents.save(c, by, conn)},
      {groups: PreanalysisMastersRepository.groups, save: (c, _p, by, conn) => this.preanalysis.save(c, by, conn)},
    ];
  }

  private withSaveLock<T>(fn: (conn: PoolConnection) => Promise<T>): Promise<T> {
    return this.db.withNamedLock(SAVE_LOCK, fn, 'The master data is being saved by another user. Try again.');
  }
}
