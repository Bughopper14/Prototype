/**
 * The columns of the lists of the Pre-analysis form, each a form field of Master Data (user, 2026-12-11): the list keeps its own field
 * (mandatory = at least one row) and every column is a field of the same section (mandatory = every row has it; a business rule is
 * checked on every row). One table for the server (reads the values of a column, one entry per row) and the screen (the code of each cell).
 */
import {businessToday} from './input-validation';
export type PaColumnKind = 'TEXT' | 'NUMBER' | 'DATE' | 'CHOICE' | 'NOTES';
export type PaListRow = {item: string; row: any; group?: string};
export type PaListColumn = {
  /** The field code (crm_master_form_fields.code). */
  code: string;
  /** The field code of the list the column belongs to. */
  listCode: string;
  /** The key of the value in a row. */
  key: string;
  label: string;
  kind: PaColumnKind;
  /** The rows of the list in the Pre-analysis data, with a name for messages ("UBO 2"). */
  rows: (pa: any) => PaListRow[];
  /** The value of the column in a row, when it is not row[key]. */
  value?: (row: any) => unknown;
};

const PA = 'PRE-ANALYSIS-FORM';
const arr = (v: unknown): any[] => (Array.isArray(v) ? v : []);
const simple = (list: string, name: string) => (pa: any) => arr(pa?.[list]).map((row, i) => ({item: `${name} ${i + 1}`, row}));

/** The groups of a project list (an old flat list is one group without a head name). */
export const paProjectGroups = (list: unknown): {headName?: string; projects: any[]}[] => {
  const all = arr(list);
  return all.length && !('projects' in (all[0] || {})) && !('headName' in (all[0] || {})) ? [{headName: '', projects: all}] : all.map(g => ({...g, projects: arr(g?.projects)}));
};

/** The SLIK reviews of the entities, once each (the screen keeps a review under two keys). */
export const paSlikReviews = (pa: any): {key: string; review: any}[] => {
  const seen = new Set<string>();
  const out: {key: string; review: any}[] = [];
  const entries = pa?.entitySlikReviews && typeof pa.entitySlikReviews === 'object' ? Object.entries(pa.entitySlikReviews) : [];
  for (const [key, r] of entries.sort(([a], [b]) => Number(/^\d+$/.test(a)) - Number(/^\d+$/.test(b)))) {
    if (!r || typeof r !== 'object') continue;
    const f = JSON.stringify([(r as any).entityName, (r as any).hasRecord, (r as any).noRecordRemarks, (r as any).pefindoNotes, (r as any).pefindoTerms, (r as any).lenderExposures]);
    if (seen.has(f)) continue;
    seen.add(f);
    out.push({key, review: r});
  }
  return out;
};
const slikName = (r: any, i: number) => `SLIK ${String(r?.entityName || '').trim() || i + 1}`;

const COLUMNS: PaListColumn[] = [];
const add = (section: string, list: string, cols: [string, string, string, PaColumnKind, ((row: any) => unknown)?][], rows: (pa: any) => PaListRow[]) => {
  for (const [part, key, label, kind, value] of cols)
    COLUMNS.push({code: `${PA}.${section}.${part}`, listCode: `${PA}.${section}.${list}`, key, label, kind, rows, value});
};

// 2. Project information: three lists of head projects, each with its projects
for (const [list, dataKey, name] of [
  ['CURRENT-PROJECTS', 'currentProjects', 'Current Project'],
  ['HISTORY-PROJECTS', 'historyProjects', 'History Project'],
  ['INVESTMENT-PROJECT-PLANS', 'investmentProjectPlans', 'Investment Project Plan'],
] as const) {
  add('PROJECT-INFORMATION', list, [[`${list}-HEAD-NAME`, 'headName', `${name}: Head Project Name`, 'TEXT']], pa =>
    paProjectGroups(pa?.[dataKey]).map((g, i) => ({item: `${name} ${i + 1}`, row: g})),
  );
  add(
    'PROJECT-INFORMATION',
    list,
    [
      [`${list}-PROJECT-NAME`, 'projectName', `${name}: Project Name`, 'TEXT'],
      [`${list}-LOCATION`, 'location', `${name}: Location`, 'TEXT'],
      [`${list}-SCOPE`, 'scope', `${name}: Scope`, 'TEXT'],
      [`${list}-START-MONTH`, 'startMonth', `${name}: Start Month`, 'CHOICE'],
      [`${list}-START-YEAR`, 'startYear', `${name}: Start Year`, 'NUMBER'],
    ],
    pa => paProjectGroups(pa?.[dataKey]).flatMap((g, i) => g.projects.map((p, j) => ({item: `${name} ${i + 1}.${j + 1}`, row: p, group: String(i)}))),
  );
}
add('PROJECT-INFORMATION', 'INVESTMENT-PLAN', [['INVESTMENT-PLAN-REMARKS', 'remarks', 'Investment Plan Remarks', 'TEXT']], pa =>
  arr(pa?.investmentPlanSelected).map(option => ({item: String(option), row: {option, remarks: pa?.investmentPlanRemarks?.[option] ?? ''}})),
);

