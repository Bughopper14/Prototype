/**
 * The Pre-Analysis form as the screens know it (one object with the keys of PreAnalysisData) and the rows of the
 * crm_preanalysis_* tables. Pure functions: no database, so both directions can be tested with plain objects.
 *
 *  toWrite(data)   what must be stored for a form the screen sent (header columns, child rows); master references are
 *                  still codes or names here, the repository turns them into ids
 *  fromRows(rows)  the object the screens read, from the stored rows
 *
 * Not stored on purpose: taxId and fapNumber (read from the application), ubo (the old text of uboInfo), and the keys of the old
 * blank form no input uses (holdingGroup, existingProjects, newProjects, hasExistingProjects, projectNameLocation,
 * starGroupMilestonesNarrative, businessDevBackground, operationalTeamInfo, hasGroupStructure).
 */
import {Problem} from '../../../core/domain';

type Json = Record<string, any>;

const str = (v: unknown) => (v === undefined || v === null ? '' : String(v));
/** An empty value is stored as NULL, a filled one as it was typed (rich text keeps its markup). */
const text = (v: unknown): string | null => (str(v).trim() === '' ? null : str(v));
const flag = (v: unknown) => (v === true || v === 1 || v === '1' || v === 'true' ? 1 : 0);

/** A number typed in a form field: "2500000000", "2.500.000.000", "1,000,000", "8,5", "IDR 1.000.000", "51%". Anything else is refused, never guessed. */
export function toNumber(v: unknown, label: string, max = 99999999999999999): number | null {
  const raw = str(v).trim();
  if (!raw) return null;
  let t = raw.replace(/\b(idr|rp|usd)\b\.?/gi, '').replace(/%/g, '').replace(/\s+/g, '');
  if (!/^-?[\d.,]+$/.test(t)) throw new Problem(422, `${label} must be a number.`, [{field: label, detail: `${label} must be a number.`}]);
  // 6.300.000.000 and 1,000,000,000 are grouped thousands; 11.5 and 12,50 are decimals
  t = /^-?\d{1,3}([.,]\d{3})+$/.test(t) ? t.replace(/[.,]/g, '') : t.replace(',', '.');
  const n = Number(t);
  if (!Number.isFinite(n)) throw new Problem(422, `${label} must be a number.`, [{field: label, detail: `${label} must be a number.`}]);
  if (Math.abs(n) > max) throw new Problem(422, `${label} is too large.`, [{field: label, detail: `${label} is too large.`}]);
  return n;
}

const MONTHS = ['jan', 'feb', 'mar', 'apr', 'may', 'jun', 'jul', 'aug', 'sep', 'oct', 'nov', 'dec'];

