/** Builds normalized comparison rows (differences + matches) and section metadata for the Documents tab. */
import {FAP_SECTION_NAMES, fapCellSectionId, fapSectionChip, fapSectionHeading, fapSectionShort} from '@/modules/crm/fap/lib/fap-section-names';

export type FapSectionDef = {
  id: string;
  shortLabel: string;
  pillLabel: string;
  fields: string[];
};

export const FAP_SECTIONS: FapSectionDef[] = [
  {
    id: 'fap-preview-sec-header',
    shortLabel: fapSectionShort('fap-preview-sec-header'),
    pillLabel: fapSectionChip('fap-preview-sec-header'),
    fields: [
      'fapNumber',
      'applicationDate',
      'branchCode',
      'customerCategory',
      'customerStatus',
      'companyName',
      'companyType',
      'nib',
      'nibDate',
      'npwp',
      'debtorSignature',
    ],
  },
  {
    id: 'fap-preview-sec-company',
    shortLabel: fapSectionShort('fap-preview-sec-company'),
    pillLabel: fapSectionChip('fap-preview-sec-company'),
    fields: [
      'locationStatus',
      'companyAddress',
      'province',
      'city',
      'district',
      'village',
      'postalCode',
      'rt',
      'rw',
      'phoneFax',
      'email',
      'website',
    ],
  },
  {
    id: 'fap-preview-sec-business',
    shortLabel: fapSectionShort('fap-preview-sec-business'),
    pillLabel: fapSectionChip('fap-preview-sec-business'),
    fields: [
      'mainBusiness',
      'establishmentActNo',
      'establishmentDate',
      'experienceYears',
      'experienceMonths',
      'latestDeedNo',
      'latestDeedDate',
      'repaymentSource',
      'industrySegment',
      'businessRole',
    ],
  },
  {
    id: 'fap-preview-sec-pic',
    shortLabel: fapSectionShort('fap-preview-sec-pic'),
    pillLabel: fapSectionChip('fap-preview-sec-pic'),
    fields: [
      'picName',
      'picPosition',
      'position',
      'picPhone',
      'phone',
      'picEmail',
      'picAddress',
      'currentAddress',
      'picCity',
      'picProvince',
      'picPostalCode',
      'representativeType',
      'idNumber',
    ],
  },
  {
    id: 'fap-preview-sec-purpose-assets',
    shortLabel: fapSectionShort('fap-preview-sec-purpose-assets'),
    pillLabel: fapSectionChip('fap-preview-sec-purpose-assets'),
    fields: [
      'financingPurposeDetail',
      'assetSummaryHeLiuGong',
      'assetSummaryTruckLiuGong',
      'assetSummaryHeNonLiuGong',
      'assetSummaryTruckNonLiuGong',
    ],
  },
  {
    id: 'fap-preview-sec-projects',
    shortLabel: fapSectionShort('fap-preview-sec-projects'),
    pillLabel: fapSectionChip('fap-preview-sec-projects'),
    fields: [
      'shareholders',
      'stakeholderType',
      'projectName',
      'projectOwner',
      'projectValue',
      'contractNumber',
      'projects',
    ],
  },
  {
    id: 'fap-preview-sec-banks',
    shortLabel: fapSectionShort('fap-preview-sec-banks'),
    pillLabel: fapSectionChip('fap-preview-sec-banks'),
    fields: [
      'bankOrFinInstitution',
      'creditFacility',
      'monthlyInstallment',
      'yearStarted',
      'paymentRecord',
      'facilityStatus',
      'referenceComments',
      'comments',
      'totalMonthlyInstallment',
    ],
  },
  {
    id: 'fap-preview-sec-proposal',
    shortLabel: fapSectionShort('fap-preview-sec-proposal'),
    pillLabel: fapSectionChip('fap-preview-sec-proposal'),
    fields: [
      'financingValue',
      'financingValueProp',
      'downPaymentValue',
      'tenorMonths',
      'interestRate',
      'facilityPurpose',
      'financingMethod',
      'paymentMethod',
      'currency',
      'currencyChoice',
      'applicationSource',
      'proposalNotes',
    ],
  },
  {
    id: 'fap-preview-sec-financial',
    shortLabel: fapSectionShort('fap-preview-sec-financial'),
    pillLabel: fapSectionChip('fap-preview-sec-financial'),
    fields: ['totalAssets', 'totalLiabilities', 'totalEquity', 'revenue', 'netIncome'],
  },
];

