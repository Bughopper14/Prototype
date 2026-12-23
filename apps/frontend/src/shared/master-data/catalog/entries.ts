/** Helpers for reading master-data entries, resolving display names, and resetting dependent fields. */
import {label, masterGroups, masterKey, type Field, type MasterCatalog, type MasterItem} from '@liugong/shared';
import {equipmentChildren} from './store';
import {cleanWilayahStr, matchesMasterItem} from '../wilayah';

const idCollator = new Intl.Collator('id', {numeric: true, sensitivity: 'base'});
const groupByKey = new Map(masterGroups.map(g => [g.key, g]));

interface GroupIndex {
  source: MasterItem[];
  length: number;
  byValue: Map<string, MasterItem>;
  activeByValue: Map<string, MasterItem>;
  activeValues: Set<string>;
  activeItems: MasterItem[];
  activeByParent: Map<string, MasterItem[]>;
  first50Active: MasterItem[];
  entriesCache: Map<string, MasterItem[]>;
  sortedCache: Map<string, MasterItem[]>;
  lowerLookup?: Map<string, MasterItem>;
  matchCache?: Map<string, MasterItem | null>;
}

const catalogIndexes = new WeakMap<MasterCatalog, Map<string, GroupIndex>>();

function getCatalogIndexMap(data: MasterCatalog): Map<string, GroupIndex> {
  let map = catalogIndexes.get(data);
  if (!map) {
    map = new Map();
    catalogIndexes.set(data, map);
  }
  return map;
}

function getGroupIndex(data: MasterCatalog, key: string, visiting?: Set<string>): GroupIndex {
  const canonical = masterKey(key);
  const list = Array.isArray(data?.[canonical]) ? data[canonical] : [];
  const cache = getCatalogIndexMap(data);
  const cached = cache.get(canonical);
  if (cached && cached.source === list && cached.length === list.length) {
    return cached;
  }

  const group = groupByKey.get(canonical);
  const visited = visiting ?? new Set<string>();
  let parentIdx: GroupIndex | null = null;
  if (group?.parent && !visited.has(group.parent)) {
    visited.add(canonical);
    parentIdx = getGroupIndex(data, group.parent, visited);
  }

  const byValue = new Map<string, MasterItem>();
  const activeByValue = new Map<string, MasterItem>();
  const activeValues = new Set<string>();
  const activeItems: MasterItem[] = [];
  const activeByParent = new Map<string, MasterItem[]>();
  const first50Active: MasterItem[] = [];

  for (let i = 0; i < list.length; i++) {
    const item = list[i];
    if (!item) continue;
    if (!byValue.has(item.value)) byValue.set(item.value, item);
    if (!item.active) continue;
    if (!activeByValue.has(item.value)) activeByValue.set(item.value, item);

    const pv = item.parentValue;
    if (parentIdx && pv && parentIdx.byValue.has(pv) && !parentIdx.activeValues.has(pv)) {
      continue;
    }

    activeValues.add(item.value);
    activeItems.push(item);
    if (first50Active.length < 50) first50Active.push(item);

    if (pv) {
      let bucket = activeByParent.get(pv);
      if (!bucket) {
        bucket = [];
        activeByParent.set(pv, bucket);
      }
      bucket.push(item);
    }
  }

  const idx: GroupIndex = {
    source: list,
    length: list.length,
    byValue,
    activeByValue,
    activeValues,
    activeItems,
    activeByParent,
    first50Active,
    entriesCache: new Map(),
    sortedCache: new Map(),
  };
  cache.set(canonical, idx);
  return idx;
}

function getLowerLookup(idx: GroupIndex): Map<string, MasterItem> {
  if (idx.lowerLookup) return idx.lowerLookup;
  const map = new Map<string, MasterItem>();
  for (let i = 0; i < idx.source.length; i++) {
    const item = idx.source[i];
    if (!item) continue;
    const vLow = item.value.toLowerCase();
    if (!map.has(vLow)) map.set(vLow, item);
    const nLow = item.name.toLowerCase();
    if (!map.has(nLow)) map.set(nLow, item);
  }
  idx.lowerLookup = map;
  return map;
}