// 3. Customer and group background
add(
  'CUSTOMER-GROUP-BACKGROUND',
  'UBO-INFO',
  [
    ['UBO-NAME', 'name', 'UBO Name', 'TEXT'],
    ['UBO-DATE-OF-BIRTH', 'dateOfBirth', 'UBO Date of Birth', 'DATE'],
  ],
  simple('uboInfo', 'UBO'),
);
add(
  'CUSTOMER-GROUP-BACKGROUND',
  'MILESTONES',
  [
    ['MILESTONES-YEAR', 'year', 'Milestone Year', 'NUMBER'],
    ['MILESTONES-MILESTONE', 'milestone', 'Milestone', 'TEXT'],
  ],
  simple('milestones', 'Milestone'),
);

// 4. Equipment possibility of success
add(
  'EQUIPMENT-POSSIBILITY-OF-SUCCESS',
  'UNIT-COMPOSITION',
  [
    ['UNIT-COMPOSITION-ASSET-CATEGORY', 'kategoriAset', 'Unit Composition: Asset Category', 'TEXT'],
    ['UNIT-COMPOSITION-BRAND', 'brand', 'Unit Composition: Brand', 'TEXT'],
    ['UNIT-COMPOSITION-QTY', 'qty', 'Unit Composition: Qty', 'NUMBER'],
  ],
  simple('unitComposition', 'Unit'),
);

// 6. Cross-check: the SLIK / bureau review of every group entity
add(
  'CROSS-CHECK-WITH-DEALER-LMI',
  'APPLICANT-PEFINDO-CHECK',
  [
    ['SLIK-LENDER', 'lender', 'SLIK: Lender', 'TEXT'],
    ['SLIK-PLAFOND', 'plafond', 'SLIK: Sum of Plafon', 'NUMBER'],
    ['SLIK-RATE', 'rate', 'SLIK: Interest Rate', 'NUMBER'],
  ],
  pa =>
    paSlikReviews(pa)
      .filter(({review}) => review.hasRecord)
      .flatMap(({key, review}, i) => arr(review.lenderExposures).map((l, j) => ({item: `${slikName(review, i)}, lender ${j + 1}`, row: l, group: key}))),
);
add(
  'CROSS-CHECK-WITH-DEALER-LMI',
  'APPLICANT-PEFINDO-CHECK',
  [
    ['SLIK-PEFINDO-NOTES', 'pefindoNotes', 'SLIK: Pefindo Analysis Notes', 'NOTES'],
    ['SLIK-COMMERCIAL-TERMS', 'pefindoTerms', 'SLIK: Commercial Terms', 'NOTES'],
  ],
  pa => paSlikReviews(pa).filter(({review}) => review.hasRecord).map(({key, review}, i) => ({item: slikName(review, i), row: review, group: key})),
);
add('CROSS-CHECK-WITH-DEALER-LMI', 'APPLICANT-PEFINDO-CHECK', [['SLIK-NO-RECORD-REMARKS', 'noRecordRemarks', 'SLIK: No Record Remarks', 'NOTES']], pa =>
  paSlikReviews(pa).filter(({review}) => !review.hasRecord).map(({key, review}, i) => ({item: slikName(review, i), row: review, group: key})),
);

// 7. Expert judgement and conclusion
add('EXPERT-JUDGEMENT-CONCLUSION', 'SUGGESTIONS', [['SUGGESTIONS-ITEM', 'text', 'Suggestion', 'TEXT', row => row]], simple('suggestions', 'Suggestion'));
add(
  'EXPERT-JUDGEMENT-CONCLUSION',
  'COMPETITION-TABLE',
  [
    ['COMPETITION-TABLE-FINCO', 'finco', 'Competition: Finco', 'TEXT'],
    ['COMPETITION-TABLE-RATE', 'rate', 'Competition: Rate (effective)', 'NUMBER'],
    ['COMPETITION-TABLE-PURPOSE', 'purpose', 'Competition: Purpose', 'TEXT'],
  ],
  simple('competitionTable', 'Finco'),
);
add(
  'EXPERT-JUDGEMENT-CONCLUSION',
  'SIGNATORIES',
  [
    ['SIGNATORY-ROLE', 'role', 'Signatory Role', 'TEXT'],
    ['SIGNATORY-NAME', 'name', 'Signatory Name', 'TEXT'],
    ['SIGNATORY-POSITION', 'position', 'Signatory Position', 'TEXT'],
    // the date of each box (user, 2026-12-16): the code of the former one Default Signature Date; a box without a chosen date is today
    ['SIGNATURE-DATE', 'signatureDate', 'Signature Date', 'DATE', row => row?.signatureDate || businessToday()],
  ],
  simple('signatories', 'Signatory'),
);

export const PA_LIST_COLUMNS: readonly PaListColumn[] = COLUMNS;
const BY_CODE = new Map(COLUMNS.map(c => [c.code, c]));

/** The list column of a field code, undefined for any other field. */
export const paListColumn = (code: string): PaListColumn | undefined => BY_CODE.get(code);

/** The value of a column in one row. */
export const paColumnValue = (col: PaListColumn, row: any): unknown => (col.value ? col.value(row) : row?.[col.key]);

/** The values of the other columns of the same row, by field code, for rules that read another field of the row. */
export const paRowValueOf = (row: any) => (code: string) => {
  const col = paListColumn(code);
  return col ? paColumnValue(col, row) : undefined;
};
