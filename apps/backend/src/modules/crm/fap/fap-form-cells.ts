/**
 * The parts of the signed FAP that are compared cell by cell (everything the main field list of fap-diff.ts does not cover):
 * shareholders, purposes, fixed assets, business background, projects, bank references, terms, realization plan, notes,
 * document checklist and financial statements. The field key is the cell id of the on-screen FAP sheet, so a difference can
 * be highlighted on the sheet. System values come from the FAP form frozen at the upload.
 */
import type {FapDiff} from './fap-diff';

/** Marks a stored comparison made with the cell-by-cell comparison (older comparisons never read these cells). */
export const SHEET_MARKER = '_sheet';
export const NOT_READ = 'Not read';

export type SheetKind = 'text' | 'check' | 'number' | 'year' | 'company' | 'deed';
export type SheetField = {
  key: string;
  label: string;
  section: string;
  kind: SheetKind;
  value: string;
  /** Another print that is the same as the system value: what the form prints on its own for something not saved. */
  also?: string;
};

/** The frozen rows of one FAP freeze. */
export type FrozenSheet = {
  header: any;
  proposal: any;
  stakeholders: any[];
  purposes: any[];
  projects: any[];
  banks: any[];
  requirements: any[];
  statements: any[];
  /** Master options printed as check boxes: the sheet cell (param_key) and the name of each. */
  purposeOptions: {param_key: string; label: string}[];
  requirementOptions: {param_key: string; label: string}[];
};

const SEGMENTS: [string, string, string][] = [
  ['mining', 'MINING', 'Mining'], ['agriculture', 'AGRICULTURE', 'Agriculture'], ['forestry', 'FORESTRY', 'Forestry'],
  ['construction', 'CONSTRUCTION', 'Construction'], ['oilgas', 'OIL-AND-GAS', 'Oil and gas'], ['other', 'OTHER', 'Other'],
];
const ROLES: [string, string, string][] = [
  ['consowner', 'CONS-OWNER', 'Cons. owner'], ['contractors', 'CONTRACTORS', 'Contractors'], ['subcont', 'SUB-CONT', 'Sub contractor'],
  ['rental', 'RENTAL', 'Rental'], ['other', 'OTHER', 'Other'],
];
const STATEMENT_ROWS: [string, string, string][] = [
  ['cur-asset', 'current_assets', 'Total current assets'], ['noncur-asset', 'non_current_assets', 'Total non-current assets'],
  ['tot-asset', 'total_assets', 'Total assets'], ['cur-liab', 'current_liabilities', 'Total current liabilities'],
  ['noncur-liab', 'non_current_liabilities', 'Total non-current liabilities'], ['tot-liab', 'total_liabilities', 'Total liabilities'],
  ['equity', 'equity', 'Equity'], ['tot-liab-equity', 'total_liabilities_and_equity', 'Total liabilities and equity'],
  ['revenue', 'revenue', 'Revenue'], ['gross-profit', 'gross_profit', 'Gross margin'], ['op-profit', 'operating_profit_ebit', 'Operating margin'],
  ['tax', 'tax', 'Tax'], ['net-income', 'net_income', 'Net income'],
];

const text = (v: any) => (v === null || v === undefined ? '' : String(v).trim());
const amount = (v: any) => (v === null || v === undefined || Number(v) === 0 ? '' : String(Number(v)));
const check = (v: boolean) => (v ? '✓' : '');
const plain = (html: any) =>
  text(html)
    .replace(/<br\s*\/?>|<\/p>|<\/li>|<\/div>/gi, '\n')
    .replace(/<[^>]+>/g, '')
    .replace(/&nbsp;/g, ' ')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/&amp;/g, '&')
    .replace(/\n\s*\n/g, '\n')
    .trim();

/** The terms column of the printed form that belongs to a financing method code. */
export function termsColumn(method: any): 'fl' | 'slb' | 'if' | null {
  const m = text(method).toUpperCase();
  if (m.includes('INSTALLMENT')) return 'if';
  if (m.includes('SALE')) return 'slb';
  if (m.includes('FINANCIAL')) return 'fl';
  return null;
}

