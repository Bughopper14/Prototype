import crypto from 'node:crypto';
import type {PoolConnection} from 'mysql2/promise';
import type {MasterCatalog, MasterItem} from '@liugong/shared';
import {Injectable} from '@nestjs/common';
import {Problem} from '../../../../core/domain';
import {CrmDatabase} from '../../../../core/db/crm-database';
import {uniqueCode} from '../../../../core/domain/code';
import {CRM} from '../../../../core/db/crm-tables';
import {type UserId} from '../../../../core/db/user-id';
import {placeholders} from '../../../../core/db/placeholders';

/**
 * Location masters: country → province → city → district → village → postal codes.
 * Catalog values: countries use their code; provinces, cities, districts and villages use their row id; postal codes
 * are stored per village in `crm_master_postal_codes` (`village_id`) and surfaced in catalog both on `village.zipCode`
 * and deduplicated per city (`city_id` as `parentValue`).
 */
const levels = [
  {key: 'province', table: CRM.masterProvinces, parentColumn: 'country_id'},
  {key: 'city', table: CRM.masterCities, parentColumn: 'province_id'},
  {key: 'district', table: CRM.masterDistricts, parentColumn: 'city_id'},
  {key: 'village', table: CRM.masterVillages, parentColumn: 'district_id'},
] as const;

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const fail = (message: string) => Object.assign(new Error(message), {status: 422});


const equal = (a: any, b: any) =>
  JSON.stringify([a?.value, a?.name, a?.active, a?.parentValue || '', a?.region || '', a?.zipCode || '']) ===
  JSON.stringify([b?.value, b?.name, b?.active, b?.parentValue || '', b?.region || '', b?.zipCode || '']);

async function saveCountries(c: PoolConnection, catalog: MasterCatalog, by: UserId) {
  const [stored] = await c.query<any[]>(`SELECT id,code,name,is_active FROM ${CRM.masterCountries} FOR UPDATE`);
  for (const row of catalog.country || []) {
    const old = stored.find(x => x.code === row.value);
    if (!old)
      await c.execute(
        `INSERT INTO ${CRM.masterCountries} (id,code,name,is_active,sort_order,created_by)
         SELECT ?,?,?,?,COALESCE(MAX(sort_order),0)+1,? FROM ${CRM.masterCountries}`,
        [crypto.randomUUID(), row.value, row.name, row.active ? 1 : 0, by],
      );
    else if (old.name !== row.name || !!old.is_active !== row.active)
      await c.execute(`UPDATE ${CRM.masterCountries} SET name=?,is_active=?,updated_by=? WHERE id=?`, [
        row.name,
        row.active ? 1 : 0,
        by,
        old.id,
      ]);
  }
}

async function savePostalCodes(c: PoolConnection, catalog: MasterCatalog, by: UserId) {
  const [stored] = await c.query<any[]>(
    `SELECT z.id, d.city_id, z.postal_code, z.is_active
     FROM ${CRM.masterPostalCodes} z
     JOIN ${CRM.masterVillages} v ON v.id = z.village_id
     JOIN ${CRM.masterDistricts} d ON d.id = v.district_id
     FOR UPDATE`,
  );
  const byCityZip = new Map<string, {ids: string[]; active: boolean}>();
  for (const row of stored) {
    const k = `${row.city_id}|${row.postal_code}`;
    const entry = byCityZip.get(k) || {ids: [], active: false};
    entry.ids.push(String(row.id));
    entry.active = entry.active || !!row.is_active;
    byCityZip.set(k, entry);
  }
  for (const row of catalog.postalCode || []) {
    const city = (catalog.city || []).find(x => x.value === row.parentValue);
    if (!city) throw fail('The city or regency is required for a ZIP code.');
    const old = byCityZip.get(`${city.value}|${row.value}`);
    if (!old) {
      throw fail('At least one Sub-District / Village is required for a new ZIP code.');
    }
    if (old.active !== row.active && old.ids.length) {
      const idMarks = placeholders(old.ids.length);
      await c.execute(
        `UPDATE ${CRM.masterPostalCodes} SET is_active=?,updated_by=? WHERE id IN (${idMarks})`,
        [row.active ? 1 : 0, by, ...old.ids],
      );
    }
  }
}

@Injectable()
export class LocationRepository {
  static readonly groups = ['country', 'province', 'city', 'district', 'village', 'postalCode'];
  constructor(private readonly db: CrmDatabase) {}