const STANDARD_FIELDS: {field: string; label: string; sectionId: string}[] = [
  {field: 'applicationDate', label: 'Application date', sectionId: 'fap-preview-sec-header'},
  {field: 'branchCode', label: 'Branch', sectionId: 'fap-preview-sec-header'},
  {field: 'customerStatus', label: 'Customer status', sectionId: 'fap-preview-sec-header'},
  {field: 'companyName', label: 'Company name', sectionId: 'fap-preview-sec-header'},
  {field: 'companyType', label: 'Business category', sectionId: 'fap-preview-sec-header'},
  {field: 'nib', label: 'NIB', sectionId: 'fap-preview-sec-header'},
  {field: 'npwp', label: 'NPWP', sectionId: 'fap-preview-sec-header'},
  {field: 'companyAddress', label: 'Company address', sectionId: 'fap-preview-sec-company'},
  {field: 'locationStatus', label: 'Business location status', sectionId: 'fap-preview-sec-company'},
  {field: 'city', label: 'City', sectionId: 'fap-preview-sec-company'},
  {field: 'province', label: 'Province', sectionId: 'fap-preview-sec-company'},
  {field: 'postalCode', label: 'Postal code', sectionId: 'fap-preview-sec-company'},
  {field: 'phoneFax', label: 'Phone / Fax', sectionId: 'fap-preview-sec-company'},
  {field: 'email', label: 'Company email', sectionId: 'fap-preview-sec-company'},
  {field: 'website', label: 'Website', sectionId: 'fap-preview-sec-company'},
  {field: 'mainBusiness', label: 'Main business', sectionId: 'fap-preview-sec-business'},
  {field: 'establishmentActNo', label: 'Deed establishment number', sectionId: 'fap-preview-sec-business'},
  {field: 'establishmentDate', label: 'Establishment date', sectionId: 'fap-preview-sec-business'},
  {field: 'experienceYears', label: 'Experience (years)', sectionId: 'fap-preview-sec-business'},
  {field: 'experienceMonths', label: 'Experience (months)', sectionId: 'fap-preview-sec-business'},
  {field: 'latestDeedNo', label: 'Latest deed of amendment number', sectionId: 'fap-preview-sec-business'},
  {field: 'latestDeedDate', label: 'Date of the latest amendment', sectionId: 'fap-preview-sec-business'},
  {field: 'repaymentSource', label: 'Repayment source', sectionId: 'fap-preview-sec-business'},
  {field: 'picName', label: 'PIC name', sectionId: 'fap-preview-sec-pic'},
  {field: 'picPosition', label: 'PIC position', sectionId: 'fap-preview-sec-pic'},
  {field: 'picPhone', label: 'PIC phone', sectionId: 'fap-preview-sec-pic'},
  {field: 'picEmail', label: 'PIC email', sectionId: 'fap-preview-sec-pic'},
  {field: 'picAddress', label: 'PIC address', sectionId: 'fap-preview-sec-pic'},
  {field: 'picCity', label: 'PIC city', sectionId: 'fap-preview-sec-pic'},
  {field: 'picProvince', label: 'PIC province', sectionId: 'fap-preview-sec-pic'},
  {field: 'picPostalCode', label: 'PIC postal code', sectionId: 'fap-preview-sec-pic'},
  {field: 'facilityPurpose', label: 'Facility purpose', sectionId: 'fap-preview-sec-proposal'},
  {field: 'financingValue', label: 'Financing value', sectionId: 'fap-preview-sec-proposal'},
  {field: 'downPaymentValue', label: 'Down payment', sectionId: 'fap-preview-sec-proposal'},
  {field: 'tenorMonths', label: 'Tenor (months)', sectionId: 'fap-preview-sec-proposal'},
  {field: 'interestRate', label: 'Interest rate (%)', sectionId: 'fap-preview-sec-proposal'},
  {field: 'financingMethod', label: 'Financing method', sectionId: 'fap-preview-sec-proposal'},
  {field: 'paymentMethod', label: 'Payment method', sectionId: 'fap-preview-sec-proposal'},
  {field: 'currency', label: 'Currency', sectionId: 'fap-preview-sec-proposal'},
  {field: 'applicationSource', label: 'Application source', sectionId: 'fap-preview-sec-proposal'},
];

export type ComparisonRow = {
  field: string;
  label: string;
  sectionId: string;
  sectionLabel: string;
  systemValue: string;
  ocrValue: string;
  status: 'noted' | 'different' | 'match';
};

