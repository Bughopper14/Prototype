import {experienceFromEstablishmentDate, extractStreetAddress} from '@liugong/shared';
import {lookalikeDigits, parseAmount, parseReadAmount, toIsoDate} from '../../../core/domain/normalize';

/** One compared field of the system data and the signed FAP document; '' means the value is empty. `matched`: the two are the same. */
export type FapDiff = {field: string; label: string; oldValue: string; newValue: string; section?: string; matched?: boolean};

/** Where the master form fields (crm_master_form_fields) name a field: its label and section. */
export type FieldRule = {label: string; section: string};
/** Finds the master field (label and section) of a field code. */
export type RuleLookup = (code: string) => FieldRule | undefined;

/** Sheet cell of a field whose key differs from the cell name (to know that its cell was not read). */
const SHEET_CELL: Record<string, string> = {picPosition: 'position', picPhone: 'phone', picAddress: 'currentAddress', financingValue: 'prop-val', financingMethod: 'prop-method', applicationSource: 'prop-app-source'};

const text = (v: any) => (v !== undefined && v !== null ? String(v).trim() : '');

function formatStakeholders(v: any): string {
  if (!v) return '';
  if (Array.isArray(v)) {
    if (v.length === 0) return '';
    return v
      .map((s: any) => {
        const name = [s.firstName, s.middleName, s.lastName].filter(Boolean).join(' ') || s.name || '';
        const cleanPct = s.sharePercentage != null && s.sharePercentage !== '' ? String(s.sharePercentage).replace(/%+$/, '').trim() : '';
        const pct = cleanPct ? ` (${cleanPct}%)` : '';
        return `${name}${pct}`.trim();
      })
      .filter(Boolean)
      .join(', ');
  }
  return String(v).trim();
}

/** The field keys each comparison rule of differs() applies to (the keys the former substring matching hit on the FIELDS list). */
const DATE_KEYS = new Set(['applicationDate', 'establishmentDate', 'latestDeedDate']);
const DIGITS_KEYS = new Set(['nib', 'npwp']);
const PHONE_KEYS = new Set(['phoneFax', 'picPhone']);
/** The branch prints as "JKT (HQ)"; the reader often drops the space before the bracket. */
const BRANCH_KEYS = new Set(['branchCode']);
const PROVINCE_KEYS = new Set(['province', 'picProvince']);
const ADDRESS_KEYS = new Set(['companyAddress', 'picAddress']);
const DEED_KEYS = new Set(['establishmentActNo', 'latestDeedNo', 'latestDeedDate']);
const PURPOSE_KEYS = new Set(['facilityPurpose']);
const METHOD_KEYS = new Set(['financingMethod', 'paymentMethod']);
const PAYMENT_KEYS = new Set(['paymentMethod', 'repaymentSource']);

/** The digits of a phone number with the country code +62 / 62 written as the leading 0 ("+62 21-555" -> "021555"). */
export function phoneDigits(s: string): string {
  const d = lookalikeDigits(s).replace(/\D/g, '');
  return d.startsWith('62') ? `0${d.slice(2)}` : d;
}

