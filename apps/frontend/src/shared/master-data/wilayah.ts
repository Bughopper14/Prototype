/**
 * Indonesian region (wilayah) name matching and upward lookup (village → district → city → province). The upward lookup
 * follows the parent id of each level (crm_master_* foreign keys) and fills the levels above with master ids.
 */
import {type MasterCatalog, type MasterItem} from '@liugong/shared';

const cleanWilayahStrRaw = (s: string) =>
  String(s || '')
    .replace(/[^a-zA-Z0-9]/g, '')
    .toLowerCase();

function stripWilayahPrefixRaw(str: string): string {
  if (!str) return '';
  return String(str)
    .trim()
    .replace(
      /^(?:kabupaten\/kota|kota\/kabupaten|kabupaten|kab\b\.?|kota\s*administrasi|kota\s*adm\b\.?|kota|kot\b\.?|kodya\b\.?|kecamatan|kec\b\.?|desa\/kelurahan|kelurahan\/desa|kelurahan|kel\b\.?|desa|ds\b\.?|provinsi|propinsi|prov\b\.?|prop\b\.?)\s*/i,
      '',
    )
    .trim();
}

function normalizeWilayahInputRaw(str: string): string {
  if (!str) return '';
  const stripped = stripWilayahPrefix(str);
  return stripped.replace(/\b([a-zA-Z]+)\b/g, w => w.charAt(0).toUpperCase() + w.slice(1).toLowerCase());
}

/**
 * The region matching runs these pure string functions for every item of lists with thousands of names, on every render, and the same names come
 * back all the time: their results are kept. The memory is cleared when it grows past a limit.
 */
function memoString(fn: (s: string) => string): (s: string) => string {
  const cache = new Map<string, string>();
  return s => {
    const hit = cache.get(s);
    if (hit !== undefined) return hit;
    const out = fn(s);
    if (cache.size > 200_000) cache.clear();
    cache.set(s, out);
    return out;
  };
}
export const cleanWilayahStr = memoString(cleanWilayahStrRaw);
export const stripWilayahPrefix = memoString(stripWilayahPrefixRaw);
export const normalizeWilayahInput = memoString(normalizeWilayahInputRaw);

export function matchWilayahName(masterName: string, input: string): boolean {
  if (!masterName || !input) return false;
  const cMaster = cleanWilayahStr(masterName);
  const cInput = cleanWilayahStr(input);
  if (cMaster === cInput) return true;

  const normInput = cleanWilayahStr(normalizeWilayahInput(input));
  const normMaster = cleanWilayahStr(normalizeWilayahInput(masterName));
  // both empty after the prefix is removed ("Kel." against a place called "Kota") is not a match
  if (normMaster && normInput && normMaster === normInput) return true;

  const coreInput = cleanWilayahStr(stripWilayahPrefix(input));
  const coreMaster = cleanWilayahStr(stripWilayahPrefix(masterName));
  if (coreInput && coreMaster && coreMaster === coreInput) {
    return true;
  }

  // "DKI Jakarta" is how documents write the province "Daerah Khusus Ibukota Jakarta". Only the province gets this shortcut:
  // any name that merely contains "jakarta" (Jakarta Selatan, Jakarta Baru) is a different place.
  if (cMaster === 'daerahkhususibukotajakarta' && (cInput.includes('dkijakarta') || cInput === 'jakarta')) return true;

  return false;
}

export const matchesMasterItem = (item: MasterItem, val: string) => {
  if (!item || !val) return false;
  if (item.value === val || item.name === val) return true;
  return matchWilayahName(item.name, val);
};

export function resolveWilayahUpwards(record: any, data: MasterCatalog) {
  if (!data || !record) return record;
  const next = {...record};
  const vList = data.village || [];
  const dList = data.district || [];
  const cList = data.city || [];
  const pList = data.province || [];

  const rawVill = next.village;
  const rawDist = next.district;
  const rawCity = next.city || next.cityRegency;
  const rawProv = next.province;
  const rawZip = next.postalCode;

  const findPreferActive = (list: MasterItem[], pred: (x: MasterItem) => boolean) =>
    list.find(x => x.active && pred(x)) ?? list.find(pred);

  // 1. Try finding village
  let villageItem: MasterItem | undefined;
  if (rawVill) {
    villageItem = findPreferActive(vList, x => matchesMasterItem(x, rawVill));
  }
  if (!villageItem && rawZip) {
    villageItem = findPreferActive(vList, x => x.zipCode === String(rawZip).trim());
  }

  // 2. Try finding district
  let districtItem: MasterItem | undefined;
  if (villageItem?.parentValue) {
    districtItem = dList.find(x => x.value === villageItem!.parentValue);
  }
  if (!districtItem && rawDist) {
    districtItem = findPreferActive(dList, x => matchesMasterItem(x, rawDist));
  }

  // 3. Try finding city
  let cityItem: MasterItem | undefined;
  if (districtItem?.parentValue) {
    cityItem = cList.find(x => x.value === districtItem!.parentValue);
  }
  if (!cityItem && rawCity) {
    cityItem = findPreferActive(cList, x => matchesMasterItem(x, rawCity));
  }

  // 4. Try finding province
  let provItem: MasterItem | undefined;
  if (cityItem?.parentValue) {
    provItem = pList.find(x => x.value === cityItem!.parentValue);
  }
  if (!provItem && rawProv) {
    provItem = findPreferActive(pList, x => matchesMasterItem(x, rawProv));
  }

  // Fill the levels above from the parent ids. When the city was found through the district / village that was just
  // chosen (its parent id), that city and its province win over a different value already in the record (e.g. adjusting Kota vs Kabupaten).
  const cityFromChild = !!districtItem?.parentValue;
  const differs = (item: MasterItem, current: unknown) => {
    if (!current) return true;
    if (item.value === current || item.name === current) return false;
    return true;
  };
  if (provItem && (!next.province || (cityFromChild && differs(provItem, next.province)))) {
    next.province = provItem.value;
  }
  if (cityItem && (!(next.city || next.cityRegency) || (cityFromChild && differs(cityItem, next.city || next.cityRegency)))) {
    next.cityRegency = cityItem.value;
    next.city = cityItem.value;
  }
  if (
    districtItem &&
    (!next.district ||
      next.district === '' ||
      cleanWilayahStr(next.district) === cleanWilayahStr(districtItem.name) ||
      next.district === districtItem.value)
  ) {
    next.district = districtItem.value;
  }
  if (
    villageItem &&
    (!next.village ||
      next.village === '' ||
      cleanWilayahStr(next.village) === cleanWilayahStr(villageItem.name) ||
      next.village === villageItem.value)
  ) {
    next.village = villageItem.value;
    if (!next.postalCode && villageItem.zipCode) {
      next.postalCode = villageItem.zipCode;
    }
  }

  return next;
}