  async catalog(base: MasterCatalog): Promise<MasterCatalog> {
    const result = {...base};
    const [countries] = await this.db.pool.query<any[]>(
      `SELECT code,name,is_active FROM ${CRM.masterCountries} ORDER BY sort_order,created_at,id`,
    );
    result.country = countries.map(x => ({value: x.code, name: x.name, active: !!x.is_active}));

    const [provinces] = await this.db.pool.query<any[]>(
      `SELECT a.id,a.name,a.is_active,a.region,c.code AS parent FROM ${CRM.masterProvinces} a
       JOIN ${CRM.masterCountries} c ON c.id=a.country_id ORDER BY a.created_at,a.id`,
    );
    const [cities] = await this.db.pool.query<any[]>(
      `SELECT id,name,is_active,province_id AS parent FROM ${CRM.masterCities} ORDER BY created_at,id`,
    );
    const [districts] = await this.db.pool.query<any[]>(
      `SELECT id,name,is_active,city_id AS parent FROM ${CRM.masterDistricts} ORDER BY created_at,id`,
    );
    const [villages] = await this.db.pool.query<any[]>(
      `SELECT v.id,v.name,v.is_active,v.district_id AS parent,MIN(z.postal_code) AS zip
       FROM ${CRM.masterVillages} v
       LEFT JOIN ${CRM.masterPostalCodes} z ON z.village_id=v.id
       GROUP BY v.id,v.name,v.is_active,v.district_id
       ORDER BY v.created_at,v.id`,
    );
    const item = (r: any): MasterItem => ({
      value: r.id,
      name: r.name,
      active: !!r.is_active,
      parentValue: r.parent,
      ...(r.region ? {region: r.region} : {}),
      ...(r.zip ? {zipCode: r.zip} : {}),
    });
    result.province = provinces.map(item);
    result.city = cities.map(item);
    result.district = districts.map(item);
    result.village = villages.map(item);

    const [zipRows] = await this.db.pool.query<any[]>(
      `SELECT z.postal_code,d.city_id,MAX(z.is_active AND v.is_active AND d.is_active AND c.is_active AND p.is_active) AS is_active
       FROM ${CRM.masterPostalCodes} z
       JOIN ${CRM.masterVillages} v ON v.id=z.village_id
       JOIN ${CRM.masterDistricts} d ON d.id=v.district_id
       JOIN ${CRM.masterCities} c ON c.id=d.city_id
       JOIN ${CRM.masterProvinces} p ON p.id=c.province_id
       GROUP BY d.city_id,z.postal_code
       ORDER BY d.city_id,z.postal_code`,
    );
    result.postalCode = zipRows.map(r => ({
      value: String(r.postal_code),
      name: String(r.postal_code),
      active: !!r.is_active,
      parentValue: String(r.city_id),
    }));
    return result;
  }

