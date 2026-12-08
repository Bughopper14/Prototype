/**
 * What a save of the FAP form or of the legal data changed, field by field. The audit trail is taken from the stored application before and
 * after the save, so every way of saving is recorded, not only the Save button of a screen.
 */
import {bankFields, customerFields, fapSectionTitle, financialFields, picFields, profileFields, projectFields, proposalFields, stakeholderFields} from '@liugong/shared';

export type FieldChange = {section: string; subSection: string; field: string; label: string; oldValue: string; newValue: string};

/** One thing that holds fields: the company, one deed, one stakeholder, one financial statement... */
type Group = {section: string; subSection: string; fields: Map<string, {field: string; label: string; value: string}>};
type Snapshot = Map<string, Group>;

/** Identifiers, timestamps, files (they have their own entries) and what the server derives or keeps for itself. */
const TECHNICAL = [
  'id', 'createdAt', 'updatedAt', 'createdBy', 'updatedBy', 'estimatedInstallment', 'ageYears', 'ageMonths',
  'ktpUrl', 'ktpFileName', 'ktpMime', 'document_path', 'documentPath', 'file_name', 'fileName', 'fileUrl', 'filePath',
  'documentId', 'uploadedDeedFile',
];
const DEED_DERIVED = [
  'stakeholders', 'status', 'expiryDate', 'isLatestDeed', 'shareholders', 'infoAdded', 'approval', 'approvalStatus', 'approvalHistory', 'history',
  'frozen', 'source', 'revision',
];
/** `name` of a stakeholder is built from the name fields. */
const STAKEHOLDER_DERIVED = ['name'];

const COMPANY_FIELDS = [
  'companyName', 'customerStatus', 'branchCode', 'companyAddress', 'companyFullAddress', 'province', 'city', 'district', 'village', 'rt', 'rw',
  'postalCode', 'locationStatus', 'phoneFax', 'email', 'website', 'mainBusiness', 'repaymentSource', 'industrySegment', 'businessRole',
  'experienceYears', 'experienceMonths', 'latestDeedNo', 'latestDeedDate', 'assetSummaryHeLiuGong', 'assetSummaryTruckLiuGong',
  'assetSummaryHeNonLiuGong', 'assetSummaryTruckNonLiuGong', 'referenceComments', 'financialAudited', 'financingPurposeDetail',
];
const CUSTOMER_FIELDS = ['companyType', 'nib', 'nibDate', 'npwp', 'establishmentActNo', 'establishmentDate'];

const WORDS: Record<string, string> = {
  nib: 'NIB', npwp: 'NPWP', pic: 'PIC', ktp: 'KTP', rt: 'RT', rw: 'RW', id: 'ID', lg: 'LiuGong', nlg: 'non LiuGong', he: 'heavy equipment',
};

/** "companyFullAddress" → "Company full address". */
function humanize(key: string) {
  const words = key
    .replace(/_/g, ' ')
    .replace(/([a-z0-9])([A-Z])/g, '$1 $2')
    .split(' ')
    .map(w => WORDS[w.toLowerCase()] || w.toLowerCase());
  const text = words.join(' ').replace('Liu Gong', 'LiuGong');
  return text.charAt(0).toUpperCase() + text.slice(1);
}

/** Fields holding an amount, a count or a rate. Only these are read as numbers: a deed or decree number such as "05.10" stays as typed. */
const NUMBER_FIELDS = new Set(
  [profileFields, customerFields, picFields, stakeholderFields, projectFields, bankFields, proposalFields, financialFields]
    .flat()
    .filter(f => f.type === 'number')
    .map(f => f.key),
);
const NUMBER_NAME = /(amount|price|value|capital|rate|percentage|installment|deposit|payment|total|quantity)/i;

function format(value: unknown, key: string): string {
  if (value === null || value === undefined) return '';
  if (typeof value === 'boolean') return value ? 'Yes' : 'No';
  if (value instanceof Date) return value.toISOString().slice(0, 10);
  if (Array.isArray(value)) return value.map(v => format(v, key)).filter(Boolean).join(', ');
  const text = String(value).trim();
  // "6300000000.00" and 6300000000 are the same amount
  return /^-?\d+\.\d+$/.test(text) && (NUMBER_FIELDS.has(key) || NUMBER_NAME.test(key)) ? String(Number(text)) : text;
}

function add(group: Group, source: any, skip: string[], path: string[] = []) {
  for (const [key, value] of Object.entries(source || {})) {
    if (TECHNICAL.includes(key) || skip.includes(key)) continue;
    const at = [...path, key];
    if (value && typeof value === 'object' && !Array.isArray(value) && !(value instanceof Date)) {
      add(group, value, skip, at);
      continue;
    }
    // lists of things (units) are groups of their own
    if (Array.isArray(value) && value.some(v => v && typeof v === 'object')) continue;
    group.fields.set(at.join('.'), {field: key, label: at.map(humanize).join(': '), value: format(value, key)});
  }
}

function groupOf(snapshot: Snapshot, key: string, section: string, subSection: string): Group {
  let group = snapshot.get(key);
  if (!group) snapshot.set(key, (group = {section, subSection, fields: new Map()}));
  return group;
}

const pick = (source: any, keys: string[]) => Object.fromEntries(keys.map(k => [k, source?.[k]]));