/** Finds a matching item (exact code/id first, then case-insensitive / wilayah name match), memoized per catalog snapshot. */
export function resolveMasterItem(
  data: MasterCatalog,
  key: string,
  raw: unknown,
  preferActive = true,
): MasterItem | undefined {
  const val = String(raw ?? '').trim();
  if (!val || !data) return undefined;
  const idx = getGroupIndex(data, key);
  if (!idx.source.length) return undefined;

  if (preferActive) {
    const activeExact = idx.activeByValue.get(val);
    if (activeExact) return activeExact;
    // Skip regex-based wilayah fallback when an exact inactive code/ID matches on large region lists.
    const anyExact = idx.byValue.get(val);
    if (anyExact && idx.source.length > 500) return anyExact;
  } else {
    const anyExact = idx.byValue.get(val);
    if (anyExact) return anyExact;
  }

  if (!idx.matchCache) idx.matchCache = new Map();
  const cacheKey = `${preferActive ? '1' : '0'}|${val}`;
  if (idx.matchCache.has(cacheKey)) return idx.matchCache.get(cacheKey) ?? undefined;

  // the exact name before a loose match: "Kota Bandung" must not become "Kabupaten Bandung", which comes first in the list
  const cleaned = cleanWilayahStr(val);
  const exactName = (x: MasterItem) => cleanWilayahStr(x.name) === cleaned;
  const found = preferActive
    ? idx.source.find(x => x.active && exactName(x)) ??
      idx.source.find(exactName) ??
      idx.source.find(x => x.active && matchesMasterItem(x, val)) ??
      idx.source.find(x => matchesMasterItem(x, val))
    : idx.source.find(exactName) ?? idx.source.find(x => matchesMasterItem(x, val));
  idx.matchCache.set(cacheKey, found ?? null);
  return found;
}

/** Resolves a stored master ID / code (e.g. province, city, district, village UUID or code) to its display name. */
export function masterDisplayValue(data: MasterCatalog, key: string, raw: unknown): string {
  const str = String(raw ?? '').trim();
  if (!str) return '';
  if (key === 'postalCode') return str;
  const idx = getGroupIndex(data, key);
  if (!idx.source.length) return str;
  const exact = idx.byValue.get(str);
  if (exact) return exact.name || str;
  const found = getLowerLookup(idx).get(str.toLowerCase());
  return found?.name || str;
}

/** Formats a field value for read-only display, resolving optionLabels, master catalog names, select labels, and money amounts. */
export function formatFieldDisplayValue(
  f: Field,
  raw: unknown,
  master: MasterCatalog,
  moneyKeys: ReadonlySet<string> = new Set(['depositedCapital', 'primaryCapital']),
): string {
  if (raw === undefined || raw === null) return '';
  const str = String(raw).trim();
  if (!str) return '';
  if (moneyKeys.has(f.key) && !Number.isNaN(Number(raw))) {
    return Number(raw).toLocaleString('id-ID');
  }
  if (f.optionLabels?.[str]) return f.optionLabels[str];
  const mKey = masterKey(f.key);
  if (f.key !== 'postalCode' && Array.isArray(master?.[mKey]) && master[mKey].length > 0) {
    const resolved = masterDisplayValue(master, f.key, str);
    if (resolved !== str) return resolved;
  }
  return f.type === 'select' || f.options ? label(str) : str;
}

/** Alphabetical order for dropdown choices (Indonesian collation, numbers by value); "Other" style choices go last. */
const isOther = (label: string) => /\b(other|others|lainnya)\b/i.test(label);
export const compareLabels = (a: string, b: string) =>
  Number(isOther(a)) - Number(isOther(b)) || idCollator.compare(a, b);