/** True when the system value and the document value of one FAP field are not the same (after normalising). */
export function differs(key: string, system: string, document: string, isNumber: boolean) {
  if (!system && !document) return false;
  if (isNumber) {
    if ((key === 'experienceMonths' || key === 'experienceYears') && ((system === '0' && !document) || (document === '0' && !system))) return false;
    if (!system || !document) return true;
    // the system value is a database decimal (the dot is the decimal point); the document value is read the way it is printed
    const a = parseAmount(system, {machine: true});
    const b = parseAmount(document);
    if (a !== null && b !== null && a === b) return false;
    // a scan mixes the thousands marks or reads a 0 as O: read it the way a scan gives it
    const read = parseReadAmount(document);
    return !(a !== null && read !== null && a === read);
  }
  const upper = (s: string) => s.replace(/\s+/g, ' ').toUpperCase();
  if (upper(system) === upper(document)) return false;
  if (!system || !document) return true;
  const same = (norm: (s: string) => string | null) => {
    const a = norm(system);
    return !!a && a === norm(document);
  };
  if (DATE_KEYS.has(key) && same(toIsoDate)) return false;
  if (DIGITS_KEYS.has(key) && same(s => lookalikeDigits(s).replace(/\D/g, ''))) return false;
  // a phone is the same number when every digit is the same, the country code +62 / 62 written as the leading 0; a number cut short is not
  if (PHONE_KEYS.has(key) && same(phoneDigits)) return false;
  if (BRANCH_KEYS.has(key) && same(s => s.replace(/\s+/g, '').toUpperCase())) return false;
  if (PROVINCE_KEYS.has(key) && same(s => upper(s).replace(/TIMU\b/g, 'TIMUR').trim())) return false;
  if (
    ADDRESS_KEYS.has(key) &&
    same(s =>
      s
        .replace(/\bJ[I1L]\.?\s*/gi, 'JL. ')
        .replace(/TIMU\b/gi, 'TIMUR')
        .replace(/[\s,.-]+/g, ' ')
        .trim()
        .toUpperCase(),
    )
  )
    return false;
  if (DEED_KEYS.has(key) && same(s => lookalikeDigits(s.replace(/[\s\-_/.]/g, '')).toUpperCase())) return false;
  if (PURPOSE_KEYS.has(key)) {
    const purpose = (s: string) => {
      const u = s.toUpperCase();
      if (u.includes('INVEST')) return 'INVESTMENT';
      if (u.includes('MODAL') || u.includes('WORKING')) return 'WORKING-CAPITAL';
      return u;
    };
    if (same(purpose)) return false;
  }
  if (METHOD_KEYS.has(key)) {
    const method = (s: string) => {
      const u = s.toUpperCase().replace(/[\s_-]+/g, '');
      if (u.includes('INSTALLMENT') || u.includes('PEMBELIAN') || u.includes('ANGSURAN')) return 'INSTALLMENT-FINANCING';
      if (u.includes('FINANCIAL') || u.includes('SEWA')) return 'FINANCIAL-LEASE';
      if (u.includes('SALE') || u.includes('KEMBALI') || u.includes('SLB')) return 'SALE-AND-LEASE-BACK';
      return u;
    };
    if (same(method)) return false;
  }
  if (PAYMENT_KEYS.has(key)) {
    const payment = (s: string) => {
      const u = s.toUpperCase().replace(/[\s_-]+/g, '');
      if (u.includes('ADVANCE') || u.includes('MUKA')) return 'IN-ADVANCE';
      if (u.includes('ARREAR') || u.includes('BELAKANG')) return 'IN-ARREAR';
      return u;
    };
    if (same(payment)) return false;
  }
  return true;
}

/** The system keeps the full address (with village, city...); the form prints only its street part. */
function matchesStreet(key: string, system: string, document: string, app: any) {
  if ((key !== 'companyAddress' && key !== 'picAddress') || !system || !document) return false;
  const street = extractStreetAddress(system, key === 'picAddress' ? app.pic || {} : app) || '';
  return !!street && !differs(key, street, document, false);
}

/** Business experience of the application: counted from the establishment date when present, otherwise stored years/months. */
function experience(app: any) {
  const pick = (a: any, b: any) => (a !== undefined && a !== null && a !== '' ? a : b !== undefined && b !== null && b !== '' ? b : '');
  const established = app.establishmentDate || app.customer?.establishmentDate || app.legal?.establishmentDate;
  if (established) {
    const e = experienceFromEstablishmentDate(established);
    if (e.experienceYears !== null && e.experienceYears !== undefined) {
      return {years: e.experienceYears, months: e.experienceMonths};
    }
  }
  return {
    years: pick(app.experienceYears, app.customer?.experienceYears),
    months: pick(app.experienceMonths, app.customer?.experienceMonths),
  };
}