/** Cells compared one by one (key = sheet cell id): the section tab of each, by the start of the id. */
export function resolveSectionForField(field: string, rawSection?: string): FapSectionDef {
  if (field.startsWith('fap-cell-')) {
    const id = fapCellSectionId(field);
    return FAP_SECTIONS.find(s => s.id === id) || FAP_SECTIONS[0];
  }
  const sec = (rawSection || '').toLowerCase();
  if (sec.includes('bank') || sec.includes('reference')) {
    return FAP_SECTIONS.find(s => s.id === 'fap-preview-sec-banks')!;
  }
  if (sec.includes('proposal') || sec.includes('financ')) {
    return FAP_SECTIONS.find(s => s.id === 'fap-preview-sec-proposal')!;
  }
  if (field.startsWith('stakeholder_') || field.startsWith('shareholder_') || sec.includes('project')) {
    return FAP_SECTIONS.find(s => s.id === 'fap-preview-sec-projects')!;
  }
  const byField = FAP_SECTIONS.find(s => s.fields.includes(field));
  return byField || FAP_SECTIONS[0];
}

/** The heading of each section in the comparison table (numbered full name; the tabs use the short name). */
export const FAP_SECTION_TITLES: Record<string, string> = Object.fromEntries(FAP_SECTION_NAMES.map(s => [s.id, fapSectionHeading(s.id)]));

const cap = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);

/**
 * The sub-section of a row inside its section (Shareholder 2, Project 1, Bank reference 3, Fixed assets LiuGong, a terms column ...) and the
 * short name of the field within it. Rows of the main field list have no sub-section. Read from the label the server writes for each sheet cell.
 */
export function subsectionOf(row: Pick<ComparisonRow, 'field' | 'label'>): {group: string; short: string} {
  const flat = {group: '', short: row.label};
  if (!row.field.startsWith('fap-cell-')) return flat;
  const l = row.label;
  // the words the printed form uses, so a search for a word of the form finds it here
  const printed = PRINTED_CELL_NAMES.find(([re]) => re.test(row.field));
  let m = l.match(/^((?:Shareholder|Project|Bank reference) \d+): (.+)$/);
  if (m) return {group: m[1], short: printed ? printed[1] : cap(m[2])};
  m = l.match(/^(Financial lease|Sale and lease back|Installment financing): (.+)$/);
  if (m) return {group: `Terms: ${m[1]}`, short: cap(m[2])};
  m = l.match(/^(Fixed assets [^:]+|Realization plan[^:]*): (.+)$/);
  if (m) return {group: m[1].replace(/^Realization plan/, 'Unit realization plan'), short: cap(m[2])};
  m = l.match(/^(Financing purpose|Segmentation|Main business role|Document requirement): (.+)$/);
  if (m) return {group: m[1], short: m[2]};
  // the three columns of the financial statements: the fiscal year of both statements and every amount of that column in one group
  const col = row.field.match(/^fap-cell-fin-(.+)-(\d)$/);
  if (col) {
    const group = `Financial statements, column ${Number(col[2]) + 1}`;
    m = l.match(/^(Balance sheet|Income statement): year \d$/);
    if (m) return {group, short: `Fiscal year (${m[1].toLowerCase()})`};
    m = l.match(/^(.+?) (?:\d{4}|\(column \d\))$/);
    return {group, short: printed ? printed[1] : m ? m[1] : l};
  }
  return flat;
}

/** Headings of the printed form for the cells whose label differs from it (the form prints "Payment Recored" with a typo: the spelling here is the correct one). */
const PRINTED_CELL_NAMES: [RegExp, string][] = [
  [/^fap-cell-proj-\d+-owner$/, 'Project Owner'],
  [/^fap-cell-proj-\d+-loc$/, 'Project Location'],
  [/^fap-cell-proj-\d+-role$/, 'Project Role'],
  [/^fap-cell-proj-\d+-status$/, 'Existing/New'],
  [/^fap-cell-ref-\d+-bank$/, 'Bank/Fin'],
  [/^fap-cell-fin-cur-asset-\d$/, 'Total Current Asset'],
  [/^fap-cell-fin-noncur-asset-\d$/, 'Total Non Current Asset'],
  [/^fap-cell-fin-tot-asset-\d$/, 'Total Asset'],
  [/^fap-cell-fin-cur-liab-\d$/, 'Total Current Liabilities'],
  [/^fap-cell-fin-noncur-liab-\d$/, 'Total Non Current Liabilities'],
  [/^fap-cell-fin-tot-liab-\d$/, 'Total Liabilities'],
  [/^fap-cell-fin-tot-liab-equity-\d$/, 'Total Liabilities & Equity'],
];