  async savePostalCode(
    conn: PoolConnection,
    input: {
      originalPostalCode?: string;
      originalCityId?: string;
      cityId: string;
      postalCode: string;
      active: boolean;
      villageIds: string[];
    },
    by: UserId,
  ) {
    const cityId = input.cityId.trim();
    const postalCode = input.postalCode.trim();
    if (!cityId) throw new Problem(422, 'The city or regency is required for a ZIP code.');
    if (!postalCode || postalCode.length > 20) {
      throw new Problem(422, 'ZIP code is required and cannot exceed 20 characters.');
    }

    const [[cityRow]] = await conn.query<any[]>(
      `SELECT c.id, co.code AS country_code
       FROM ${CRM.masterCities} c
       JOIN ${CRM.masterProvinces} pr ON pr.id = c.province_id
       JOIN ${CRM.masterCountries} co ON co.id = pr.country_id
       WHERE c.id=? LIMIT 1`,
      [cityId],
    );
    if (!cityRow) throw new Problem(422, 'The selected city or regency was not found.');
    if (String(cityRow.country_code) === 'ID' && !/^\d{5}$/.test(postalCode)) {
      throw new Problem(422, 'Indonesian ZIP codes must be exactly 5 digits.');
    }

    const uniqueVillageIds = Array.from(new Set(input.villageIds.map(x => x.trim()).filter(Boolean)));
    if (!uniqueVillageIds.length) {
      throw new Problem(422, 'At least one Sub-District / Village is required for a ZIP code.');
    }
    const vPlaceholders = placeholders(uniqueVillageIds.length);
    const [villageRows] = await conn.query<any[]>(
      `SELECT v.id, d.city_id
       FROM ${CRM.masterVillages} v
       JOIN ${CRM.masterDistricts} d ON d.id = v.district_id
       WHERE v.id IN (${vPlaceholders})
       FOR UPDATE`,
      uniqueVillageIds,
    );
    if (villageRows.length !== uniqueVillageIds.length) {
      throw new Problem(422, 'One or more selected sub-districts were not found.');
    }
    if (villageRows.some(r => String(r.city_id) !== cityId)) {
      throw new Problem(422, 'Selected sub-districts must belong to the selected city or regency.');
    }

    const upsertVillageZip = async (vid: string, code: string) => {
      const [existingForVill] = await conn.query<any[]>(
        `SELECT id FROM ${CRM.masterPostalCodes} WHERE village_id=? ORDER BY created_at, id LIMIT 1 FOR UPDATE`,
        [vid],
      );
      if (existingForVill.length) {
        await conn.execute(
          `UPDATE ${CRM.masterPostalCodes} SET postal_code=?, is_active=?, updated_by=? WHERE id=?`,
          [code, input.active ? 1 : 0, by, existingForVill[0].id],
        );
      } else {
        await conn.execute(
          `INSERT INTO ${CRM.masterPostalCodes} (id, village_id, postal_code, is_active, created_by) VALUES (?,?,?,?,?)`,
          [crypto.randomUUID(), vid, code, input.active ? 1 : 0, by],
        );
      }
    };

    const isEdit = !!(input.originalPostalCode && input.originalCityId);
    if (isEdit) {
      const origZip = input.originalPostalCode!.trim();
      const origCity = input.originalCityId!.trim();
      const [origRows] = await conn.query<any[]>(
        `SELECT z.id, z.village_id
         FROM ${CRM.masterPostalCodes} z
         JOIN ${CRM.masterVillages} v ON v.id = z.village_id
         JOIN ${CRM.masterDistricts} d ON d.id = v.district_id
         WHERE d.city_id=? AND z.postal_code=?
         FOR UPDATE`,
        [origCity, origZip],
      );
      if (!origRows.length) {
        throw new Problem(404, `ZIP code "${origZip}" was not found.`);
      }
      if (cityId !== origCity || postalCode !== origZip) {
        const origIds = origRows.map(r => String(r.id));
        const oPlaceholders = placeholders(origIds.length);
        const [dupRows] = await conn.query<any[]>(
          `SELECT z.id
           FROM ${CRM.masterPostalCodes} z
           JOIN ${CRM.masterVillages} v ON v.id = z.village_id
           JOIN ${CRM.masterDistricts} d ON d.id = v.district_id
           WHERE d.city_id=? AND z.postal_code=? AND z.id NOT IN (${oPlaceholders})
           LIMIT 1`,
          [cityId, postalCode, ...origIds],
        );
        if (dupRows.length) {
          throw new Problem(409, `ZIP code "${postalCode}" already exists in the selected city or regency.`);
        }
      }

      const keptOrig = origRows.filter(r => uniqueVillageIds.includes(String(r.village_id)));
      const removedOrig = origRows.filter(r => !uniqueVillageIds.includes(String(r.village_id)));
      const addedVillageIds = uniqueVillageIds.filter(vid => !origRows.some(r => String(r.village_id) === vid));
      const isPartialSplit = cityId === origCity && postalCode !== origZip && removedOrig.length > 0;

      // Update kept original rows in place (preserves existing postal_code_id FKs)
      for (const row of keptOrig) {
        await conn.execute(
          `UPDATE ${CRM.masterPostalCodes} SET postal_code=?, is_active=?, updated_by=? WHERE id=?`,
          [postalCode, input.active ? 1 : 0, by, row.id],
        );
      }
      // If NOT splitting, remove detached village links from this ZIP (unless still referenced by apps/partners)
      if (!isPartialSplit && removedOrig.length) {
        const remIds = removedOrig.map(r => String(r.id));
        const rPlaceholders = placeholders(remIds.length);
        try {
          await conn.execute(`DELETE FROM ${CRM.masterPostalCodes} WHERE id IN (${rPlaceholders})`, remIds);
        } catch (e: any) {
          if (e?.errno === 1451 || e?.code === 'ER_ROW_IS_REFERENCED_2' || e?.sqlState === '23000') {
            throw new Problem(
              409,
              'One or more unlinked Sub-Districts already have applications/customers tied to this ZIP row and cannot be detached.',
            );
          }
          throw e;
        }
      }
      for (const vid of addedVillageIds) {
        await upsertVillageZip(vid, postalCode);
      }
    } else {
      const [dupRows] = await conn.query<any[]>(
        `SELECT z.id
         FROM ${CRM.masterPostalCodes} z
         JOIN ${CRM.masterVillages} v ON v.id = z.village_id
         JOIN ${CRM.masterDistricts} d ON d.id = v.district_id
         WHERE d.city_id=? AND z.postal_code=?
         LIMIT 1`,
        [cityId, postalCode],
      );
      if (dupRows.length) {
        throw new Problem(409, `ZIP code "${postalCode}" already exists in the selected city or regency.`);
      }
      for (const vid of uniqueVillageIds) {
        await upsertVillageZip(vid, postalCode);
      }
    }
  }

