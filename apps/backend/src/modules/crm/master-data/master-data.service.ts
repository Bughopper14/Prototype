import {successBody} from '../../../core/http/problem';
import zlib from 'node:zlib';
import {Injectable} from '@nestjs/common';
import type {PoolConnection} from 'mysql2/promise';
import {
  emptyMasterCatalog,
  validateMasterCatalog,
  validateMasterGroupItems,
  type MasterCatalog,
  type MasterItem,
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
import {configuredAllowedDocumentFileTypes, configuredMaxDocumentFileSizeMb} from '../documents/document-file-validation';

type Queryable = Pick<PoolConnection, 'query'>;
type GroupSaver = {
  groups: string[];
  fill: (catalog: MasterCatalog) => Promise<MasterCatalog> | MasterCatalog;
  /** Reads one list of the repository (and what a save of it needs) instead of all its lists; without it `fill` is used. */
  fillGroup?: (catalog: MasterCatalog, group: string) => Promise<MasterCatalog> | MasterCatalog;
  /** The lists this repository derives from each other (a ZIP code is active when its province, city and village are): a save of any of them leaves the others of the client stale. */
  derived?: boolean;
  save: (catalog: MasterCatalog, previous: MasterCatalog, by: UserId, conn: PoolConnection) => Promise<unknown>;
};
type CatalogData = {catalog: MasterCatalog; revision: number; allowedDocumentFileTypes: string[]; maxDocumentFileSizeMb: number};
/**
 * The answer of a save: only the list that was saved (a save used to send back the whole catalog, 15 MB), the new revision, and `refresh` when the
 * client must read the whole catalog again because lists derived from the saved one changed (the screen does that after it showed the save).
 */
export type SavedGroup = {catalog: Partial<MasterCatalog>; revision: number; allowedDocumentFileTypes: string[]; maxDocumentFileSizeMb: number; partial: true; refresh: boolean; /** `catalog[group]` holds only the item that was added or changed: the client replaces or appends it by its value */ merge?: true};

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
    return (this.cachedGzip ??= zlib.gzipSync(Buffer.from(JSON.stringify(successBody(data)), 'utf-8')));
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
    // The revision is read before the rows: a write in between leaves an older revision on newer rows, which the next check corrects.
    const revision = await this.revision(conn);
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
      revision,
      allowedDocumentFileTypes: configuredAllowedDocumentFileTypes(),
      maxDocumentFileSizeMb: configuredMaxDocumentFileSizeMb(),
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
      ensure(revision === previous.revision, STALE, 409, undefined, 'STALE_DATA');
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
    return this.reloadAll();
  }

  /** Saves one group only (adding an option from a form, or one list in Master Data). */
  /**
   * Saves one list. `rawItems` replaces the list; `added` adds one item (quick add: never edits); `changed` adds or replaces one item by its value, so a
   * screen that edits or switches off one item of a long list does not send the list.
   */
  async saveGroup(group: string, rawItems: unknown[], revision: unknown, by: UserId, added?: unknown, changed?: unknown): Promise<SavedGroup> {
    // Only a group with a repository behind it can be saved. Others are read only here (derived from the workflow or from the FAP form) or do not exist:
    // answering 200 for them would look like a save that never happened.
    const editable = this.groupSavers().flatMap(x => x.groups);
    if (!editable.includes(group)) throw new Problem(422, `The list "${group}" cannot be edited here (it does not exist or is read only).`);
    let items: ReturnType<typeof validateMasterGroupItems> = [];
    if (added === undefined && changed === undefined) {
      try {
        items = validateMasterGroupItems(group, rawItems);
      } catch (e: any) {
        throw new Problem(422, e.message);
      }
    }
    const owner = this.groupSavers().find(x => x.groups.includes(group))!;
    const refreshed = await this.withSaveLock(async conn => {
      // Only the list's own repository is read (it is all the save needs), not the 9 modules of the catalog.
      const previous = await this.loadOwner(owner, conn, group);
      ensure(revision === previous.revision, STALE, 409, undefined, 'STALE_DATA');
      // the item added or changed: the answer holds only that item (the list as stored is read back, its code can be normalised on insert)
      let only: ((x: MasterItem) => boolean) | undefined;
      if (added !== undefined) {
        // Adding only: the stored items stay exactly as they are, the new one must not exist yet (quick add never edits a list).
        ensure(added && typeof added === 'object' && !Array.isArray(added), 'The item is required.', 422);
        const existing = (previous.catalog[group] || []) as {value: string; parentValue?: string | null}[];
        const key = (x: {value: string; parentValue?: string | null}) => `${x.parentValue ?? ''}|${x.value}`;
        ensure(!existing.some(x => key(x) === key(added as any)), 'This item already exists.', 409, undefined, 'DUPLICATE');
        try {
          items = validateMasterGroupItems(group, [...existing, added]);
        } catch (e: any) {
          throw new Problem(422, e.message);
        }
        // the row that was not in the list before (an insert stores the code normalised, "ZZ new" becomes "ZZ-NEW", so it is not found by the code sent)
        const before = new Set(existing.map(key));
        only = x => !before.has(key(x));
      }
      if (changed !== undefined) {
        ensure(changed && typeof changed === 'object' && !Array.isArray(changed), 'The item is required.', 422);
        const existing = (previous.catalog[group] || []) as {value: string; parentValue?: string | null}[];
        const same = (x: {value: string; parentValue?: string | null}) => x.value === (changed as any).value && (group !== 'postalCode' || (x.parentValue ?? '') === ((changed as any).parentValue ?? ''));
        const at = existing.findIndex(same);
        const next = at >= 0 ? existing.map((x, i) => (i === at ? changed : x)) : [...existing, changed];
        try {
          items = validateMasterGroupItems(group, next);
        } catch (e: any) {
          throw new Problem(422, e.message);
        }
        if (at >= 0) only = same;
        else {
          const before = new Set(existing.map(x => `${x.parentValue ?? ''}|${x.value}`));
          only = x => !before.has(`${x.parentValue ?? ''}|${x.value}`);
        }
      }
      this.keepOldValues(previous.catalog, {[group]: items}, [group]);
      const catalog = {...previous.catalog, [group]: items} as MasterCatalog;
      await this.db.transaction(async tx => {
        await owner.save(catalog, previous.catalog, by, tx);
      });
      return this.savedGroup(owner, group, previous.revision, conn, only);
    });
    return refreshed;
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
  ): Promise<SavedGroup> {
    const villageIds = Array.isArray(input?.villageIds)
      ? input.villageIds.filter((x): x is string => typeof x === 'string')
      : [];
    const owner = this.groupSavers().find(x => x.groups.includes('postalCode'))!;
    const refreshed = await this.withSaveLock(async conn => {
      const seen = await this.revision(conn);
      ensure(input?.revision === seen, STALE, 409, undefined, 'STALE_DATA');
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
      return this.savedGroup(owner, 'postalCode', seen, conn);
    });
    return refreshed;
  }

  /** Only the part of the catalog a list lives in, read inside the save lock. */
  private async loadOwner(owner: GroupSaver, conn: Queryable, group: string): Promise<CatalogData> {
    const revision = await this.revision(conn);
    return {
      catalog: await (owner.fillGroup ? owner.fillGroup(emptyMasterCatalog(), group) : owner.fill(emptyMasterCatalog())),
      revision,
      allowedDocumentFileTypes: configuredAllowedDocumentFileTypes(),
      maxDocumentFileSizeMb: configuredMaxDocumentFileSizeMb(),
    };
  }

  /**
   * After a save, still inside the save lock: refresh only what changed in the cached catalog (the repository of the list, plus the workflow stages,
   * which the workflow screen writes without this lock) instead of dropping the cache and rebuilding the 9 modules. `seen` is the revision read in
   * the lock before the write; when the cache is not exactly that state (empty, or older) this returns null and the caller rebuilds in full.
   * Inside the lock so two saves cannot store their refresh in the wrong order. The revision is read BEFORE the rows: a write by someone else in
   * between leaves the cache with an older revision than the tables, so the next revision check rebuilds it (never a new revision on old rows).
   */
  private async refreshCache(owner: GroupSaver, seen: number, conn: Queryable): Promise<CatalogData | null> {
    const cached = this.cached;
    if (!cached || cached.revision !== seen) return null;
    const revision = await this.revision(conn);
    let catalog = await owner.fill(cached.catalog);
    catalog = await this.workflowMasters.catalog(catalog);
    const next = {catalog, revision, allowedDocumentFileTypes: configuredAllowedDocumentFileTypes(), maxDocumentFileSizeMb: configuredMaxDocumentFileSizeMb()};
    this.cached = next;
    this.cachedGzip = null;
    this.validatedAt = Date.now();
    return next;
  }

  /**
   * The answer of a save of one list, built inside the save lock: the list as stored now, the new revision. A repository whose lists derive from
   * each other (the location lists) drops the cached catalog (its ZIP codes changed too) and tells the client to read the whole catalog again; the
   * other repositories patch the cache as before.
   */
  private async savedGroup(owner: GroupSaver, group: string, seen: number, conn: Queryable, only?: (x: MasterItem) => boolean): Promise<SavedGroup> {
    // one item added or changed: only that item goes back (a village list is 84,000 items)
    const shown = (list: MasterCatalog[string] = []) => (only === undefined ? {catalog: {[group]: list}, merge: undefined} : {catalog: {[group]: list.filter(only)}, merge: true as const});
    if (owner.derived) {
      this.invalidate();
      const revision = await this.revision(conn);
      const catalog = await (owner.fillGroup ? owner.fillGroup(emptyMasterCatalog(), group) : owner.fill(emptyMasterCatalog()));
      const {merge, ...shownGroup} = shown(catalog[group]);
      return {...shownGroup, revision, allowedDocumentFileTypes: configuredAllowedDocumentFileTypes(), maxDocumentFileSizeMb: configuredMaxDocumentFileSizeMb(), partial: true, refresh: true, ...(merge ? {merge} : {})};
    }
    const next = (await this.refreshCache(owner, seen, conn)) ?? (await this.reloadAll());
    const {merge, ...shownGroup} = shown(next.catalog[group]);
    return {...shownGroup, revision: next.revision, allowedDocumentFileTypes: next.allowedDocumentFileTypes, maxDocumentFileSizeMb: next.maxDocumentFileSizeMb, partial: true, refresh: false, ...(merge ? {merge} : {})};
  }

  /** Drops the cache and builds the whole catalog again (the fallback of every save, and the only way of "save all"). */
  private reloadAll(): Promise<CatalogData> {
    this.invalidate();
    return this.load(undefined, true);
  }

  private keepOldValues(previous: MasterCatalog, next: MasterCatalog, groups: string[]) {
    for (const group of groups) {
      const kept = new Set((next[group] || []).map(x => x.value));
      for (const row of previous[group] || []) ensure(kept.has(row.value), KEEP_OLD);
    }
  }

  /** One registry for the group routing: the master-data groups of each repository, how it saves them and how it fills its part of a catalog. */
  private groupSavers(): GroupSaver[] {
    return [
      {groups: LocationRepository.groups, derived: true, fill: c => this.location.catalog(c), fillGroup: (c, g) => this.location.catalogUpTo(c, g), save: (c, p, by, conn) => this.location.save(c, p, by, conn)},
      {groups: CustomerMastersRepository.groups, fill: c => this.customer.catalog(c), save: (c, _p, by, conn) => this.customer.save(c, by, conn)},
      {groups: BusinessMastersRepository.groups, fill: c => this.business.catalog(c), save: (c, _p, by, conn) => this.business.save(c, by, conn)},
      {groups: LegalMastersRepository.groups, fill: c => this.legal.catalog(c), save: (c, _p, by, conn) => this.legal.save(c, by, conn)},
      {groups: FinanceMastersRepository.groups, fill: c => this.finance.catalog(c), save: (c, _p, by, conn) => this.finance.save(c, by, conn)},
      {groups: EquipmentMastersRepository.groups, fill: c => this.equipment.catalog(c), save: (c, _p, by, conn) => this.equipment.save(c, by, conn)},
      {groups: DocumentMastersRepository.groups, fill: c => this.documents.catalog(c), save: (c, _p, by, conn) => this.documents.save(c, by, conn)},
      {groups: PreanalysisMastersRepository.groups, fill: c => this.preanalysis.catalog(c), save: (c, _p, by, conn) => this.preanalysis.save(c, by, conn)},
    ];
  }

  private withSaveLock<T>(fn: (conn: PoolConnection) => Promise<T>): Promise<T> {
    return this.db.withNamedLock(SAVE_LOCK, fn, 'The master data is being saved by another user. Try again.');
  }
}