function legalDeedFields(a: any) {
  const deeds: any[] = Array.isArray(a?.legal?.deeds) ? a.legal.deeds : [];
  const estDeed = deeds.find((d: any) => String(d.type || '').toLowerCase() === 'establishment') || null;
  const amendments = deeds.filter((d: any) => String(d.type || '').toLowerCase() === 'amendment' && d.deedDate);
  const latestAmendment =
    amendments.slice().sort((x: any, y: any) => String(y.deedDate).localeCompare(String(x.deedDate)))[0] ||
    deeds.find((d: any) => String(d.type || '').toLowerCase() === 'amendment') ||
    null;
  const latestDeed = latestAmendment || estDeed || deeds[0] || null;
  return {
    establishmentActNo: estDeed?.deedNumber || a?.establishmentActNo || a?.legal?.establishmentActNo,
    establishmentDate: estDeed?.deedDate || a?.establishmentDate || a?.legal?.establishmentDate,
    latestDeedNo: latestDeed?.deedNumber || a?.latestDeedNo || a?.legal?.latestDeedNo,
    latestDeedDate: latestDeed?.deedDate || a?.latestDeedDate || a?.legal?.latestDeedDate,
  };
}

/**
 * The FAP fields printed on the signed document (RT / RW are not on the form): key, system value and whether the value is
 * a number. Province and city are compared by name. The label and section come from the master field named by `code`; `label` is only
 * used for a field the master does not have.
 */
