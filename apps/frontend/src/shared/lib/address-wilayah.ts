/**
 * Everything about an address text, in one place: parsing it into street, RT/RW, regions and postal code, guessing those parts from an
 * address read by OCR (the NIB scan), and the street part of a full address.
 */
import {cleanWilayahStr, matchWilayahName, normalizeWilayahInput, resolveWilayahUpwards, stripWilayahPrefix} from '@/shared/master-data';
import {emptyMasterCatalog, extractStreetAddress, type MasterCatalog} from '@liugong/shared';

const WILAYAH_ABBR: Record<string, string> = {
  kby: 'Kebayoran',
  tg: 'Tanjung',
  kp: 'Kampung',
  gn: 'Gunung',
  pd: 'Pondok',
  ps: 'Pasar',
  kb: 'Kebon',
  prpt: 'Prapatan',
  cemp: 'Cempaka',
};

function expandWilayahAbbr(raw: string): string {
  return raw
    .replace(/\./g, ' ')
    .trim()
    .split(/\s+/)
    .map(tok => WILAYAH_ABBR[tok.toLowerCase()] ?? tok)
    .join(' ');
}

export function extractWilayahFromAddressAndText(rawText: string, alamat: string, catalog?: MasterCatalog) {
  const master = catalog || emptyMasterCatalog();
  const vList = master.village || [];
  const dList = master.district || [];
  const cList = master.city || [];
  const pList = master.province || [];
  const postList = master.postalCode || [];

  const result: {
    province?: string;
    city?: string;
    district?: string;
    village?: string;
    postalCode?: string;
    rt?: string;
    rw?: string;
    rawDetected?: {
      province?: string;
      city?: string;
      district?: string;
      village?: string;
      postalCode?: string;
    };
  } = {};
  const rawDetected: NonNullable<typeof result.rawDetected> = {};

  const fullText = `${alamat || ''}\n${rawText || ''}`;

  // 1. Extract RT / RW if explicitly present
  const rtRwMatch = fullText.match(
    /(?:RT|R\.T)\.?\s*[:.]?\s*(\d{1,3})\s*(?:[\/-]|\s*dan\s*|\s*,?\s*)\s*(?:RW|R\.W)\.?\s*[:.]?\s*(\d{1,3})/i,
  );
  if (rtRwMatch) {
    result.rt = rtRwMatch[1].padStart(3, '0').slice(-3);
    result.rw = rtRwMatch[2].padStart(3, '0').slice(-3);
  } else {
    const rtOnly = fullText.match(/\bRT\s*[:.]?\s*(\d{1,3})\b/i);
    if (rtOnly) result.rt = rtOnly[1].padStart(3, '0').slice(-3);
    const rwOnly = fullText.match(/\bRW\s*[:.]?\s*(\d{1,3})\b/i);
    if (rwOnly) result.rw = rwOnly[1].padStart(3, '0').slice(-3);
  }

  // 2. Extract Postal Code
  const postalMatch =
    fullText.match(/(?:kode\s*pos|pos|zip(?:\s*code)?)\s*[:.]?\s*(\d{5})\b/i) ||
    (alamat && alamat.match(/\b(\d{5})\b/)) ||
    fullText.match(/\b(\d{5})\b/);
  const postalFromText = !!postalMatch;
  if (postalMatch) {
    result.postalCode = postalMatch[1];
    rawDetected.postalCode = postalMatch[1];
  }

  // 3. Extract Explicit Labeled Administrative Fields from fullText (evaluates alamat & rawText)
  // Province (e.g. "Provinsi Jawa Barat, Kode Pos: 45155" or "Prov. DKI Jakarta")
  const provExplicit = fullText.match(
    /(?:provinsi|propinsi|prov\.|prov\b|prop\.|prop\b)\s*[:.]?\s*([a-zA-Z\s]{3,35}?)(?:,\s*kode\s*pos|,\s*\d{5}|[\n\r,;]|$)/i,
  );
  if (provExplicit && provExplicit[1].trim()) {
    rawDetected.province = provExplicit[1].trim();
    result.province = normalizeWilayahInput(provExplicit[1].trim());
  }

  // City / Regency (e.g. "Kab. Cirebon", "Kota Cirebon", "Kot. Cirebon", "Kabupaten Bandung", "Kota Administrasi Jakarta Selatan")
  const cityExplicit = fullText.match(
    /(?:kabupaten\/kota|kota\/kabupaten|kabupaten|kota\s*adm(?:inistrasi)?\.?|kota|kot\.|kot\b|kodya\b\.?|kab\.|kab\b)\s*[:.]?\s*([a-zA-Z\s]{3,35}?)(?:,\s*prov|\bprovinsi|\bpropinsi|\bprov\.|,\s*kode\s*pos|[\n\r,;]|$)/i,
  );
  if (cityExplicit && cityExplicit[1].trim()) {
    rawDetected.city = cityExplicit[1].trim();
    result.city = normalizeWilayahInput(cityExplicit[1].trim());
  }

  // District (e.g. "Kec. Depok", "Kecamatan Setiabudi", "Kec. Kby. Baru")
  const distExplicit = fullText.match(
    /(?:kecamatan|kec\.|kec\b)\s*[:.]?\s*([a-zA-Z.\s]{3,40}?)(?:,\s*kab|,\s*kota|,\s*kot|\bkab\.|\bkabupaten|\bkota|\bkot|\bprov|[\n\r,;]|$)/i,
  );
  if (distExplicit && distExplicit[1].trim()) {
    rawDetected.district = distExplicit[1].trim();
    result.district = normalizeWilayahInput(expandWilayahAbbr(distExplicit[1]));
  }

  // Village (e.g. "Desa/Kelurahan Kasugengan Kidul", "Kel. Karet Semanggi", "Desa Sukamaju")
  const villExplicit = fullText.match(
    /(?:desa\/kelurahan|kelurahan\/desa|kelurahan|desa|kel\.|kel\b|ds\.|ds\b)\s*[:.]?\s*([a-zA-Z.\s]{3,40}?)(?:,\s*kec|\bkec\.|\bkecamatan|\bkab|[\n\r,;]|$)/i,
  );
  if (villExplicit && villExplicit[1].trim()) {
    rawDetected.village = villExplicit[1].trim();
    result.village = normalizeWilayahInput(expandWilayahAbbr(villExplicit[1]));
  }

  // 4. Tokenize alamat by delimiter for fallback searches
  const parts = String(alamat || '')
    .split(/[,;\n\r]+/)
    .map(p => p.trim())
    .filter(Boolean);

  // 5. Match or Standardize Province
  if (result.province) {
    const pFound = pList.find(p => matchWilayahName(p.name, result.province!));
    if (pFound) result.province = normalizeWilayahInput(pFound.name);
  } else {
    for (const part of [...parts].reverse()) {
      const match = pList.find(p => matchWilayahName(p.name, part));
      if (match) {
        rawDetected.province = part;
        result.province = normalizeWilayahInput(match.name);
        break;
      }
    }
  }

  // 6. Match or Standardize City
  if (result.city) {
    const cFound = cList.find(c => matchWilayahName(c.name, result.city!));
    if (cFound) {
      result.city = cFound.name;
    }
  } else {
    for (const part of [...parts].reverse()) {
      const match = cList.find(c => matchWilayahName(c.name, part));
      if (match) {
        rawDetected.city = part;
        result.city = match.name;
        break;
      }
    }
  }

  // 7. Match or Standardize District
  if (result.district) {
    const dFound = dList.find(d => matchWilayahName(d.name, result.district!));
    if (dFound) result.district = normalizeWilayahInput(dFound.name);
  } else {
    for (const part of [...parts].reverse()) {
      const match = dList.find(d => matchWilayahName(d.name, part));
      if (match) {
        rawDetected.district = part;
        result.district = normalizeWilayahInput(match.name);
        break;
      }
    }
  }

  // 8. Match or Standardize Village
  if (result.village) {
    const vFound = vList.find(v => matchWilayahName(v.name, result.village!));
    if (vFound) {
      result.village = normalizeWilayahInput(vFound.name);
      if (!result.postalCode && vFound.zipCode) result.postalCode = vFound.zipCode;
    }
  } else {
    for (const part of [...parts].reverse()) {
      const match = vList.find(v => matchWilayahName(v.name, part));
      if (match) {
        rawDetected.village = part;
        result.village = normalizeWilayahInput(match.name);
        if (!result.postalCode && match.zipCode) result.postalCode = match.zipCode;
        break;
      }
    }
  }

  // 9. If postal code matches a village in catalog and village/district/city are not set, backfill only unset fields
  if (result.postalCode) {
    const vByZip = vList.find(v => v.zipCode === result.postalCode);
    if (vByZip) {
      if (!result.village) result.village = normalizeWilayahInput(vByZip.name);
      if (!result.district && vByZip.parentValue) {
        const dByZip = dList.find(
          d =>
            cleanWilayahStr(d.value) === cleanWilayahStr(vByZip.parentValue!) ||
            matchWilayahName(d.name, vByZip.parentValue!),
        );
        if (dByZip) {
          result.district = normalizeWilayahInput(dByZip.name);
          if (!result.city && dByZip.parentValue) {
            const cByZip = cList.find(
              c =>
                cleanWilayahStr(c.value) === cleanWilayahStr(dByZip.parentValue!) ||
                matchWilayahName(c.name, dByZip.parentValue!),
            );
            if (cByZip) {
              result.city = cByZip.name;
              if (!result.province && cByZip.parentValue) {
                const pByZip = pList.find(
                  p =>
                    cleanWilayahStr(p.value) === cleanWilayahStr(cByZip.parentValue!) ||
                    matchWilayahName(p.name, cByZip.parentValue!),
                );
                if (pByZip) result.province = normalizeWilayahInput(pByZip.name);
              }
            }
          }
        }
      }
    }
  }

  // 10. If postalCode still not set, look up by village or district
  if (!result.postalCode && (result.village || result.district)) {
    const candidate = postList.find(po => {
      const cName = cleanWilayahStr(po.name);
      if (result.village && cName.includes(cleanWilayahStr(result.village))) return true;
      if (result.district && cName.includes(cleanWilayahStr(result.district))) return true;
      return false;
    });
    if (candidate) {
      result.postalCode = candidate.value;
    }
  }

  // 11. Smart Disambiguation & Adjustment between Kabupaten and Kota:
  // OCR, system documents, and user input often write "Kabupaten/Kota" or mistakenly write "Kabupaten" instead of "Kota" (or vice versa).
  // Disambiguate by checking which entity actually owns the detected district or village.
  const pItem = result.province ? pList.find(p => matchWilayahName(p.name, result.province!)) : undefined;

  let candidateCities: typeof cList = [];
  if (result.city) {
    const coreTargetCity = cleanWilayahStr(stripWilayahPrefix(result.city));
    candidateCities = cList.filter(c => {
      if (pItem && c.parentValue !== pItem.value) return false;
      return matchWilayahName(c.name, result.city!) || cleanWilayahStr(stripWilayahPrefix(c.name)) === coreTargetCity;
    });
  }

  if (result.district) {
    const distMatches = dList.filter(d => matchWilayahName(d.name, result.district!));
    let matchedDist = candidateCities.length > 0
      ? distMatches.find(d => candidateCities.some(c => c.value === d.parentValue))
      : undefined;

    if (!matchedDist && pItem) {
      matchedDist = distMatches.find(d => {
        const c = cList.find(city => city.value === d.parentValue);
        return c && c.parentValue === pItem.value;
      });
    }
    if (!matchedDist) matchedDist = distMatches[0];

    if (matchedDist) {
      const owningCity = cList.find(c => c.value === matchedDist.parentValue);
      if (owningCity) {
        result.city = owningCity.name;
        result.district = normalizeWilayahInput(matchedDist.name);
        if (!result.province && owningCity.parentValue) {
          const owningProv = pList.find(p => p.value === owningCity.parentValue);
          if (owningProv) result.province = normalizeWilayahInput(owningProv.name);
        }
      }
    }
  } else if (result.village) {
    const villMatches = vList.filter(v => matchWilayahName(v.name, result.village!));
    let matchedVill = candidateCities.length > 0
      ? villMatches.find(v => {
          const d = dList.find(dist => dist.value === v.parentValue);
          return d && candidateCities.some(c => c.value === d.parentValue);
        })
      : undefined;

    if (!matchedVill) matchedVill = villMatches[0];

    if (matchedVill) {
      const owningDist = dList.find(d => d.value === matchedVill.parentValue);
      if (owningDist) {
        result.district = normalizeWilayahInput(owningDist.name);
        const owningCity = cList.find(c => c.value === owningDist.parentValue);
        if (owningCity) {
          result.city = owningCity.name;
          if (!result.province && owningCity.parentValue) {
            const owningProv = pList.find(p => p.value === owningCity.parentValue);
            if (owningProv) result.province = normalizeWilayahInput(owningProv.name);
          }
        }
      }
    }
  } else if (candidateCities.length > 1) {
    if (/\bkota\s+[a-zA-Z]+/i.test(fullText) && !/kabupaten\/kota|kota\/kabupaten/i.test(fullText)) {
      const kotaObj = candidateCities.find(c => /kota/i.test(c.name));
      if (kotaObj) result.city = kotaObj.name;
    } else if (/\bkabupaten\b|\bkab\.\s+[a-zA-Z]+/i.test(fullText)) {
      const kabObj = candidateCities.find(c => /kabupaten/i.test(c.name));
      if (kabObj) result.city = kabObj.name;
    } else {
      result.city = candidateCities[0].name;
    }
  }

  // 12. Strict ownership verification: ensure each place belongs to its parent
  const ownedBy = (child: {parentValue?: string | null}, parent?: {value?: string | null}) =>
    !parent || !child.parentValue || !parent.value || cleanWilayahStr(child.parentValue) === cleanWilayahStr(parent.value);

  let cItem: (typeof cList)[number] | undefined;
  if (result.city) {
    const found = cList.filter(c => matchWilayahName(c.name, result.city!));
    cItem = found.find(c => ownedBy(c, pItem));
    if (found.length && !cItem) result.city = undefined;
  }
  let dItem: (typeof dList)[number] | undefined;
  if (result.district) {
    const found = dList.filter(d => matchWilayahName(d.name, result.district!));
    dItem = found.find(d => ownedBy(d, cItem));
    if (found.length && !dItem) result.district = undefined;
  }
  let villageDropped = false;
  if (result.village) {
    const found = vList.filter(v => matchWilayahName(v.name, result.village!));
    const vItem = found.find(v => ownedBy(v, dItem));
    if (found.length && !vItem) {
      result.village = undefined;
      villageDropped = true;
    }
  }
  // a postal code that came from a place that was dropped is dropped too; one written in the document stays
  if (!postalFromText && (villageDropped || (!result.village && !result.district))) result.postalCode = undefined;

  if (result.province) result.province = normalizeWilayahInput(result.province);
  if (result.city) result.city = result.city.trim();
  if (result.district) result.district = normalizeWilayahInput(result.district);
  if (result.village) result.village = normalizeWilayahInput(result.village);
  result.rawDetected = rawDetected;

  return result;
}

