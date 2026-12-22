import {calculateAgeYearsMonths} from '@/shared/lib/format';
import {currentMasterData} from '@/shared/master-data';
import {FOREIGN_REGION_KEYS, FOREIGN_REGION_VALUE} from '@liugong/shared';
import {streetPartOf} from '@/shared/lib/address-wilayah';

export function normalizeStakeholderIdType(
  rawType: string | undefined,
  s?: any,
): '' | 'KTP_NPWP' | 'PASSPORT_KITAS' {
  const t = String(rawType || '')
    .toUpperCase()
    .trim();
  if (t === 'KTP_NPWP' || t === 'PASSPORT_KITAS') return t;
  if (['KTP', 'NPWP'].includes(t)) return 'KTP_NPWP';
  if (['PASSPORT', 'KITAS'].includes(t)) return 'PASSPORT_KITAS';
  if (s) {
    if (s.passportUrl || s.passportOcrText || s.kitasUrl || s.kitasOcrText) return 'PASSPORT_KITAS';
    if (s.ktpUrl || s.ktpOcrText || s.npwpUrl || s.npwpOcrText) return 'KTP_NPWP';
    if (s.nationalityType === 'WNA' || s.citizenship === 'FOREIGN') return 'PASSPORT_KITAS';
  }
  return '';
}

export {FOREIGN_REGION_VALUE, FOREIGN_REGION_KEYS};

/** Foreign citizen identified by PASSPORT - KITAS: the address is "Others" from Country onward. */
export function isForeignAddress(s: any) {
  return s?.citizenship === 'FOREIGN' && normalizeStakeholderIdType(s.idType, s) === 'PASSPORT_KITAS';
}

const indonesiaCountryValue = () =>
  currentMasterData().country?.find((x: any) => x.value === 'ID' || /^indonesia$/i.test(String(x.name || '').trim()))
    ?.value || 'ID';

/**
 * A foreign stakeholder (PASSPORT - KITAS) always has "Others" from Country to ZIP, and the
 * fields are locked: this runs on every change, so OCR, old records and typing cannot leave
 * another value there. When the stakeholder stops being foreign the "Others" values are cleared
 * and Indonesian citizens default to Indonesia.
 */
export function applyForeignAddress(s: any, prev?: any) {
  if (!s) return s;
  if (isForeignAddress(s)) {
    if (FOREIGN_REGION_KEYS.every(k => s[k] === FOREIGN_REGION_VALUE)) return s;
    const next = {...s};
    for (const k of FOREIGN_REGION_KEYS) next[k] = FOREIGN_REGION_VALUE;
    return next;
  }
  const wasForeign = prev ? isForeignAddress(prev) : false;
  const isIndonesian = s.citizenship === 'INDONESIAN';
  const needsIndoCountry = isIndonesian && (!s.country || s.country === FOREIGN_REGION_VALUE);
  if (!wasForeign && !needsIndoCountry && !FOREIGN_REGION_KEYS.some(k => s[k] === FOREIGN_REGION_VALUE)) return s;
  const next = {...s};
  for (const k of FOREIGN_REGION_KEYS) if (next[k] === FOREIGN_REGION_VALUE) next[k] = '';
  if (isIndonesian && !next.country) next.country = indonesiaCountryValue();
  return next;
}