const FIELDS: {key: string; label: string; code?: string; section?: string; system: (app: any) => any; number?: boolean}[] = [
  {key: 'applicationDate', label: 'Tanggal / Application Date', system: a => a.applicationDate},
  {key: 'branchCode', code: 'FAP-FORM.REGISTRATION-OFFICE-COMPANY-DOMICILE.BRANCH-CODE', label: 'Cabang / Branch', system: a => a.branchCode},
  {key: 'customerStatus', code: 'FAP-FORM.DEBTOR-IDENTITY-CLASSIFICATION.CUSTOMER-CATEGORY', label: 'Status Debitur (New / Existing)', system: a => a.customerStatus || a.customerCategory},
  {key: 'companyType', code: 'FAP-FORM.DEBTOR-IDENTITY-CLASSIFICATION.COMPANY-TYPE', label: 'Tipe Perusahaan / Segmen', system: a => a.customer?.companyType || a.companyType},
  {key: 'companyName', code: 'FAP-FORM.DEBTOR-IDENTITY-CLASSIFICATION.COMPANY-NAME', label: 'Nama Perusahaan', system: a => a.customer?.companyName || a.companyName},
  {key: 'nib', code: 'FAP-FORM.DEBTOR-IDENTITY-CLASSIFICATION.NIB', label: 'Nomor Induk Berusaha (NIB)', system: a => a.customer?.nib || a.nib},
  {key: 'npwp', code: 'FAP-FORM.DEBTOR-IDENTITY-CLASSIFICATION.NPWP', label: 'NPWP Perusahaan', system: a => a.customer?.npwp || a.npwp},
  {key: 'companyAddress', code: 'FAP-FORM.REGISTRATION-OFFICE-COMPANY-DOMICILE.COMPANY-ADDRESS', label: 'Alamat Perusahaan', system: a => a.companyAddress || a.customer?.companyAddress},
  {key: 'city', code: 'FAP-FORM.REGISTRATION-OFFICE-COMPANY-DOMICILE.CITY', label: 'Kota / Kabupaten', system: a => a.city || a.customer?.city},
  {key: 'province', code: 'FAP-FORM.REGISTRATION-OFFICE-COMPANY-DOMICILE.PROVINCE', label: 'Provinsi', system: a => a.province || a.customer?.province},
  {key: 'postalCode', code: 'FAP-FORM.REGISTRATION-OFFICE-COMPANY-DOMICILE.POSTAL-CODE', label: 'Kode Pos', system: a => a.postalCode || a.customer?.postalCode},
  {key: 'phoneFax', code: 'FAP-FORM.REGISTRATION-OFFICE-COMPANY-DOMICILE.PHONE-FAX', label: 'Telepon / Fax', system: a => a.phoneFax},
  {key: 'email', code: 'FAP-FORM.REGISTRATION-OFFICE-COMPANY-DOMICILE.EMAIL', label: 'Email Perusahaan', system: a => a.email},
  {key: 'website', code: 'FAP-FORM.REGISTRATION-OFFICE-COMPANY-DOMICILE.WEBSITE', label: 'Website Perusahaan', system: a => a.website},
  {key: 'mainBusiness', code: 'FAP-FORM.BUSINESS-PROFILE-DEED-LEGALITY.MAIN-BUSINESS', label: 'Bidang Usaha Utama', system: a => a.mainBusiness},
  {
    key: 'establishmentActNo',
    code: 'FAP-FORM.DEBTOR-IDENTITY-CLASSIFICATION.ESTABLISHMENT-ACT-NO', label: 'Nomor Akta Pendirian',
    system: a => legalDeedFields(a).establishmentActNo,
  },
  {
    key: 'establishmentDate',
    code: 'FAP-FORM.DEBTOR-IDENTITY-CLASSIFICATION.ESTABLISHMENT-DATE', label: 'Tanggal Akta Pendirian',
    system: a => legalDeedFields(a).establishmentDate,
  },
  {key: 'experienceYears', code: 'FAP-FORM.BUSINESS-PROFILE-DEED-LEGALITY.EXPERIENCE-YEARS', label: 'Pengalaman Usaha (Tahun)', system: a => experience(a).years, number: true},
  {key: 'experienceMonths', code: 'FAP-FORM.BUSINESS-PROFILE-DEED-LEGALITY.EXPERIENCE-MONTHS', label: 'Pengalaman Usaha (Bulan)', system: a => experience(a).months, number: true},
  {key: 'latestDeedNo', code: 'FAP-FORM.BUSINESS-PROFILE-DEED-LEGALITY.LATEST-DEED-NO', label: 'Nomor Akta Perubahan Terakhir', system: a => legalDeedFields(a).latestDeedNo},
  {
    key: 'latestDeedDate',
    code: 'FAP-FORM.BUSINESS-PROFILE-DEED-LEGALITY.LATEST-DEED-DATE', label: 'Tanggal Akta Perubahan Terakhir',
    system: a => legalDeedFields(a).latestDeedDate,
  },
  {key: 'repaymentSource', code: 'FAP-FORM.BUSINESS-PROFILE-DEED-LEGALITY.REPAYMENT-SOURCE', label: 'Sumber Pengembalian', system: a => a.repaymentSource},
  {key: 'locationStatus', code: 'FAP-FORM.REGISTRATION-OFFICE-COMPANY-DOMICILE.LOCATION-STATUS', label: 'Status Lokasi Usaha', system: a => a.locationStatus},
  {key: 'picName', code: 'FAP-FORM.PRIMARY-CONTACT-PERSON-IN-CHARGE-PIC.PIC-NAME', label: 'Nama PIC', system: a => a.pic?.picName || a.pic?.name},
  {key: 'picPosition', code: 'FAP-FORM.PRIMARY-CONTACT-PERSON-IN-CHARGE-PIC.POSITION', label: 'Jabatan PIC', system: a => a.pic?.position},
  {key: 'picPhone', code: 'FAP-FORM.PRIMARY-CONTACT-PERSON-IN-CHARGE-PIC.PHONE', label: 'No. HP / Telepon PIC', system: a => a.pic?.phone || a.pic?.mobilePhone},
  {key: 'picEmail', code: 'FAP-FORM.PRIMARY-CONTACT-PERSON-IN-CHARGE-PIC.EMAIL', label: 'Email PIC', system: a => a.pic?.email},
  {key: 'picAddress', code: 'FAP-FORM.PRIMARY-CONTACT-PERSON-IN-CHARGE-PIC.CURRENT-ADDRESS', label: 'Alamat Domisili PIC', system: a => a.pic?.currentAddress || a.pic?.address},
  {key: 'picCity', code: 'FAP-FORM.PRIMARY-CONTACT-PERSON-IN-CHARGE-PIC.CITY', label: 'Kota PIC', system: a => a.pic?.city},
  {key: 'picProvince', code: 'FAP-FORM.PRIMARY-CONTACT-PERSON-IN-CHARGE-PIC.PROVINCE', label: 'Provinsi PIC', system: a => a.pic?.province},
  {key: 'picPostalCode', code: 'FAP-FORM.PRIMARY-CONTACT-PERSON-IN-CHARGE-PIC.POSTAL-CODE', label: 'Kode Pos PIC', system: a => a.pic?.postalCode},
  {key: 'financingValue', code: 'FAP-FORM.FACILITY-PROPOSED.FINANCING-VALUE', section: 'Financing Proposal', label: 'Nilai Pembiayaan', system: a => a.proposal?.financingValue, number: true},
  {key: 'downPaymentValue', section: 'Financing Proposal', label: 'Uang Muka (DP)', system: a => a.proposal?.downPaymentValue, number: true},
  {key: 'tenorMonths', section: 'Financing Proposal', label: 'Tenor (Bulan)', system: a => a.proposal?.tenorMonths, number: true},
  {key: 'interestRate', section: 'Financing Proposal', label: 'Suku Bunga (%)', system: a => a.proposal?.interestRate, number: true},
  {key: 'facilityPurpose', section: 'Financing Proposal', label: 'Tujuan Pembiayaan', system: a => a.proposal?.facilityPurpose || a.facilityPurpose},
  {key: 'financingMethod', code: 'FAP-FORM.FACILITY-PROPOSED.FINANCING-METHOD', section: 'Financing Proposal', label: 'Metode Pembayaran', system: a => a.proposal?.financingMethod},
  {key: 'paymentMethod', section: 'Financing Proposal', label: 'Cara Pembayaran', system: a => a.proposal?.paymentMethod},
  {key: 'currency', section: 'Financing Proposal', label: 'Mata Uang', system: a => a.proposal?.currency},
  {key: 'applicationSource', section: 'Financing Proposal', label: 'Application Source', system: a => a.proposal?.applicationSource || a.applicationSource},
  {
    key: 'stakeholders',
    label: 'Struktur Pemegang Saham',
    system: a => {
      const sh = a.stakeholders || a.shareholders || a.legal?.latestStakeholders || [];
      return formatStakeholders(sh);
    },
  },
];

