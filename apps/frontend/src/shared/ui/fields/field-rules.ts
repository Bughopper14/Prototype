/** Which fields only take digits / letters / Title Case, and the pure parts of editing one field. */
import {calculateAgeYearsMonths} from '@/shared/lib/format';
import {resetMasterChildren, resolveWilayahUpwards, type useMasterData} from '@/shared/master-data';
import {parseAllAddressFields} from '@/shared/lib/address-wilayah';
import {cleanNumberInput, cleanTextInput, numberField, textField, type Field} from '@liugong/shared';

// Which fields take numbers only (NUMBER_FIELDS) and which characters a text field may hold (TEXT_FIELDS)
// is in packages/shared/src/field-types.ts.

export const TITLE_CASE_KEYS = [
  'companyName',
  'mainBusiness',
  'picName',
  'projectOwner',
  'projectLocation',
  'projectRole',
  'position',
  'name',
  'firstName',
  'middleName',
  'lastName',
  'occupation',
  'designation',
  'bankOrFinInstitution',
  'paymentRecord',
  'assetName',
  'brand',
  'modelName',
  'purposeDetail',
  'termsNotes',
  'companyFullAddress',
  'companyAddress',
  'currentAddress',
  'address',
];
/** Calculated from other fields, so never typed. */
export const AGE_KEYS = ['ageYears', 'ageMonths', 'experienceYears', 'experienceMonths'];

const NAVIGATION_KEYS = [
  'Backspace',
  'Tab',
  'Enter',
  'Escape',
  'ArrowLeft',
  'ArrowRight',
  'ArrowUp',
  'ArrowDown',
  'Delete',
  'Home',
  'End',
];

/** Whether the field filters what is typed into it (it is in TEXT_FIELDS). */
export const filtersText = (key: string) => !!textField(key);

/** The typed text with the characters the field does not take removed. */
export function cleanTypedText(key: string, raw: string): string {
  const kind = textField(key);
  return kind ? cleanTextInput(kind, raw) : raw;
}

/** onKeyDown that ignores a key the field does not take; navigation and shortcuts always pass. */
export function textKeyFilter(key: string) {
  if (!filtersText(key)) return undefined;
  return (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.ctrlKey || e.metaKey || NAVIGATION_KEYS.includes(e.key)) return;
    if (e.key.length === 1 && cleanTypedText(key, e.key) === '') e.preventDefault();
  };
}

/** The record after one field changed: sanitised, master children reset, village → ZIP, age and wilayah recalculated. */
export function applyFieldValue({
  f,
  fields,
  value,
  raw,
  master,
}: {
  f: Field;
  fields: Field[];
  value: any;
  raw: string;
  master: ReturnType<typeof useMasterData>;
}) {
  const nf = numberField(f.key);
  const sanitized = nf ? cleanNumberInput(nf, raw) : cleanTypedText(f.key, raw);
  // master: false = free text (e.g. a foreign address): no cascading reset or wilayah lookup
  const masterLinked = f.master !== false;
  const changed = {
    ...value,
    [f.key]: f.type === 'number' ? sanitized : f.type === 'date' ? sanitized || null : sanitized,
  };
  let next = masterLinked
    ? resetMasterChildren(
        f.key,
        changed,
        fields.map(x => x.key),
      )
    : changed;
  if (masterLinked && f.key === 'village' && fields.some(x => x.key === 'postalCode'))
    next.postalCode = master.village.find(x => x.value === sanitized)?.zipCode || '';
  if (f.key === 'dateOfBirth' && fields.some(x => x.key === 'ageYears' || x.key === 'ageMonths')) {
    const {years, months} = calculateAgeYearsMonths(sanitized);
    next.ageYears = years;
    next.ageMonths = months;
  }
  if (f.key === 'companyFullAddress' && sanitized) {
    const parsed = parseAllAddressFields(sanitized, master);
    if (parsed.alamat && fields.some(x => x.key === 'companyAddress')) {
      next.companyAddress = parsed.alamat;
    }
    if (parsed.rt && fields.some(x => x.key === 'rt')) next.rt = parsed.rt;
    if (parsed.rw && fields.some(x => x.key === 'rw')) next.rw = parsed.rw;
    if (parsed.province && fields.some(x => x.key === 'province')) next.province = parsed.province;
    if (parsed.city && fields.some(x => x.key === 'city')) next.city = parsed.city;
    if (parsed.district && fields.some(x => x.key === 'district')) next.district = parsed.district;
    if (parsed.village && fields.some(x => x.key === 'village')) next.village = parsed.village;
    if (parsed.postalCode && fields.some(x => x.key === 'postalCode')) next.postalCode = parsed.postalCode;
    next = resolveWilayahUpwards(next, master);
  }
  if (masterLinked && ['district', 'village', 'postalCode'].includes(f.key)) {
    next = resolveWilayahUpwards(next, master);
  }
  return next;
}