export function stakeholderEditorValues(s: any) {
  const parts = String(s.name || '')
    .trim()
    .split(/\s+/);
  const resolvedIdType = normalizeStakeholderIdType(s.idType, s);
  const idNumberSecondary = s.idNumberSecondary || s.taxId || s.npwp || s.permitNumber || s.niora || '';
  const citizenship = s.citizenship || (s.nationalityType === 'WNA' ? 'FOREIGN' : 'INDONESIAN');
  return {
    ...s,
    positions: s.positions || '',
    representativeType: s.representativeType || '',
    signatory: s.signatory || '',
    idType: resolvedIdType,
    idNumberSecondary,
    title: s.title || '',
    firstName: s.firstName || parts[0] || '',
    middleName: s.middleName || parts.slice(1, -1).join(' '),
    lastName: s.lastName || (parts.length > 1 ? parts.at(-1) : ''),
    placeOfBirth: s.placeOfBirth || s.birthPlace || '',
    maritalStatus: s.maritalStatus || '',
    designation: s.designation || s.position || '',
    email: s.email || '',
    mobilePhone: s.mobilePhone || '',
    gender: s.gender || '',
    sharePercentage: s.sharePercentage ?? 0,
    depositedCapital: s.depositedCapital ?? s.shareAmount ?? '',
    primaryCapital: s.primaryCapital ?? '',
    citizenship,
    country: s.country || (citizenship === 'INDONESIAN' ? indonesiaCountryValue() : ''),
    // the database keeps the full address; the form shows its street part (it is composed again when saved)
    address: isForeignAddress(s) ? s.address : streetPartOf(s.address, s),
  };
}

export function prepareStakeholderRecord(
  s: any,
  options?: {defaultId?: string; fallbackName?: string},
) {
  const prepared = {...s};
  if (!prepared.id && options?.defaultId) {
    prepared.id = options.defaultId;
  }
  if (prepared.dateOfBirth) {
    const {years, months} = calculateAgeYearsMonths(prepared.dateOfBirth);
    prepared.ageYears = years;
    prepared.ageMonths = months;
  }
  const fullName = [prepared.firstName, prepared.middleName, prepared.lastName]
    .map((x: any) => String(x || '').trim())
    .filter(Boolean)
    .join(' ');
  prepared.name = fullName || prepared.name || options?.fallbackName || '';
  return prepared;
}

export function stakeholderForSave(s: any) {
  const first = s.firstName || '',
    last = s.lastName || '',
    name =
      [first, s.middleName, last]
        .map((x: string) => String(x || '').trim())
        .filter(Boolean)
        .join(' ') ||
      s.name ||
      '';
  const rawIdType = String(s.idType || '')
    .toUpperCase()
    .trim();
  const idType =
    rawIdType === 'PASSPORT_KITAS' || ['PASSPORT', 'KITAS'].includes(rawIdType)
      ? 'PASSPORT_KITAS'
      : rawIdType === 'KTP_NPWP' || ['KTP', 'NPWP'].includes(rawIdType)
        ? 'KTP_NPWP'
        : '';
  return {
    ...s,
    name,
    positions: s.positions || null,
    // Display name of the position (crm_master_stakeholder_positions)
    position: (currentMasterData().positions || []).find(p => p.value === s.positions)?.name || '',
    nationalityType: s.citizenship === 'FOREIGN' ? 'WNA' : 'WNI',
    idType,
    idNumber: s.idNumber || s.nik || s.passportNumber || '',
    idNumberSecondary: s.idNumberSecondary || s.taxId || s.npwp || s.permitNumber || '',
    placeOfBirth: s.placeOfBirth || s.birthPlace || '',
    taxNumber: s.idNumberSecondary || s.taxId || s.npwp || null,
    email: s.email || '',
    mobilePhone: s.mobilePhone || '',
    depositedCapital:
      s.depositedCapital !== undefined && s.depositedCapital !== null && s.depositedCapital !== ''
        ? s.depositedCapital
        : null,
    primaryCapital:
      s.primaryCapital !== undefined && s.primaryCapital !== null && s.primaryCapital !== ''
        ? s.primaryCapital
        : s.depositedCapital !== undefined && s.depositedCapital !== null && s.depositedCapital !== ''
          ? s.depositedCapital
          : null,
    shareAmount:
      s.depositedCapital !== undefined && s.depositedCapital !== null && s.depositedCapital !== ''
        ? s.depositedCapital
        : null,
    // an emptied share input is kept as '' while typing; it is saved as 0
    sharePercentage: s.sharePercentage === '' || s.sharePercentage === undefined || s.sharePercentage === null ? 0 : s.sharePercentage,
  };
}