/** Amount fields: the system keeps a plain number (9000000000), the form prints it grouped. */
const AMOUNT_KEY = /^(financingValue|financingValueProp|downPaymentValue)$|^fap-cell-(fin-(?!.*-yr-)|ref-\d+-(credit|installment)$|ref-total-installment$|sh-\d+-shares$|tc-[a-z]+-deposit$|prop-val$|asset-(?!.*-pct$)|prop-asset-)/;

/** A system value as the form shows it: an amount gets its thousand dots (9.000.000.000), anything else is unchanged. */
function systemText(field: string, v: any): string {
  const s = toText(v);
  if (!AMOUNT_KEY.test(field) || !/^-?\d+(\.\d+)?$/.test(s)) return s;
  return Number(s).toLocaleString('id-ID', {maximumFractionDigits: 2});
}

function toText(v: any): string {
  if (v === undefined || v === null) return '';
  if (typeof v === 'object') return '';
  const s = String(v).trim();
  if (s === '—' || s === '-' || /^—\s*\(kosong di dokumen\)$/i.test(s)) return '';
  return s;
}


export function buildComparisonRows(
  fapComparison: any,
  _liveFapData?: Record<string, any> | null,
  _ocrFapData?: Record<string, any> | null,
): ComparisonRow[] {
  const diffs: any[] = Array.isArray(fapComparison?.diffs) ? fapComparison.diffs : [];
  const diffByField = new Map<string, any>();
  for (const d of diffs) {
    if (d?.field) diffByField.set(d.field, d);
  }

  const matchedByField = new Map<string, any>((Array.isArray(fapComparison?.matched) ? fapComparison.matched : []).map((m: any) => [m.field, m]));
  const rows: ComparisonRow[] = [];
  const seen = new Set<string>();

  // 1. Standard fields in canonical order (preserving matches AND diffs in clean section order)
  for (const def of STANDARD_FIELDS) {
    const diff = diffByField.get(def.field);
    if (diff) {
      const sec = resolveSectionForField(diff.field, diff.section);
      rows.push({
        field: diff.field,
        label: def.label || diff.label || diff.field,
        sectionId: sec.id,
        sectionLabel: sec.shortLabel,
        systemValue: systemText(diff.field, diff.oldValue),
        ocrValue: toText(diff.newValue),
        status: diff.noted ? 'noted' : 'different',
      });
      seen.add(def.field);
    } else if (matchedByField.has(def.field)) {
      // stored when it was compared: it does not follow later changes of the form
      const m = matchedByField.get(def.field);
      const sysVal = systemText(def.field, m.oldValue);
      const ocrVal = toText(m.newValue);
      // empty on both sides: nothing to look at, not listed (the cell was still compared)
      if (sysVal || ocrVal) {
        const sec = FAP_SECTIONS.find(s => s.id === def.sectionId) || FAP_SECTIONS[0];
        rows.push({
          field: def.field,
          label: def.label,
          sectionId: sec.id,
          sectionLabel: sec.shortLabel,
          systemValue: sysVal,
          ocrValue: ocrVal,
          status: 'match',
        });
        seen.add(def.field);
      }
    }
  }

  // 2. Any remaining diffs from OCR that aren't in STANDARD_FIELDS (e.g. stakeholders, bank refs, custom)
  for (const d of diffs) {
    if (!d?.field || seen.has(d.field)) continue;
    const sec = resolveSectionForField(d.field, d.section);
    rows.push({
      field: d.field,
      label: d.label || d.field,
      sectionId: sec.id,
      sectionLabel: sec.shortLabel,
      systemValue: systemText(d.field, d.oldValue),
      ocrValue: toText(d.newValue),
      status: d.noted ? 'noted' : 'different',
    });
    seen.add(d.field);
  }

  // 3. The cells compared one by one that match (the ones empty on both sides are not listed)
  for (const m of matchedByField.values()) {
    if (!String(m.field).startsWith('fap-cell-') || seen.has(m.field)) continue;
    const systemValue = systemText(m.field, m.oldValue);
    const ocrValue = toText(m.newValue);
    if (!systemValue && !ocrValue) continue;
    const sec = resolveSectionForField(m.field);
    rows.push({
      field: m.field,
      label: m.label || m.field,
      sectionId: sec.id,
      sectionLabel: sec.shortLabel,
      systemValue,
      ocrValue,
      status: 'match',
    });
  }

  // in the order of the form sections
  const order = (row: ComparisonRow) => FAP_SECTIONS.findIndex(s => s.id === row.sectionId);
  return rows.sort((a, b) => order(a) - order(b));
}