/** Every cell of the sheet compared one by one, with the value the frozen form prints there. */
export function sheetFields(f: FrozenSheet): SheetField[] {
  const h = f.header || {};
  const p = f.proposal || {};
  const out: SheetField[] = [];
  const add = (cell: string, label: string, section: string, value: any, kind: SheetKind = 'text') =>
    out.push({key: `fap-cell-${cell}`, label, section, kind, value: text(value)});

  add('fapNumber', 'Registration number', 'Identity', h.fap_registration_number);
  const deedDate = h.latest_deed_date ? new Date(h.latest_deed_date).toLocaleDateString('en-GB', {timeZone: 'Asia/Jakarta'}) : '';
  add('shareholderDeedRef', 'Shareholder structure: based on deed', 'Shareholders', `Based on Act No: ${h.latest_deed_no || h.establishment_act_no || '.....'} Tanggal/Date: ${deedDate || '.....'}`, 'deed');
  add('sign-debtor-company', 'Signature block: debtor company', 'Identity', h.company_name, 'company');

  for (let i = 0; i < 8; i++) {
    const s = f.stakeholders[i] || {};
    const n = `Shareholder ${i + 1}`;
    add(`sh-${i}-name`, `${n}: name`, 'Shareholders', [s.first_name, s.middle_name, s.last_name].filter(Boolean).join(' '));
    add(`sh-${i}-pos`, `${n}: position`, 'Shareholders', s.position_name);
    add(`sh-${i}-shares`, `${n}: amount of share`, 'Shareholders', amount(s.deposited_capital || s.primary_capital), 'number');
    add(`sh-${i}-pct`, `${n}: % share`, 'Shareholders', amount(s.share_percentage), 'number');
  }

  const purposes = new Set(f.purposes.filter(x => x.is_selected).map(x => x.param_key));
  const cellOf = (paramKey: string) => paramKey.replace(/^fap-cell-/, '');
  for (const o of f.purposeOptions) add(cellOf(o.param_key), `Financing purpose: ${o.label}`, 'Financing Purpose', check(purposes.has(o.param_key)), 'check');

  const lg = [Number(h.asset_he_liugong) || 0, Number(h.asset_truck_liugong) || 0];
  const nlg = [Number(h.asset_he_non_liugong) || 0, Number(h.asset_truck_non_liugong) || 0];
  const total = lg[0] + lg[1] + nlg[0] + nlg[1];
  const rows: [string, string, number, number][] = [
    ['lg', 'LiuGong', lg[0], lg[1]],
    ['nlg', 'Non LiuGong', nlg[0], nlg[1]],
    ['tot', 'Total', lg[0] + nlg[0], lg[1] + nlg[1]],
  ];
  for (const [prefix, name, he, truck] of rows) {
    const shown = (v: number) => (total > 0 ? String(v) : '');
    add(`asset-${prefix}-he`, `Fixed assets ${name}: HE`, 'Fixed Assets', shown(he), 'number');
    add(`asset-${prefix}-truck`, `Fixed assets ${name}: truck`, 'Fixed Assets', shown(truck), 'number');
    add(`asset-${prefix}-unit`, `Fixed assets ${name}: unit`, 'Fixed Assets', shown(he + truck), 'number');
    add(`asset-${prefix}-pct`, `Fixed assets ${name}: percentage`, 'Fixed Assets', total > 0 ? (((he + truck) / total) * 100).toFixed(1) : '', 'number');
  }

  for (const [cell, code, name] of SEGMENTS) add(`seg-${cell}`, `Segmentation: ${name}`, 'Business Background', check(h.industry_segment_code === code), 'check');
  for (const [cell, code, name] of ROLES) add(`role-${cell}`, `Main business role: ${name}`, 'Business Background', check(h.business_role_code === code), 'check');

  for (let i = 0; i < 7; i++) {
    const x = f.projects[i] || {};
    const status = text(x.contract_status);
    const n = `Project ${i + 1}`;
    add(`proj-${i}-owner`, `${n}: owner`, 'Projects', x.project_owner);
    add(`proj-${i}-loc`, `${n}: location`, 'Projects', x.project_location);
    add(`proj-${i}-role`, `${n}: role`, 'Projects', x.project_role_name || x.project_role_code);
    add(`proj-${i}-status`, `${n}: existing / new`, 'Projects', status.toUpperCase() === 'EXISTING' ? 'Existing' : status.toUpperCase() === 'NEW' ? 'New' : status);
  }

  let installments = 0;
  for (let i = 0; i < 5; i++) {
    const x = f.banks[i] || {};
    installments += Number(x.monthly_installment) || 0;
    const n = `Bank reference ${i + 1}`;
    add(`ref-${i}-bank`, `${n}: bank`, 'Bank References', x.institution_name || x.institution_code);
    add(`ref-${i}-currency`, `${n}: currency`, 'Bank References', x.currency_code);
    add(`ref-${i}-credit`, `${n}: credit facility`, 'Bank References', amount(x.credit_facility), 'number');
    add(`ref-${i}-installment`, `${n}: monthly installment`, 'Bank References', amount(x.monthly_installment), 'number');
    add(`ref-${i}-year`, `${n}: year started`, 'Bank References', x.year_started, 'number');
    add(`ref-${i}-rate`, `${n}: interest rate`, 'Bank References', amount(x.interest_rate), 'number');
    add(`ref-${i}-record`, `${n}: payment record`, 'Bank References', x.payment_record);
    add(`ref-${i}-status`, `${n}: status`, 'Bank References', x.facility_status);
  }
  add('ref-total-installment', 'Total monthly installment', 'Bank References', amount(installments), 'number');
  add('ref-comments', 'Bank reference comments', 'Bank References', plain(h.reference_comments));

  // the column of the chosen method is compared by the main fields; here: its security deposit and the two columns that must stay empty
  const chosen = termsColumn(p.financing_method_code);
  for (const column of ['fl', 'slb', 'if'] as const) {
    const name = column === 'fl' ? 'Financial lease' : column === 'slb' ? 'Sale and lease back' : 'Installment financing';
    const money = column === 'if' ? (['dp', 'down payment'] as const) : (['deposit', 'security deposit'] as const);
    if (column === chosen) {
      if (column !== 'if') add(`tc-${column}-deposit`, `${name}: security deposit`, 'Terms & Conditions', amount(p.security_deposit), 'number');
      continue;
    }
    for (const [cell, label] of [['purpose', 'working capital / investment'], ['curr', 'currency'], money, ['rate', 'interest rate'], ['tenor', 'tenor'], ['payment', 'payment method']] as const)
      add(`tc-${column}-${cell}`, `${name}: ${label}`, 'Terms & Conditions', '');
  }
    // the form crosses out the other one of "IDR / USD" once a currency is chosen; nothing is crossed out before that
  add('prop-curr-choice', 'Currency of the financing value (IDR / USD)', 'Financing Proposal', p.currency_code === 'IDR' || p.currency_code === 'USD' ? p.currency_code : '');

  const plan = [Number(p.realization_liugong_he) || 0, Number(p.realization_liugong_truck) || 0, Number(p.realization_non_liugong_he) || 0, Number(p.realization_non_liugong_truck) || 0];
  add('prop-asset-lg-he', 'Realization plan LiuGong: HE', 'Realization Plan', amount(plan[0]), 'number');
  add('prop-asset-lg-truck', 'Realization plan LiuGong: truck', 'Realization Plan', amount(plan[1]), 'number');
  add('prop-asset-lg-unit', 'Realization plan LiuGong: unit', 'Realization Plan', amount(plan[0] + plan[1]), 'number');
  add('prop-asset-nlg-he', 'Realization plan Non LiuGong: HE', 'Realization Plan', amount(plan[2]), 'number');
  add('prop-asset-nlg-truck', 'Realization plan Non LiuGong: truck', 'Realization Plan', amount(plan[3]), 'number');
  add('prop-asset-nlg-unit', 'Realization plan Non LiuGong: unit', 'Realization Plan', amount(plan[2] + plan[3]), 'number');
  add('prop-asset-tot-unit', 'Realization plan: total unit', 'Realization Plan', amount(plan.reduce((a, b) => a + b, 0)), 'number');

  add('prop-notes', 'Notes', 'Notes', plain(p.proposal_notes));

  const ticked = new Set(f.requirements.filter(x => x.is_checked).map(x => x.param_key));
  for (const o of f.requirementOptions) add(cellOf(o.param_key), `Document requirement: ${o.label}`, 'Document Checklist', check(ticked.has(o.param_key)), 'check');

  add('fin-audited', 'Financial statements audited', 'Financial Statements', check(!!h.is_financial_audited), 'check');
  // with no statement saved the form still prints the last three finished years as column titles (its starting rows)
  const printedIn = new Date(h.frozen_at || Date.now()).getFullYear();
  for (let i = 0; i < 3; i++) {
    const x = f.statements[i] || {};
    const starting = f.statements.length ? undefined : String(printedIn - 3 + i);
    for (const [cell, name] of [['bs', 'Balance sheet'], ['is', 'Income statement']]) {
      add(`fin-${cell}-yr-${i}`, `${name}: year ${i + 1}`, 'Financial Statements', x.fiscal_year, 'year');
      out[out.length - 1].also = starting;
    }
    for (const [cell, column, name] of STATEMENT_ROWS)
      add(`fin-${cell}-${i}`, `${name} ${x.fiscal_year || `(column ${i + 1})`}`, 'Financial Statements', amount(x[column]), 'number');
  }
  return out;
}

