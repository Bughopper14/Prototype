/** Helpers for reading master-data entries, resolving display names, and resetting dependent fields. */
import {label, masterGroups, masterKey, type Field, type MasterCatalog} from '@liugong/shared';
import {equipmentChildren} from './store';
import {matchesMasterItem} from '../wilayah';

/** Resolves a stored master ID / code (e.g. province, city, district, village UUID or code) to its display name. */
export function masterDisplayValue(data: MasterCatalog, key: string, raw: unknown): string {
  const str = String(raw ?? '').trim();
  if (!str) return '';
  if (key === 'postalCode') return str;
  const list = data?.[masterKey(key)];
  if (!Array.isArray(list) || !list.length) return str;
  const low = str.toLowerCase();
  const found = list.find(x => x.value.toLowerCase() === low || x.name.toLowerCase() === low);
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
const isOther = (label: string) => /(other|others|lainnya)/i.test(label);
export const compareLabels = (a: string, b: string) =>
  Number(isOther(a)) - Number(isOther(b)) || a.localeCompare(b, 'id', {numeric: true, sensitivity: 'base'});

/**
 * The items of a master list by value (first one wins), built once per catalog object: a catalog is replaced as a whole when master data changes, so the
 * index is never stale. Finding a parent in a list of 7,000 districts for each of 83,000 villages took seconds per render.
 */
const indexCache = new WeakMap<MasterCatalog, Map<string, Map<string, {active?: boolean; parentValue?: string}>>>();
function indexOf(data: MasterCatalog, key: string) {
  let perCatalog = indexCache.get(data);
  if (!perCatalog) indexCache.set(data, (perCatalog = new Map()));
  let index = perCatalog.get(key);
  if (!index) {
    index = new Map();
    for (const x of (data[key] || []) as {value: string; active?: boolean; parentValue?: string}[]) if (!index.has(x.value)) index.set(x.value, x);
    perCatalog.set(key, index);
  }
  return index;
}

/** The first `max` items of a list that pass `keep` (the lists can have tens of thousands of items; only a few are shown). */
function firstMatching<T>(list: readonly T[], keep: (x: T) => boolean, max: number): T[] {
  const out: T[] = [];
  for (const x of list) {
    if (!keep(x)) continue;
    out.push(x);
    if (out.length >= max) break;
  }
  return out;
}

/** Returns true only when the item and every ancestor present in its master hierarchy are active. */
function isHierarchyActive(
  data: MasterCatalog,
  key: string,
  item: {active?: boolean; parentValue?: string} | undefined,
): boolean {
  if (!item?.active) return false;
  const visited = new Set<string>();
  let curKey = masterKey(key);
  let curParentVal = item.parentValue;
  while (curParentVal) {
    const group = masterGroups.find(g => g.key === curKey);
    if (!group?.parent) break;
    const visitKey = `${group.parent}|${curParentVal}`;
    if (visited.has(visitKey)) break;
    visited.add(visitKey);
    const parent = indexOf(data, group.parent).get(curParentVal);
    if (!parent) break;
    if (!parent.active) return false;
    curKey = group.parent;
    curParentVal = parent.parentValue;
  }
  return true;
}

export function masterEntries(data: MasterCatalog, key: string, value: any) {
  const group = masterGroups.find(g => g.key === masterKey(key));
  if (!group) return null;
  if (group.key === 'postalCode') {
    const provinceValue = value?.province,
      cityValue = value?.city || value?.cityRegency;
    if (cityValue) {
      const province = provinceValue
        ? data.province?.find(x => matchesMasterItem(x, provinceValue))
        : undefined;
      const city = data.city?.find(
        x => matchesMasterItem(x, cityValue) && (!province || x.parentValue === province.value),
      );
      const targetCity = city?.value || cityValue;
      return (data.postalCode || []).filter(
        x => x.parentValue === targetCity && isHierarchyActive(data, 'postalCode', x),
      );
    }
    return firstMatching(data.postalCode || [], x => isHierarchyActive(data, 'postalCode', x), 50);
  }
  if (group.key === 'village') {
    let parentDistrict = group.parentField
      ? value?.[group.parentField] || value?.[masterKey(group.parentField)]
      : value?.district;
    if (parentDistrict) {
      const pDid =
        (data.district || []).find(x => matchesMasterItem(x, parentDistrict))?.value || parentDistrict;
      return (data.village || []).filter(
        x => x.parentValue === pDid && isHierarchyActive(data, 'village', x),
      );
    }
    const cVal = value?.city || value?.cityRegency;
    if (cVal) {
      const cObj = (data.city || []).find(x => matchesMasterItem(x, cVal));
      if (cObj) {
        const dSet = new Set(
          (data.district || [])
            .filter(x => x.parentValue === cObj.value && isHierarchyActive(data, 'district', x))
            .map(x => x.value),
        );
        return (data.village || []).filter(
          x => !!x.parentValue && dSet.has(x.parentValue) && isHierarchyActive(data, 'village', x),
        );
      }
    }
    return firstMatching(data.village || [], x => isHierarchyActive(data, 'village', x), 50);
  }
  let parentValue = group.parentField
    ? value?.[group.parentField] || value?.[masterKey(group.parentField)]
    : undefined;
  if (!parentValue && group.key === 'district') parentValue = value?.city || value?.cityRegency;
  if (parentValue && group.parent) {
    const parent = data[group.parent]?.find(x => matchesMasterItem(x, parentValue));
    parentValue = parent?.value || parentValue;
  }
  if (group.key === 'district' || group.key === 'city') {
    if (!parentValue && group.key === 'district' && value?.province) {
      // no city yet: the districts of the active cities of the chosen province (parent ids of each level)
      const province = data.province?.find(x => matchesMasterItem(x, value.province));
      const cities = new Set(
        (data.city || [])
          .filter(x => x.parentValue === province?.value && isHierarchyActive(data, 'city', x))
          .map(x => x.value),
      );
      if (province)
        return (data.district || []).filter(
          x => !!x.parentValue && cities.has(x.parentValue) && isHierarchyActive(data, 'district', x),
        );
    }
    if (!parentValue)
      return firstMatching(data[group.key] || [], x => isHierarchyActive(data, group.key, x), 50);
    return (data[group.key] || []).filter(
      x => x.parentValue === parentValue && isHierarchyActive(data, group.key, x),
    );
  }
  if (equipmentChildren.has(group.key))
    return (data[group.key] || []).filter(
      x => !!parentValue && x.parentValue === parentValue && isHierarchyActive(data, group.key, x),
    );
  return (data[group.key] || []).filter(
    x => (!parentValue || !x.parentValue || x.parentValue === parentValue) && isHierarchyActive(data, group.key, x),
  );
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