/** A date typed in a form field to YYYY-MM-DD: 2026-12-02, 02-Dec-2026, 02/12/2026. Anything else is refused. */
export function toDate(v: unknown, label: string): string | null {
  const raw = str(v).trim();
  if (!raw) return null;
  let y: number, m: number, d: number;
  let hit: RegExpExecArray | null;
  if ((hit = /^(\d{4})-(\d{1,2})-(\d{1,2})/.exec(raw))) [y, m, d] = [Number(hit[1]), Number(hit[2]), Number(hit[3])];
  else if ((hit = /^(\d{1,2})[-/ .]+([A-Za-z]{3})[A-Za-z]*[-/ .]+(\d{4})$/.exec(raw))) [y, m, d] = [Number(hit[3]), MONTHS.indexOf(hit[2].toLowerCase()) + 1, Number(hit[1])];
  else if ((hit = /^(\d{1,2})\s*[-/.]\s*(\d{1,2})\s*[-/.]\s*(\d{4})$/.exec(raw))) [y, m, d] = [Number(hit[3]), Number(hit[2]), Number(hit[1])];
  else throw new Problem(422, `${label} must be a valid date.`, [{field: label, detail: `${label} must be a valid date.`}]);
  const date = new Date(Date.UTC(y, m - 1, d));
  if (m < 1 || date.getUTCFullYear() !== y || date.getUTCMonth() !== m - 1 || date.getUTCDate() !== d)
    throw new Problem(422, `${label} must be a valid date.`, [{field: label, detail: `${label} must be a valid date.`}]);
  return `${String(y).padStart(4, '0')}-${String(m).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
}

/** Form key -> text column of crm_preanalysis_forms. */
export const TEXT_COLUMNS: Record<string, string> = {
  customerProjectName: 'customer_project_name',
  // pre_analysis_number is not here on purpose: the number is never saved from a form, only made by the Generate button (PreAnalysisService.generateNumber)
  leadSource: 'lead_source',
  customerArea: 'customer_area',
  dealerPic: 'dealer_pic',
  lmiPic: 'lmi_pic',
  lfiPic: 'lfi_pic',
  customerPic: 'customer_pic',
  sourceOfRepayment: 'source_of_repayment',
  projectName: 'project_name',
  projectLocation: 'project_location',
  projectAddress: 'project_address',
  projectOwner: 'project_owner',
  projectOwnerMainBusiness: 'project_owner_main_business',
  bowheerInfo: 'bowheer_info',
  customerRole: 'customer_role',
  otherContractors: 'other_contractors',
  projectStatusRemarks: 'project_status_remarks',
  financingSchemeRequested: 'financing_scheme_requested',
  companyBackground: 'company_background',
  uboInformation: 'ubo_information',
  existingFincoBackup: 'existing_finco_backup',
  equipmentJobFit: 'equipment_job_fit',
  utilizationDuration: 'utilization_duration',
  priorLiugongExperience: 'prior_liugong_experience',
  serviceAgreementFmc: 'service_agreement_fmc',
  deliveryStatus: 'delivery_status',
  qaIlinkComment: 'qa_ilink_comment',
  qaConclusion: 'qa_conclusion',
  qaDocumentName: 'qa_document_name',
  dealerCheck: 'dealer_check',
  topDealerToCustomer: 'top_dealer_to_customer',
  topLmiToDealer: 'top_lmi_to_dealer',
  lmiArCheck: 'lmi_ar_check',
  slikPefindoHighlight: 'slik_pefindo_highlight',
  applicantPefindoCheck: 'applicant_pefindo_check',
  pefindoTerms: 'pefindo_terms',
  pefindoNotes: 'pefindo_notes',
  goodProjectNote: 'good_project_note',
  goodCustomerNote: 'good_customer_note',
  briefNote: 'brief_note',
  competitionNotes: 'competition_notes',
};
const DATE_COLUMNS: Record<string, [string, string]> = {
  preAnalysisDate: ['pre_analysis_date', 'Pre-Analysis Date'],
  deliveryDate: ['delivery_date', 'Delivery Date'],
  signatureDate: ['signature_date', 'Signature date'],
};
const AMOUNT_COLUMNS: Record<string, [string, string]> = {
  equity: ['equity_amount', 'Equity'],
  paidUpCapital: ['paid_up_capital_amount', 'Paid up Capital'],
};
const BOOLEAN_COLUMNS: Record<string, string> = {
  showUboInformation: 'show_ubo_information',
  goodProject: 'good_project',
  goodCustomer: 'good_customer',
};

const KINDS = {currentProjects: 'CURRENT', historyProjects: 'HISTORY', investmentProjectPlans: 'INVESTMENT_PLAN'} as const;

export type WriteProject = {name: string | null; location: string | null; scope: string | null};
export type WriteGroup = {kind: 'CURRENT' | 'HISTORY' | 'INVESTMENT_PLAN'; head: string | null; projects: WriteProject[]};
export type WriteShareholder = {name: string | null; position: string | null; role: string | null; shareClass: string | null; numberOfShares: number | null; percentage: number | null; total: number | null};
export type WriteEntity = {kind: 'HOLDING' | 'SUBSIDIARY'; name: string | null; subtitle: string | null; authorized: number | null; paidUp: number | null; management: string | null; shareholders: WriteShareholder[]};
export type WriteLender = {lender: string | null; plafond: number | null; rate: number | null; notes: string | null};
export type WriteSlik = {key: string; name: string; hasRecord: number; noRecordRemarks: string | null; terms: string | null; notes: string | null; lenders: WriteLender[]};
export type WriteSignatory = {roleLabel: string; name: string | null; position: string | null; date: string | null};

export type PaWrite = {
  header: Record<string, unknown>;
  /** codes (or names) still to be resolved to master ids by the repository */
  projectStatus: string;
  recommendation: string;
  investment: {option: string; remarks: string | null}[];
  groups: WriteGroup[];
  entities: WriteEntity[];
  ubos: {name: string; dateOfBirth: string | null}[];
  milestones: {year: string | null; milestone: string | null; entity: string | null; description: string | null}[];
  units: {category: string | null; brand: string | null; type: string | null; qty: number}[];
  slik: WriteSlik[];
  applicantLenders: WriteLender[];
  suggestions: string[];
  competitors: {finco: string | null; rate: number | null; purpose: string | null}[];
  signatories: WriteSignatory[];
};

const anyFilled = (o: Json) => Object.values(o).some(v => str(v).trim() !== '');

function lenders(list: any, label: string): WriteLender[] {
  return (Array.isArray(list) ? list : [])
    .filter(x => x && anyFilled({a: x.lender, b: x.plafond, c: x.rate, d: x.notes}))
    .map(x => ({
      lender: text(x.lender),
      plafond: toNumber(x.plafond, `${label}: plafond`),
      rate: toNumber(x.rate, `${label}: rate`, 9999.99),
      notes: text(x.notes),
    }));
}

function entity(e: Json, kind: 'HOLDING' | 'SUBSIDIARY', label: string): WriteEntity | null {
  if (!e || typeof e !== 'object') return null;
  const holders: WriteShareholder[] = (Array.isArray(e.shareholders) ? e.shareholders : [])
    .filter((s: Json) => s && anyFilled({a: s.name, b: s.percentage, c: s.role, d: s.position, e: s.shareClass, f: s.numberOfShares, g: s.total}))
    .map((s: Json) => ({
      name: text(s.name),
      position: text(s.position),
      role: text(s.role),
      shareClass: text(s.shareClass),
      numberOfShares: toNumber(s.numberOfShares, `${label}: number of shares`),
      percentage: toNumber(s.percentage, `${label}: share percentage`, 99999.99),
      total: toNumber(s.total, `${label}: total`),
    }));
  const out: WriteEntity = {
    kind,
    name: text(e.name),
    subtitle: text(e.subtitle),
    authorized: toNumber(e.authorizedCapital, `${label}: authorized capital`),
    paidUp: toNumber(e.paidUpCapital, `${label}: paid-up capital`),
    management: text(e.management),
    shareholders: holders,
  };
  return out.name || out.subtitle || out.authorized !== null || out.paidUp !== null || out.management || holders.length ? out : null;
}

/** The form field a signatory role answers, from its master code: PROPOSED-BY answers proposedBy (the fields a workflow can require). */
export const roleFieldKey = (code: string) => code.toLowerCase().replace(/-([a-z])/g, (_, c: string) => c.toUpperCase());

/** The role text of a signature block without its trailing colon: "Propose by :" -> "propose by". */
export const roleKey = (label: string) => label.replace(/[:\s]+$/g, '').trim().toLowerCase();

export function toWrite(data: Json): PaWrite {
  const header: Record<string, unknown> = {};
  for (const [key, column] of Object.entries(TEXT_COLUMNS)) header[column] = text(data[key]);
  for (const [key, [column, label]] of Object.entries(DATE_COLUMNS)) header[column] = toDate(data[key], label);
  for (const [key, [column, label]] of Object.entries(AMOUNT_COLUMNS)) header[column] = toNumber(data[key], label);
  for (const [key, column] of Object.entries(BOOLEAN_COLUMNS)) header[column] = flag(data[key]);

  const groups: WriteGroup[] = [];
  for (const [key, kind] of Object.entries(KINDS)) {
    const list = Array.isArray(data[key]) ? data[key] : [];
    // an old flat list of projects is one group without a head name
    const asGroups = list.length && !('projects' in list[0]) && !('headName' in list[0]) ? [{headName: '', projects: list}] : list;
    for (const g of asGroups) {
      const projects: WriteProject[] = (Array.isArray(g?.projects) ? g.projects : [])
        .filter((p: Json) => p && anyFilled({a: p.projectName, b: p.location, c: p.scope}))
        .map((p: Json) => ({name: text(p.projectName), location: text(p.location), scope: text(p.scope)}));
      const head = text(g?.headName);
      if (head || projects.length) groups.push({kind, head, projects});
    }
  }

  const gs = data.groupStructure && typeof data.groupStructure === 'object' ? data.groupStructure : {};
  const entities = [entity(gs.holding, 'HOLDING', 'Holding'), ...(Array.isArray(gs.subsidiaries) ? gs.subsidiaries : []).map((s: Json, i: number) => entity(s, 'SUBSIDIARY', `Subsidiary ${i + 1}`))].filter(
    (x): x is WriteEntity => !!x,
  );

  // Reviews are kept under two keys on the screen (the project key and the position): the same review is stored once.
  const reviews = data.entitySlikReviews && typeof data.entitySlikReviews === 'object' ? (Object.entries(data.entitySlikReviews) as [string, Json][]) : [];
  const slik: WriteSlik[] = [];
  const seen = new Set<string>();
  for (const [key, r] of [...reviews].sort(([a], [b]) => Number(/^\d+$/.test(a)) - Number(/^\d+$/.test(b)))) {
    if (!r || typeof r !== 'object') continue;
    const fingerprint = JSON.stringify([r.entityName, r.hasRecord, r.noRecordRemarks, r.pefindoNotes, r.pefindoTerms, r.lenderExposures]);
    if (seen.has(fingerprint)) continue;
    seen.add(fingerprint);
    const rows = lenders(r.lenderExposures, `SLIK ${str(r.entityName) || key}`);
    const out: WriteSlik = {
      key,
      name: str(r.entityName).slice(0, 255),
      hasRecord: flag(r.hasRecord),
      noRecordRemarks: text(r.noRecordRemarks),
      terms: text(r.pefindoTerms),
      notes: text(r.pefindoNotes),
      lenders: rows,
    };
    if (out.name || out.hasRecord || out.noRecordRemarks || out.terms || out.notes || rows.length) slik.push(out);
  }

  // the signatories list (the fields of the roles, proposedBy and the like, are only the screen's copy of it and are not stored)
  const signatories: WriteSignatory[] = (Array.isArray(data.signatories) ? data.signatories : [])
    .filter((s: Json) => s && anyFilled({a: s.name, b: s.position, c: s.date}))
    .map((s: Json) => ({roleLabel: str(s.role).slice(0, 150), name: text(s.name), position: text(s.position), date: toDate(s.date, 'Signature date')}));

  return {
    header,
    projectStatus: str(data.projectStatus).trim() === 'None' ? '' : str(data.projectStatus).trim(),
    recommendation: str(data.recommendation).trim(),
    investment: (Array.isArray(data.investmentPlanSelected) ? data.investmentPlanSelected : [])
      .map((code: unknown) => str(code).trim())
      .filter(Boolean)
      .map((option: string) => ({option, remarks: text(data.investmentPlanRemarks?.[option])})),
    groups,
    entities,
    // an entry needs a name; a date of birth without a name is refused (it would belong to nobody)
    ubos: (Array.isArray(data.uboInfo) ? data.uboInfo : [])
      .filter((u: Json) => u && anyFilled({a: u.name, b: u.dateOfBirth}))
      .map((u: Json) => {
        if (str(u.name).trim() === '') throw new Problem(422, 'UBO: enter the name of every UBO.', [{field: 'uboInfo', detail: 'UBO: enter the name of every UBO.'}]);
        return {name: str(u.name).trim().slice(0, 200), dateOfBirth: toDate(u.dateOfBirth, 'UBO date of birth')};
      }),
    milestones: (Array.isArray(data.milestones) ? data.milestones : [])
      .filter((m: Json) => m && anyFilled({a: m.year, b: m.milestone, c: m.entity, d: m.description}))
      .map((m: Json) => ({year: text(m.year), milestone: text(m.milestone), entity: text(m.entity), description: text(m.description)})),
    units: (Array.isArray(data.unitComposition) ? data.unitComposition : [])
      .filter((u: Json) => u && anyFilled({a: u.kategoriAset, b: u.brand, c: u.type}) || Number(u?.qty) > 0)
      .map((u: Json) => ({category: text(u.kategoriAset), brand: text(u.brand), type: text(u.type), qty: Math.max(0, Math.trunc(Number(u.qty) || 0))})),
    slik,
    applicantLenders: lenders(data.lenderExposures, 'Lender exposure'),
    suggestions: (Array.isArray(data.suggestions) ? data.suggestions : []).map((x: unknown) => str(x)).filter((x: string) => x.trim() !== ''),
    competitors: (Array.isArray(data.competitionTable) ? data.competitionTable : [])
      .filter((c: Json) => c && anyFilled({a: c.finco, b: c.rate, c: c.purpose}))
      .map((c: Json) => ({finco: text(c.finco), rate: toNumber(c.rate, 'Competition: rate', 9999.99), purpose: text(c.purpose)})),
    signatories,
  };
}

// ------------------------------------------------------------------ rows -> the object the screens read

export type PaRows = {
  header: Json;
  groups: Json[];
  projects: Json[];
  choices: Json[];
  entities: Json[];
  shareholders: Json[];
  ubos: Json[];
  milestones: Json[];
  units: Json[];
  slik: Json[];
  lenders: Json[];
  suggestions: Json[];
  competitors: Json[];
  signatories: Json[];
};

/** Master data of the references the rows carry as ids: the screens work with codes. */
export type PaMasters = {
  projectStatus: Map<string, string>;
  recommendation: Map<string, string>;
  option: Map<string, string>;
  role: Map<string, {code: string; name: string}>;
};

const num = (v: unknown) => (v === null || v === undefined || v === '' ? '' : String(Number(v)));
const empty = (v: unknown) => (v === null || v === undefined ? '' : String(v));

const byPosition = (a: Json, b: Json) => Number(a.row_position) - Number(b.row_position);

function lenderItems(rows: Json[]) {
  return rows.sort(byPosition).map(l => ({lender: empty(l.lender), plafond: num(l.plafond), rate: num(l.rate), notes: empty(l.notes)}));
}

function entityObject(row: Json | undefined, holders: Json[], border: string) {
  return {
    name: empty(row?.name),
    subtitle: empty(row?.subtitle),
    authorizedCapital: num(row?.authorized_capital),
    paidUpCapital: num(row?.paid_up_capital),
    borderColor: border,
    shareholders: holders.sort(byPosition).map(s => ({
      name: empty(s.name),
      position: empty(s.position),
      role: empty(s.role),
      shareClass: empty(s.share_class),
      numberOfShares: num(s.number_of_shares),
      percentage: num(s.percentage),
      total: num(s.total_value),
    })),
    management: empty(row?.management),
  };
}

/** Border colours of the subsidiaries on the group chart (screen only, not stored): the holding has its own. */
const BORDERS = ['#0f766e', '#b45309', '#7c3aed', '#be123c', '#0369a1'];

export function fromRows(rows: PaRows, masters: PaMasters, derived: {taxId?: string | null; fapNumber?: string | null}): Json {
  const h = rows.header;
  const role = (id: unknown) => (id ? masters.role.get(String(id)) : undefined);
  const projectGroups = (kind: string) =>
    rows.groups
      .filter(g => g.project_kind === kind)
      .sort(byPosition)
      .map(g => ({
        id: g.id,
        headName: empty(g.head_name),
        projects: rows.projects
          .filter(p => p.group_id === g.id)
          .sort(byPosition)
          .map(p => ({id: p.id, projectName: empty(p.project_name), location: empty(p.location), scope: empty(p.scope)})),
      }));

  const choices = rows.choices.filter(c => Number(c.is_selected) === 1);
  const selected = choices.map(c => masters.option.get(String(c.option_id))).filter((x): x is string => !!x);

  const holding = rows.entities.find(e => e.entity_kind === 'HOLDING');
  const subsidiaries = rows.entities.filter(e => e.entity_kind === 'SUBSIDIARY').sort(byPosition);
  const holdersOf = (id: unknown) => rows.shareholders.filter(s => s.entity_id === id);

  const reviews: Json = {};
  for (const r of [...rows.slik].sort(byPosition)) {
    const key = empty(r.entity_key) || String(r.id);
    reviews[key] = {
      id: key,
      entityName: empty(r.entity_name),
      hasRecord: Number(r.has_record) === 1,
      noRecordRemarks: empty(r.no_record_remarks),
      pefindoTerms: empty(r.pefindo_terms),
      pefindoNotes: empty(r.pefindo_notes),
      lenderExposures: lenderItems(rows.lenders.filter(l => l.slik_review_id === r.id)),
    };
  }

  const signatories = [...rows.signatories].sort(byPosition).map(s => ({
    id: s.id,
    role: empty(s.role_label) || (role(s.role_id) ? `${role(s.role_id)!.name} :` : ''),
    name: empty(s.name),
    position: empty(s.position),
    date: empty(s.signed_date),
  }));
  const namesOf = (code: string) =>
    [...rows.signatories]
      .sort(byPosition)
      .filter(s => role(s.role_id)?.code === code)
      .map(s => empty(s.name))
      .filter(Boolean)
      .join('\n');

  const out: Json = {
    preAnalysisNo: empty(h.pre_analysis_number),
    preAnalysisDate: empty(h.pre_analysis_date),
    customerProjectName: empty(h.customer_project_name),
    taxId: empty(derived.taxId),
    fapNumber: empty(derived.fapNumber),
    leadSource: empty(h.lead_source),
    customerArea: empty(h.customer_area),
    dealerPic: empty(h.dealer_pic),
    lmiPic: empty(h.lmi_pic),
    lfiPic: empty(h.lfi_pic),
    customerPic: empty(h.customer_pic),
    equity: num(h.equity_amount),
    paidUpCapital: num(h.paid_up_capital_amount),
    sourceOfRepayment: empty(h.source_of_repayment),

    projectName: empty(h.project_name),
    projectLocation: empty(h.project_location),
    projectAddress: empty(h.project_address),
    currentProjects: projectGroups('CURRENT'),
    historyProjects: projectGroups('HISTORY'),
    investmentProjectPlans: projectGroups('INVESTMENT_PLAN'),
    customerRole: empty(h.customer_role),
    otherContractors: empty(h.other_contractors),
    projectOwner: empty(h.project_owner),
    projectOwnerMainBusiness: empty(h.project_owner_main_business),
    bowheerInfo: empty(h.bowheer_info),
    projectStatus: h.project_status_id ? (masters.projectStatus.get(String(h.project_status_id)) ?? '') : '',
    projectStatusRemarks: empty(h.project_status_remarks),
    investmentPlan: selected.join(', '),
    investmentPlanSelected: selected,
    investmentPlanRemarks: Object.fromEntries(choices.filter(c => c.remarks).map(c => [masters.option.get(String(c.option_id)) ?? '', String(c.remarks)])),
    financingSchemeRequested: empty(h.financing_scheme_requested),

    uboInfo: [...rows.ubos].sort(byPosition).map(u => ({id: `ubo-${u.row_position}`, name: empty(u.name), dateOfBirth: empty(u.date_of_birth)})),
    companyBackground: empty(h.company_background),
    showUboInformation: Number(h.show_ubo_information) === 1,
    uboInformation: empty(h.ubo_information),
    groupStructure: {
      holding: entityObject(holding, holding ? holdersOf(holding.id) : [], '#1e3a8a'),
      subsidiaries: subsidiaries.map((s, i) => entityObject(s, holdersOf(s.id), BORDERS[i % BORDERS.length])),
    },
    milestones: [...rows.milestones].sort(byPosition).map(m => ({year: empty(m.year), milestone: empty(m.milestone), entity: empty(m.entity), description: empty(m.description)})),
    existingFincoBackup: empty(h.existing_finco_backup),

    equipmentJobFit: empty(h.equipment_job_fit),
    utilizationDuration: empty(h.utilization_duration),
    priorLiugongExperience: empty(h.prior_liugong_experience),
    serviceAgreementFmc: empty(h.service_agreement_fmc),
    unitComposition: [...rows.units].sort(byPosition).map(u => ({kategoriAset: empty(u.asset_category), brand: empty(u.brand), type: empty(u.unit_type), qty: Number(u.qty) || 0})),

    deliveryStatus: empty(h.delivery_status),
    deliveryDate: empty(h.delivery_date),
    qaIlinkComment: empty(h.qa_ilink_comment),
    qaDocumentName: empty(h.qa_document_name),
    qaConclusion: empty(h.qa_conclusion),

    dealerCheck: empty(h.dealer_check),
    topDealerToCustomer: empty(h.top_dealer_to_customer),
    topLmiToDealer: empty(h.top_lmi_to_dealer),
    lmiArCheck: empty(h.lmi_ar_check),
    slikPefindoHighlight: empty(h.slik_pefindo_highlight),
    applicantPefindoCheck: empty(h.applicant_pefindo_check),
    pefindoTerms: empty(h.pefindo_terms),
    pefindoNotes: empty(h.pefindo_notes),
    lenderExposures: lenderItems(rows.lenders.filter(l => !l.slik_review_id)),
    entitySlikReviews: reviews,

    goodProject: Number(h.good_project) === 1,
    goodProjectNote: empty(h.good_project_note),
    goodCustomer: Number(h.good_customer) === 1,
    goodCustomerNote: empty(h.good_customer_note),
    recommendation: h.recommendation_id ? (masters.recommendation.get(String(h.recommendation_id)) ?? '') : '',
    briefNote: empty(h.brief_note),
    suggestions: [...rows.suggestions].sort(byPosition).map(s => empty(s.suggestion)),
    competitionNotes: empty(h.competition_notes),
    competitionTable: [...rows.competitors].sort(byPosition).map(c => ({finco: empty(c.finco), rate: num(c.rate), purpose: empty(c.purpose)})),
    // one field per master role (PROPOSED-BY answers proposedBy): the fields a workflow can require hold the people who sign in that role
    ...Object.fromEntries([...masters.role.values()].map(r => [roleFieldKey(r.code), namesOf(r.code)])),
    signatureDate: empty(h.signature_date),
    signatories,
  };
  return out;
}

/** What a stored form has in it that counts as the user's own text: used to compare a form with its stored version (blank values and key order do not count). */
export function comparable(data: Json): string {
  const prune = (v: unknown): unknown => {
    if (v === undefined || v === null || v === '' || v === false) return undefined;
    if (Array.isArray(v)) {
      const items = v.map(prune).filter(x => x !== undefined);
      return items.length ? items : undefined;
    }
    if (typeof v === 'object') {
      const o: Json = {};
      for (const k of Object.keys(v as object).sort()) {
        const p = prune((v as Json)[k]);
        if (p !== undefined) o[k] = p;
      }
      return Object.keys(o).length ? o : undefined;
    }
    return v;
  };
  return JSON.stringify(prune(data) ?? {});
}