const number = (v: string) => {
  let s = v.replace(/[^\d.,-]/g, '');
  if (!s) return 0;
  // 6.300.000.000 and 1,000,000,000 are grouped thousands; 11.5 and 12,50 are decimals
  s = /^-?\d{1,3}([.,]\d{3})+$/.test(s) ? s.replace(/[.,]/g, '') : s.replace(',', '.');
  return Number(s);
};

const NORMAL: Record<SheetKind, (v: string) => string> = {
  text: v => v.replace(/\s+/g, '').toUpperCase(),
  check: v => (v ? '✓' : ''),
  number: v => String(number(v) || ''),
  year: v => v.match(/(19|20)\d{2}/)?.[0] ?? '',
  company: v => v.toUpperCase().replace(/[^A-Z0-9]/g, '').replace(/^PT/, ''),
  // only the deed number and date of the printed sentence; the dotted blanks count as empty
  deed: v => {
    const sentence = v.replace(/\s+/g, '').split(/ActNo/i)[1] || '';
    const parts = sentence.replace(/Tanggal\/?Date/i, '|').replace(/[:.…]/g, '').toUpperCase();
    return parts === '|' ? '' : parts;
  },
};

/** One comparison per cell. A cell the reader could not locate is reported as "Not read", never as a match. */
export function computeSheetFields(fields: SheetField[], cells: Record<string, string>, unread: string[]): FapDiff[] {
  const missing = new Set(unread);
  const out: FapDiff[] = [];
  for (const f of fields) {
    const base = {field: f.key, label: f.label, section: f.section};
    if (missing.has(f.key)) {
      out.push({...base, oldValue: f.value, newValue: NOT_READ, matched: false});
      continue;
    }
    const read = cells[f.key];
    if (read === undefined) continue;
    const normal = NORMAL[f.kind];
    const matched = normal(f.value) === normal(read) || (!!f.also && normal(f.also) === normal(read));
    // an empty template cell may carry placeholder print (20…., PT.): when both are nothing, show nothing
    const shown = matched && (!normal(read) || normal(f.value) !== normal(read)) ? f.value : read.trim();
    out.push({...base, oldValue: f.value, newValue: shown, matched});
  }
  return out;
}
