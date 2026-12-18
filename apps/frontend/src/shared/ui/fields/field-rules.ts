/** Which fields only take digits / letters / Title Case, and the pure parts of editing one field. */
import {calculateAgeYearsMonths} from '@/shared/lib/format';
import {resetMasterChildren, resolveWilayahUpwards, type useMasterData} from '@/shared/master-data';
import {parseAllAddressFields} from '@/shared/lib/address-wilayah';
import {cleanNumberInput, numberField, type Field} from '@liugong/shared';

// Which fields take numbers only (NUMBER_FIELDS) is in packages/shared/src/field-types.ts; which characters a text field takes is a
// business rule of the field (Master Data), applied while typing by useRuleCharFilter.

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
  const sanitized = nf ? cleanNumberInput(nf, raw) : raw;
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
  if (masterLinked && ['district', 'village', 'postalCode'].includes(f.key)) {
    next = resolveWilayahUpwards(next, master);
  }
  return next;
}

/** The parts of the address guessed from the Full Address. */
const ADDRESS_GUESS_KEYS = ['companyAddress', 'rt', 'rw', 'province', 'city', 'district', 'village', 'postalCode'];

/**
 * The record with the address parts guessed from its Full Address (run once typing pauses or the field is left, QA BUG-03). A part this guess
 * does not find is cleared while it still holds what the previous guess put there (`previous`); a part the user picked by hand stays.
 * `guessed` is what this guess put in the record, to pass as `previous` next time.
 */
export function applyAddressGuess({
  fields,
  value,
  master,
  previous = {},
}: {
  fields: Field[];
  value: any;
  master: ReturnType<typeof useMasterData>;
  previous?: Record<string, string>;
}): {next: any; guessed: Record<string, string>} {
  const full = String(value?.companyFullAddress ?? '').trim();
  if (!full) return {next: value, guessed: {}};
  const parsed = parseAllAddressFields(full, master);
  const found: Record<string, string | undefined> = {...parsed, companyAddress: parsed.alamat};
  const keys = ADDRESS_GUESS_KEYS.filter(k => fields.some(x => x.key === k));
  const filled = {...value};
  for (const k of keys) {
    if (found[k]) filled[k] = found[k];
    else if (previous[k] && String(value?.[k] ?? '') === previous[k]) filled[k] = '';
  }
  const next = resolveWilayahUpwards(filled, master);
  const guessed: Record<string, string> = {};
  for (const k of keys) if (next[k] && (found[k] || String(next[k]) !== String(filled[k] ?? ''))) guessed[k] = String(next[k]);
  return {next, guessed};
}