/**
 * Every FAP field the OCR read on the signed document, with the system value of that moment and whether the two are the same. A field
 * the OCR could not read (null / missing) is skipped; a field read as empty ('') is a difference.
 */
const withRule = (f: (typeof FIELDS)[number], rule: RuleLookup, diff: FapDiff): FapDiff => {
  const found = f.code ? rule(f.code) : undefined;
  const label = found?.label || f.label;
  const section = found?.section || f.section;
  return {...diff, label, section: section || diff.section};
};

export function computeFapFields(app: any, extracted: any, rule: RuleLookup): FapDiff[] {
  const diffs: FapDiff[] = [];
  const unread = new Set<string>(extracted.unread || []);
  for (const f of FIELDS) {
    // a cell the reader could not locate counts as empty on the document: a difference when the system has a value
    if (extracted.cells && unread.has(`fap-cell-${SHEET_CELL[f.key] || f.key}`)) {
      const system = f.key === 'stakeholders' ? formatStakeholders(f.system(app)) : text(f.system(app));
      if (system) diffs.push(withRule(f, rule, {field: f.key, label: f.label, oldValue: system, newValue: '', matched: false}));
      continue;
    }
    if (extracted[f.key] === null || extracted[f.key] === undefined) continue;
    // with the cell reader the shareholders are compared cell by cell
    if (f.key === 'stakeholders' && extracted.cells) continue;
    const system = f.key === 'stakeholders' ? formatStakeholders(f.system(app)) : text(f.system(app));
    const document = f.key === 'stakeholders' ? formatStakeholders(extracted[f.key]) : text(extracted[f.key]);
    // Printed FAP shows the branch name, while older signed uploads may still carry the branch code.
    const matchesBranchCode =
      f.key === 'branchCode' &&
      !!app.branchRawCode &&
      !!document &&
      document.replace(/\s+/g, '').toUpperCase() === text(app.branchRawCode).replace(/\s+/g, '').toUpperCase();
    diffs.push(
      withRule(f, rule, {
        field: f.key,
        label: f.label,
        oldValue: system || '',
        newValue: document || '',
        matched: !differs(f.key, system, document, !!f.number) || matchesBranchCode || matchesStreet(f.key, system, document, app),
      }),
    );
  }
  return diffs;
}

/** The system value of every compared field (for comparisons made before the matching fields were stored). */
export function systemValues(app: any): {key: string; label: string; code?: string; section?: string; value: string}[] {
  return FIELDS.map(f => ({...f, value: f.key === 'stakeholders' ? formatStakeholders(f.system(app)) : text(f.system(app))}));
}