/** Parses street address, RT/RW, postal code, and all administrative wilayah directly from a complete address string. */
function parseAllAddressFields(
  fullAddress: string,
  catalog?: MasterCatalog,
): {
  fullAddress: string;
  alamat: string;
  province?: string;
  city?: string;
  district?: string;
  village?: string;
  postalCode?: string;
  rt?: string;
  rw?: string;
} {
  if (!fullAddress || typeof fullAddress !== 'string') {
    return {
      fullAddress: '',
      alamat: '',
      province: '',
      city: '',
      district: '',
      village: '',
      postalCode: '',
      rt: '',
      rw: '',
    };
  }

  const cleanAddr = fullAddress.trim();
  const w = extractWilayahFromAddressAndText(cleanAddr, cleanAddr, catalog);
  const street = extractStreetAddress(cleanAddr, w);

  return {
    fullAddress: cleanAddr,
    alamat: street,
    province: w.province || '',
    city: w.city || '',
    district: w.district || '',
    village: w.village || '',
    postalCode: w.postalCode || '',
    rt: w.rt || '',
    rw: w.rw || '',
  };
}

/** The address parts of the NIB record an OCR guess fills, by the name parseAllAddressFields gives them. */
const ADDRESS_KEYS = ['alamat', 'rt', 'rw', 'province', 'city', 'district', 'village', 'postalCode'] as const;
const REGION_KEYS = ['province', 'city', 'district', 'village'] as const;