/** The FAP section (one list with the screens, @liugong/shared) of each company field, so a change is listed under the section of the form. */
const COMPANY_SECTION: Record<string, string> = {
  ...Object.fromEntries(['companyName', 'customerStatus', 'companyType', 'nib', 'nibDate', 'npwp'].map(k => [k, 'fap-preview-sec-header'])),
  ...Object.fromEntries(['branchCode', 'companyAddress', 'companyFullAddress', 'province', 'city', 'district', 'village', 'rt', 'rw', 'postalCode', 'locationStatus', 'phoneFax', 'email', 'website'].map(k => [k, 'fap-preview-sec-company'])),
  ...Object.fromEntries(['mainBusiness', 'repaymentSource', 'experienceYears', 'experienceMonths', 'latestDeedNo', 'latestDeedDate', 'establishmentActNo', 'establishmentDate'].map(k => [k, 'fap-preview-sec-business'])),
  ...Object.fromEntries(['assetSummaryHeLiuGong', 'assetSummaryTruckLiuGong', 'assetSummaryHeNonLiuGong', 'assetSummaryTruckNonLiuGong', 'financingPurposeDetail'].map(k => [k, 'fap-preview-sec-purpose-assets'])),
  industrySegment: 'fap-preview-sec-projects',
  businessRole: 'fap-preview-sec-projects',
  referenceComments: 'fap-preview-sec-banks',
  financialAudited: 'fap-preview-sec-financial',
};

export function formSnapshot(application: any): Snapshot {
  const snapshot: Snapshot = new Map();
  const section = (id: string) => groupOf(snapshot, id, 'FAP Form', fapSectionTitle(id));
  const fromCompany = {...pick(application, COMPANY_FIELDS), ...pick(application.customer, CUSTOMER_FIELDS)};
  for (const [key, value] of Object.entries(fromCompany)) add(section(COMPANY_SECTION[key] || 'fap-preview-sec-header'), {[key]: value}, []);
  add(section('fap-preview-sec-pic'), application.pic, []);
  const proposal = section('fap-preview-sec-proposal');
  add(proposal, application.proposal, ['units']);
  add(proposal, application.financingProposal, []);
  // one row of a list (a unit, a project ...) is named after its section: "References: Bank reference 1"
  const list = (key: string, sectionId: string, rows: any[] | undefined, title: (row: any, index: number) => string, identity: (row: any, index: number) => unknown) =>
    (rows || []).forEach((row, index) => add(groupOf(snapshot, `${key}:${identity(row, index)}`, 'FAP Form', `${fapSectionTitle(sectionId)}: ${title(row, index)}`), row, []));
  list('unit', 'fap-preview-sec-proposal', application.proposal?.units, (_, i) => `Unit ${i + 1}`, (_, i) => i);
  list('project', 'fap-preview-sec-projects', application.projects, (_, i) => `Project ${i + 1}`, (_, i) => i);
  list('bank', 'fap-preview-sec-banks', application.bankReferences, (_, i) => `Bank reference ${i + 1}`, (_, i) => i);
  list('statement', 'fap-preview-sec-financial', application.financialStatements, row => `Financial statement ${row.fiscalYear}`, row => row.fiscalYear);
  return snapshot;
}

export function legalSnapshot(application: any): Snapshot {
  const snapshot: Snapshot = new Map();
  for (const deed of application.legal?.deeds || []) {
    const deedName = `Deed ${deed.deedNumber || '(no number)'}`;
    add(groupOf(snapshot, `deed:${deed.id}`, 'Legal', deedName), deed, DEED_DERIVED);
    for (const person of deed.stakeholders || []) {
      const name = person.name || [person.firstName, person.middleName, person.lastName].filter(Boolean).join(' ') || '(no name)';
      add(groupOf(snapshot, `stakeholder:${deed.id}:${person.id}`, 'Stakeholders', `${name} (${deedName})`), person, STAKEHOLDER_DERIVED);
    }
  }
  return snapshot;
}

/** Every field that differs. A thing that was added or removed is listed with all its filled fields. */
export function fieldChanges(before: Snapshot, after: Snapshot): FieldChange[] {
  const changes: FieldChange[] = [];
  const seen = new Set<string>();
  for (const key of new Set([...before.keys(), ...after.keys()])) {
    const was = before.get(key);
    const is = after.get(key);
    const group = (is || was)!;
    const note = !was ? ' (added)' : !is ? ' (removed)' : '';
    for (const field of new Set([...(was?.fields.keys() || []), ...(is?.fields.keys() || [])])) {
      const oldValue = was?.fields.get(field)?.value ?? '';
      const newValue = is?.fields.get(field)?.value ?? '';
      // a zero the server fills in for an empty amount is not a change
      if (oldValue === newValue || ((oldValue || '0') === '0' && (newValue || '0') === '0')) continue;
      const info = (is?.fields.get(field) || was?.fields.get(field))!;
      // the financing value and the like are kept in two places: one line is enough
      const twin = `${key}|${info.field}|${oldValue}|${newValue}`;
      if (seen.has(twin)) continue;
      seen.add(twin);
      changes.push({section: group.section, subSection: `${group.subSection}${note}`, field: info.field, label: info.label, oldValue, newValue});
    }
  }
  return changes;
}

const REGION_FIELDS = ['province', 'city', 'cityRegency', 'district', 'village'];

/** The ids of regions in the changes, for the caller to look their names up. */
export const regionIds = (changes: FieldChange[]) => [
  ...new Set(changes.filter(c => REGION_FIELDS.includes(c.field)).flatMap(c => [c.oldValue, c.newValue]).filter(v => /^[0-9a-f-]{36}$/i.test(v))),
];

export const withRegionNames = (changes: FieldChange[], names: Map<string, string>) =>
  changes.map(c => (REGION_FIELDS.includes(c.field) ? {...c, oldValue: names.get(c.oldValue) || c.oldValue, newValue: names.get(c.newValue) || c.newValue} : c));