  async save(catalog: MasterCatalog, previous: MasterCatalog, by: UserId, conn?: PoolConnection) {
    await this.db.within(conn, async c => {
      await saveCountries(c, catalog, by);
      const [countries] = await c.query<any[]>(`SELECT id,code FROM ${CRM.masterCountries}`);

      const ensureRow = async (index: number, row: MasterItem): Promise<string> => {
        const level = levels[index];
        let parentId: string;
        if (index === 0) {
          const country = countries.find(x => x.code === row.parentValue || x.id === row.parentValue);
          if (!country) throw fail('The country is required.');
          parentId = country.id;
        } else {
          const parent = (catalog[levels[index - 1].key] || []).find(p => p.value === row.parentValue);
          if (!parent) throw fail('The parent region is required.');
          parentId = await ensureRow(index - 1, parent);
        }

        const columns: string[] = ['name', level.parentColumn, 'is_active'];
        const values: any[] = [row.name, parentId, row.active ? 1 : 0];
        if (index === 0) columns.push('region'), values.push(row.region || null);

        const [old] = await c.query<any[]>(`SELECT * FROM ${level.table} WHERE id=? FOR UPDATE`, [row.value]);
        let rowId: string;
        if (old.length) {
          rowId = old[0].id;
          if (columns.some((k, i) => String(old[0][k] ?? '') !== String(values[i] ?? '')))
            await c.execute(
              `UPDATE ${level.table} SET ${columns.map(k => `${k}=?`).join(',')},updated_by=? WHERE id=?`,
              [...values, by, rowId],
            );
        } else {
          if (!UUID.test(row.value)) throw fail('The region ID is not valid.');
          const code = await uniqueCode(
            row.name,
            async x => (await c.query<any[]>(`SELECT 1 FROM ${level.table} WHERE code=?`, [x]))[0].length > 0,
          );
          columns.push('code'), values.push(code);
          await c.execute(
            `INSERT INTO ${level.table} (id,${columns.join(',')},created_by) VALUES (?,${placeholders(columns.length)},?)`,
            [row.value, ...values, by],
          );
          rowId = row.value;
        }

        if (index === 3) {
          const zip = row.zipCode?.trim() || '';
          const [existingZips] = await c.query<any[]>(
            `SELECT id, postal_code FROM ${CRM.masterPostalCodes} WHERE village_id=? ORDER BY created_at, id FOR UPDATE`,
            [rowId],
          );
          if (!zip) {
            if (existingZips.length) {
              await c.execute(`DELETE FROM ${CRM.masterPostalCodes} WHERE village_id=?`, [rowId]);
            }
          } else if (existingZips.length) {
            if (String(existingZips[0].postal_code) !== zip) {
              await c.execute(
                `UPDATE ${CRM.masterPostalCodes} SET postal_code=?, updated_by=? WHERE id=?`,
                [zip, by, existingZips[0].id],
              );
            }
          } else {
            await c.execute(
              `INSERT INTO ${CRM.masterPostalCodes} (id, village_id, postal_code, is_active, created_by) VALUES (?,?,?,?,?)`,
              [crypto.randomUUID(), rowId, zip, row.active ? 1 : 0, by],
            );
          }
        }
        return rowId;
      };

      const saveLevel = async (index: number) => {
        const key = levels[index].key;
        const old = new Map((previous[key] || []).map(x => [x.value, x]));
        for (const row of catalog[key] || []) if (!equal(row, old.get(row.value))) await ensureRow(index, row);
      };
      // Pure top-down cascade: province -> city -> district -> village -> postal codes
      await saveLevel(0);
      await saveLevel(1);
      await saveLevel(2);
      await saveLevel(3);
      if (JSON.stringify(catalog.postalCode || []) !== JSON.stringify(previous.postalCode || [])) {
        await savePostalCodes(c, catalog, by);
      }
    });
  }
}
