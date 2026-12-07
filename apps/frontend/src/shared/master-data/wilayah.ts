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

/** Letters only, no vowels: OCR drops and swaps vowels far more than consonants ("DK JKRTA" for "DKI JAKARTA"). */
const consonants = (s: string) => cleanWilayahStr(s).replace(/[aeiou0-9]/g, '');

/** 1 - edit distance / longest length, on the cleaned names. */
function nameSimilarity(a: string, b: string): number {
  if (!a || !b) return 0;
  if (a === b) return 1;
  const prev = Array.from({length: b.length + 1}, (_, i) => i);
  for (let i = 1; i <= a.length; i++) {
    let diag = prev[0];
    prev[0] = i;
    for (let j = 1; j <= b.length; j++) {
      const up = prev[j];
      prev[j] = Math.min(prev[j] + 1, prev[j - 1] + 1, diag + (a[i - 1] === b[j - 1] ? 0 : 1));
      diag = up;
    }
  }
  return 1 - prev[b.length] / Math.max(a.length, b.length);
}

/** Names a master item is also written as on documents. */
const aliasesOf = (item: MasterItem) =>
  cleanWilayahStr(item.name) === 'daerahkhususibukotajakarta' ? ['DKI Jakarta'] : [];

/**
 * The master item a (possibly misread) printed name stands for, among `candidates` (the children of the level above): an exact or
 * prefix-stripped match first, then a close spelling (edit distance) or the same consonants. A name that two items fit equally well is
 * not guessed.
 */
export function fuzzyWilayahItem(candidates: MasterItem[], input: string): MasterItem | undefined {
  const raw = String(input || '').trim();
  if (!raw) return undefined;
  const exact = candidates.find(x => x.active && matchesMasterItem(x, raw)) ?? candidates.find(x => matchesMasterItem(x, raw));
  if (exact) return exact;
  const core = cleanWilayahStr(stripWilayahPrefix(raw));
  if (core.length < 4) return undefined;
  const skeleton = consonants(core);
  const scored = candidates
    .filter(x => x.active)
    .map(x => {
      let best = 0;
      for (const name of [x.name, ...aliasesOf(x)]) {
        const c = cleanWilayahStr(stripWilayahPrefix(name));
        let s = nameSimilarity(core, c);
        if (skeleton.length >= 4 && consonants(c) === skeleton) s = Math.max(s, 0.9);
        best = Math.max(best, s);
      }
      return {item: x, score: best};
    })
    .filter(x => x.score >= 0.8)
    .sort((a, b) => b.score - a.score);
  if (!scored.length) return undefined;
  if (scored.length > 1 && scored[0].score - scored[1].score < 0.05) return undefined;
  return scored[0].item;
}

/**
 * Makes the region values of a record (province, city / cityRegency, district, village) ones the dropdowns can show: each value is
 * matched against the master list of its level (children of the level above), a misread name is snapped to the closest item, and a
 * value that matches nothing is cleared (and so is everything below it) instead of staying as free text with no option. Run
 * resolveWilayahUpwards afterwards to fill what was cleared from the levels that did match.
 */
export function snapWilayahToMaster(record: any, data: MasterCatalog) {
  if (!data || !record) return record;
  const next = {...record};
  const children = (list: MasterItem[], parent?: MasterItem) => (parent ? list.filter(x => x.parentValue === parent.value) : list);
  let parent: MasterItem | undefined;
  // a level that was filled in but matched nothing: everything below it is cleared, never searched without a parent
  let broken = false;
  const levels: Array<{keys: string[]; list: MasterItem[]; scoped: boolean}> = [
    {keys: ['province'], list: data.province || [], scoped: false},
    {keys: ['cityRegency', 'city'], list: data.city || [], scoped: true},
    {keys: ['district'], list: data.district || [], scoped: true},
    {keys: ['village'], list: data.village || [], scoped: true},
  ];
  for (const level of levels) {
    const raw = level.keys.map(k => next[k]).find(Boolean);
    if (!raw) {
      parent = undefined;
      continue;
    }
    let found: MasterItem | undefined;
    if (!broken) {
      if (!level.scoped || parent) {
        found = fuzzyWilayahItem(level.scoped ? children(level.list, parent) : level.list, String(raw));
      } else {
        // the level above was empty on the document: an exact name is accepted only when it is unique in the whole list
        const hits = level.list.filter(x => x.active && matchesMasterItem(x, String(raw)));
        found = hits.length === 1 ? hits[0] : undefined;
      }
    }
    if (found) {
      for (const k of level.keys) if (k in next || k === level.keys[0]) next[k] = found.value;
      parent = found;
    } else {
      for (const k of level.keys) if (k in next) next[k] = '';
      parent = undefined;
      broken = true;
    }
  }
  return next;
}

/** The region keys of a person / form record whose printed (scanned) name is kept as a hint. */
export const WILAYAH_HINT_KEYS = ['province', 'cityRegency', 'district', 'village'] as const;

/**
 * The hint line under a region dropdown after a scan: what the document printed, when it differs from the option now selected
 * (`selectedName` empty = nothing selected, which also says no match). Empty text = no hint.
 */
export function detectedRegionHint(printed: string | undefined, selectedName: string | undefined): string {
  const raw = String(printed || '').trim();
  if (!raw) return '';
  if (!selectedName) return `Detected as: ${raw} (no match, choose from the list)`;
  return cleanWilayahStr(raw) === cleanWilayahStr(selectedName) ? '' : `Detected as: ${raw}`;
}