/** The record with its province, city, district and village as master names: the NIB dialog keeps names, a master pick gives ids. */
export function regionNames<T extends Record<string, any>>(record: T, master: MasterCatalog): T {
  const next: Record<string, any> = {...record};
  for (const k of REGION_KEYS) if (next[k]) next[k] = master[k]?.find(x => x.value === next[k])?.name ?? next[k];
  return next as T;
}

/**
 * The NIB record read by OCR (street in `alamat`, regions as master names) with the address parts found in `full`, the parents of a part
 * found filled too (district -> city -> province). A part not found keeps what `value` holds. An empty `full` changes nothing.
 */
export function guessAddressParts({full, value, master}: {full: string; value: any; master?: MasterCatalog}): any {
  if (!String(full || '').trim()) return value;
  const found: Record<string, string | undefined> = parseAllAddressFields(full, master);
  const filled = {...value};
  for (const key of ADDRESS_KEYS) if (found[key]) filled[key] = found[key];
  const next = {...filled};
  if (master) {
    const resolved = regionNames(resolveWilayahUpwards(filled, master), master);
    for (const k of [...REGION_KEYS, 'postalCode'] as const) if (resolved[k]) next[k] = resolved[k];
  }
  return next;
}

/** The street part of a full address (what is not a region, RT/RW or postal code); the address itself when it has no street part, an empty one as it is. */
export function streetPartOf<T>(text: T, hints: any): T | string {
  return text ? extractStreetAddress(String(text), hints) || String(text) : text;
}