function computeMasterEntries(
  data: MasterCatalog,
  key: string,
  value: any,
): {cacheKey: string; items: MasterItem[]} | null {
  const group = groupByKey.get(masterKey(key));
  if (!group) return null;
  const idx = getGroupIndex(data, group.key);

  if (group.key === 'postalCode') {
    const provinceValue = String(value?.province || '');
    const cityValue = String(value?.city || value?.cityRegency || '');
    const cacheKey = `postalCode|${provinceValue}|${cityValue}`;
    const cached = idx.entriesCache.get(cacheKey);
    if (cached) return {cacheKey, items: cached};

    let items: MasterItem[];
    if (cityValue) {
      const province = provinceValue ? resolveMasterItem(data, 'province', provinceValue, false) : undefined;
      const city = province
        ? (data.city || []).find(x => matchesMasterItem(x, cityValue) && x.parentValue === province.value)
        : resolveMasterItem(data, 'city', cityValue, false);
      const targetCity = city?.value || cityValue;
      items = idx.activeByParent.get(targetCity) || [];
    } else {
      items = idx.first50Active;
    }
    idx.entriesCache.set(cacheKey, items);
    return {cacheKey, items};
  }

  if (group.key === 'village') {
    const rawDistrict = group.parentField
      ? value?.[group.parentField] || value?.[masterKey(group.parentField)]
      : value?.district;
    const parentDistrict = String(rawDistrict || '');
    if (parentDistrict) {
      const cacheKey = `village|d=${parentDistrict}`;
      const cached = idx.entriesCache.get(cacheKey);
      if (cached) return {cacheKey, items: cached};
      const pDid = resolveMasterItem(data, 'district', parentDistrict, false)?.value || parentDistrict;
      const items = idx.activeByParent.get(pDid) || [];
      idx.entriesCache.set(cacheKey, items);
      return {cacheKey, items};
    }

    const cVal = String(value?.city || value?.cityRegency || '');
    if (cVal) {
      const cacheKey = `village|c=${cVal}`;
      const cached = idx.entriesCache.get(cacheKey);
      if (cached) return {cacheKey, items: cached};
      const cObj = resolveMasterItem(data, 'city', cVal, false);
      if (cObj) {
        const districtIdx = getGroupIndex(data, 'district');
        const activeDistricts = districtIdx.activeByParent.get(cObj.value) || [];
        const seenDistricts = new Set<string>();
        const items: MasterItem[] = [];
        for (const d of activeDistricts) {
          if (seenDistricts.has(d.value)) continue;
          seenDistricts.add(d.value);
          const vList = idx.activeByParent.get(d.value);
          if (vList) items.push(...vList);
        }
        idx.entriesCache.set(cacheKey, items);
        return {cacheKey, items};
      }
    }

    return {cacheKey: 'village|', items: idx.first50Active};
  }

  let rawParentValue = group.parentField
    ? value?.[group.parentField] || value?.[masterKey(group.parentField)]
    : undefined;
  if (!rawParentValue && group.key === 'district') rawParentValue = value?.city || value?.cityRegency;
  const rawParentStr = String(rawParentValue || '');

  if (group.key === 'district' && !rawParentStr && value?.province) {
    const provStr = String(value.province);
    const cacheKey = `district|p=${provStr}`;
    const cached = idx.entriesCache.get(cacheKey);
    if (cached) return {cacheKey, items: cached};
    const province = resolveMasterItem(data, 'province', provStr, false);
    if (province) {
      const cityIdx = getGroupIndex(data, 'city');
      const activeCities = cityIdx.activeByParent.get(province.value) || [];
      const seenCities = new Set<string>();
      const items: MasterItem[] = [];
      for (const c of activeCities) {
        if (seenCities.has(c.value)) continue;
        seenCities.add(c.value);
        const dList = idx.activeByParent.get(c.value);
        if (dList) items.push(...dList);
      }
      idx.entriesCache.set(cacheKey, items);
      return {cacheKey, items};
    }
  }

  const cacheKey = `${group.key}|v=${rawParentStr}`;
  const cached = idx.entriesCache.get(cacheKey);
  if (cached) return {cacheKey, items: cached};

  let parentValue = rawParentStr || undefined;
  if (parentValue && group.parent) {
    const parent = resolveMasterItem(data, group.parent, parentValue, false);
    parentValue = parent?.value || parentValue;
  }

  let items: MasterItem[];
  if (group.key === 'district' || group.key === 'city') {
    items = !parentValue ? idx.first50Active : idx.activeByParent.get(parentValue) || [];
  } else if (equipmentChildren.has(group.key)) {
    items = !parentValue ? [] : idx.activeByParent.get(parentValue) || [];
  } else if (!parentValue) {
    items = idx.activeItems;
  } else {
    items = idx.activeItems.filter(x => !x.parentValue || x.parentValue === parentValue);
  }
  idx.entriesCache.set(cacheKey, items);
  return {cacheKey, items};
}

export function masterEntries(data: MasterCatalog, key: string, value: any) {
  return computeMasterEntries(data, key, value)?.items ?? null;
}

/** Returns alphabetically sorted active master choices, cached per catalog snapshot and parent selection. */
export function sortedMasterEntries(data: MasterCatalog, key: string, value: any): MasterItem[] {
  const computed = computeMasterEntries(data, key, value);
  if (!computed) return [];
  const idx = getGroupIndex(data, key);
  let sorted = idx.sortedCache.get(computed.cacheKey);
  if (!sorted) {
    sorted = [...computed.items].sort((a, b) => compareLabels(a.name, b.name));
    idx.sortedCache.set(computed.cacheKey, sorted);
  }
  return sorted;
}

export function resetMasterChildren(key: string, next: any, fieldKeys: string[]) {
  const changed = new Set([masterKey(key)]);
  // the record may carry the same value under an alias key (city / cityRegency): keep both in step
  for (const k of Object.keys(next)) if (k !== key && masterKey(k) === masterKey(key)) next[k] = next[key];
  for (let pass = 0; pass < masterGroups.length; pass++)
    for (const group of masterGroups)
      if (group.parent && changed.has(group.parent) && !changed.has(group.key)) {
        changed.add(group.key);
        // also the alias keys the record carries (e.g. cityRegency next to city), or the old parent stays behind
        for (const child of new Set([...fieldKeys, ...Object.keys(next)])) if (masterKey(child) === group.key) next[child] = '';
      }
  return next;
}
