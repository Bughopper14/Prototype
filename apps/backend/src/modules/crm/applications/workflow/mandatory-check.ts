import {PA_DOCUMENT} from '../constants';
import {customerFields, DEED_SECTION, FORM_SECTION, picFields, profileFields, resolveFinancingMethodGroup, screenOfForm, COMPARISON_SECTION, PA_COMPARISON_SECTION} from '@liugong/shared';

/**
 * Mandatory-field check for every section of the FAP form, driven by the workflow's rules
 * (crm_workflow_stage_fields). Pure functions over the application detail.
 *
 * Each section knows where its data lives in the detail (a single object, or a list of items) and how a catalog
 * field key maps to a value. A key that no section can read is "not enforceable"; the Workflow setup page shows it
 * disabled instead of pretending to check it.
 */
/**
 * One required field of a workflow stage, as the master form tables describe it: the form, the section (by its code, never by its name), the field key and
 * whether the master marks it enforceable (crm_master_form_fields.is_enforceable).
 */
export type FieldRule = {stageCode: string; formCode: string; sectionCode: string; section: string; fieldKey: string; fieldLabel: string; enforceable: boolean};
export type Gap = {target: 'FAP_FORM' | 'PRE_ANALYSIS' | 'LEGAL' | 'DOCUMENTS'; label: string; detail?: string};

export type Entry = {item: string | null; value: unknown};
type Section = {
  /** Where the screen should send the user. */
  target: Gap['target'];
  /** Optional: the keys this reader knows how to read. Without it every enforceable key of the section is read by its key. */
  has?: (key: string) => boolean;
  /** One entry per item (a single entry for single-object sections); no entries when the list is empty. */
  read: (detail: any, key: string) => Entry[];
  /** Keys whose "empty" means false rather than blank. */
  booleanKeys?: Set<string>;
  /** The same, decided by a rule instead of a list. */
  isBoolean?: (key: string) => boolean;
  /** For a section of repeating rows: true when there is no row at all (the section then needs at least one row). */
  noRows?: (detail: any) => boolean;
  /** Keys of the section that are one value of the application (read from the detail itself), not one per row. */
  appKeys?: Set<string>;
};

const ownKeys = new Set([...customerFields, ...profileFields, ...picFields].map(f => f.key).concat('customerCategory'));
const get = (obj: any, path: string) => path.split('.').reduce((o, k) => (o == null ? undefined : o[k]), obj);

/** Single-object sections on the company / profile / contact record. */
const own = (contact = false): Section => ({
  target: 'FAP_FORM',
  has: key => ownKeys.has(key),
  read: (d, key) => {
    const sources = contact ? [d.pic || {}] : [d.customer || {}, d];
    return [{item: null, value: sources.map((s: any) => s[key]).find(v => v !== undefined && v !== null && String(v).trim() !== '')}];
  },
});

/** A list read from the detail: every item is checked. */
const list = (
  items: (d: any) => any[],
  name: (item: any, i: number) => string,
  rename: (k: string) => string = k => k,
  target: Gap['target'] = 'FAP_FORM',
): Section => ({
  target,
  read: (d, key) => items(d).map((it, i) => ({item: name(it, i), value: get(it, rename(key))})),
  noRows: d => items(d).length === 0,
});

const stakeholdersOf = (d: any): any[] =>
  (d.legal?.deeds || []).flatMap((deed: any) => (deed.stakeholders || []).map((s: any) => ({...s, __deed: deed.deedNumber})));

/** Financing proposal: facility, the three terms columns, realization plan, notes and document requirements. */
const TERMS: Record<string, [string, Record<string, string>]> = {
  fl: ['termsFinancialLease', {Investment: 'workingCapitalInvestment', Currency: 'currency', Deposit: 'securityDeposit', Rate: 'interestRate', Tenor: 'tenor', Payment: 'paymentMethod'}],
  slb: ['termsSaleAndLeaseBack', {Purpose: 'workingCapitalInvestment', Currency: 'currency', Deposit: 'securityDeposit', Rate: 'interestRate', Tenor: 'tenor', Payment: 'paymentMethod'}],
  if: ['termsInstallmentFinancing', {Purpose: 'workingCapitalInvestment', Currency: 'currency', DownPayment: 'downPayment', Rate: 'interestRate', Tenor: 'tenor', Payment: 'paymentMethod'}],
};
const FACILITY: Record<string, string> = {
  financingMethod: 'facilityProposed.financingMethod',
  currencyChoice: 'facilityProposed.currencyChoice',
  financingValueProp: 'facilityProposed.financingValue',
  applicationSource: 'facilityProposed.applicationSource',
  propAssetLgHe: 'realizationPlan.lgHe',
  propAssetLgTruck: 'realizationPlan.lgTruck',
  propAssetNlgHe: 'realizationPlan.nlgHe',
  propAssetNlgTruck: 'realizationPlan.nlgTruck',
  proposalNotes: 'notes',
};
/** The terms column and field a catalog key stands for, or null. */
function termsPath(key: string): string | null {
  for (const [prefix, [column, fields]] of Object.entries(TERMS)) {
    if (!key.startsWith(prefix)) continue;
    const field = fields[key.slice(prefix.length)];
    if (field) return `${column}.${field}`;
  }
  return null;
}
/** Every other key of the Financing Proposal section is a document requirement (its key is the code of the master document item): a tick stored in documentRequirements. */
const isDocRequirement = (key: string) => !(key in FACILITY) && termsPath(key) === null;
const proposalPath = (key: string) => FACILITY[key] ?? termsPath(key) ?? `documentRequirements.${key}`;

const PROPOSAL: Section = {
  target: 'FAP_FORM',
  read: (d, key) => {
    const path = proposalPath(key)!;
    const fp = d.financingProposal || {};
    // Only check the terms column of the financing method chosen on the form (unselected methods are hidden on screen).
    const column = path.split('.')[0];
    if (path.startsWith('terms')) {
      const activeMethod = fp.facilityProposed?.financingMethod || d.proposal?.financingMethod || '';
      const activeGroup = resolveFinancingMethodGroup(activeMethod);
      if (!activeGroup || column !== activeGroup) return [];
    }
    return [{item: null, value: isDocRequirement(key) ? !!get(fp, path) : get(fp, path)}];
  },
  isBoolean: isDocRequirement,
};

const SECTIONS: Record<string, Section> = {
  // The signed FAP file uploaded in Document Comparison (it is the FAP document of the checklist). Whether it must also be approved is checked
  // with the mandatory documents, when the stage is decided.
  [COMPARISON_SECTION]: {
    target: 'DOCUMENTS',
    has: key => key === 'signedFapDocument',
    read: d => [{item: null, value: (d.documentChecks || []).find((x: any) => x.documentCode === 'FAP')?.files ?? []}],
  },
  // The signed Pre-analysis file uploaded in Pre-analysis Document Comparison (it is the PREANALYSIS document of the checklist).
  [PA_COMPARISON_SECTION]: {
    target: 'DOCUMENTS',
    has: key => key === 'signedPreAnalysisDocument',
    read: d => [{item: null, value: (d.documentChecks || []).find((x: any) => x.documentCode === PA_DOCUMENT)?.files ?? []}],
  },
  'DEBTOR-IDENTITY-CLASSIFICATION': own(),
  'REGISTRATION-OFFICE-COMPANY-DOMICILE': own(),
  'BUSINESS-PROFILE-DEED-LEGALITY': own(),
  'PRIMARY-CONTACT-PERSON-IN-CHARGE-PIC': own(true),
  'PURPOSE-OF-FINANCING-FIXED-ASSETS': {
    ...own(),
    has: key => ownKeys.has(key) || key === 'financingPurposeDetail',
  },
  // Segmentation and main business are two choices of the application itself, shown in the same section as the project rows.
  [FORM_SECTION.SEGMENTATION]: {...list(d => d.projects || [], (_, i) => `proyek ${i + 1}`), appKeys: new Set(['industrySegment', 'businessRole'])},
  [FORM_SECTION.BANKS]: {...list(d => d.bankReferences || [], (_, i) => `bank ${i + 1}`), appKeys: new Set(['referenceComments'])},
  'FINANCING-PROPOSAL': PROPOSAL,
  [FORM_SECTION.FINANCIAL]: {
    ...list(d => d.financialStatements || [], (it, i) => `statement ${it.fiscalYear ?? i + 1}`),
    appKeys: new Set(['financialAudited']),
    booleanKeys: new Set(['financialAudited']),
  },
  [DEED_SECTION]: list(
    d => d.legal?.deeds || [],
    (it, i) => `deed ${it.deedNumber || i + 1}`,
    undefined,
    'LEGAL',
  ),
  'SHAREHOLDERS-MANAGEMENT': {
    ...list(stakeholdersOf, (it, i) => `${it.firstName || it.name || `stakeholder ${i + 1}`} (deed ${it.__deed || '-'})`, undefined, 'LEGAL'),
    // "Minimum items" of this section is per deed: every deed needs that many stakeholders.
  },
};
// The section's own financingPurposeDetail field lives on the detail.
SECTIONS['PURPOSE-OF-FINANCING-FIXED-ASSETS'].read = (d, key) => [
  {item: null, value: key === 'financingPurposeDetail' ? d.financingPurposeDetail : [d.customer || {}, d].map((s: any) => s[key]).find(v => v !== undefined && v !== null && String(v).trim() !== '')},
];

/** A list or group the user never typed into (the form always shows one empty row) holds only empty text: it counts as empty. */
const blankDeep = (v: unknown): boolean =>
  Array.isArray(v)
    ? v.every(blankDeep)
    : v && typeof v === 'object'
      ? Object.entries(v as Record<string, unknown>)
          .filter(([k]) => k !== 'id')
          .every(([, val]) => blankDeep(val))
      : typeof v === 'string'
        ? v.replace(/<[^>]*>/g, '').trim() === ''
        : typeof v === 'number'
          ? v === 0
          : v === undefined || v === null;

/** The Pre-Analysis form is one JSON document of the application (detail.preAnalysis); its fields are read by their key. "Auto (generated on save)" is not a value. */
const PRE_ANALYSIS: Section = {
  target: 'PRE_ANALYSIS',
  read: (d, key) => {
    const pa = d.preAnalysis || {};
    let v = pa[key];
    if (key === 'investmentPlan') {
      v = Array.isArray(pa.investmentPlanSelected) && pa.investmentPlanSelected.length ? pa.investmentPlanSelected : pa.investmentPlan;
    } else if (key === 'applicantPefindoCheck') {
      const reviews = pa.entitySlikReviews && typeof pa.entitySlikReviews === 'object' ? Object.values(pa.entitySlikReviews) : [];
      const hasSlikData = reviews.some(
        (r: any) =>
          (r?.hasRecord && (!blankDeep(r.lenderExposures) || !blankDeep(r.pefindoNotes) || !blankDeep(r.pefindoTerms))) ||
          (!r?.hasRecord && !blankDeep(r?.noRecordRemarks)),
      );
      v = pa.applicantPefindoCheck || (hasSlikData ? 'filled' : pa.pefindoNotes || pa.lenderExposures);
    }
    return [{item: null, value: typeof v === 'string' && v.includes('Auto') ? '' : blankDeep(v) ? '' : v}];
  },
};

/** The reader of a section: by the section code, and for a form that has no reader of its own the reader of its screen (so a new Pre-Analysis section needs no code). */
const sectionFor = (r: Pick<FieldRule, 'sectionCode' | 'formCode'>): Section | undefined => SECTIONS[r.sectionCode] ?? (screenOfForm(r.formCode) === 'PRE_ANALYSIS' ? PRE_ANALYSIS : undefined);

/**
 * The values of one form field in the detail, one entry per row for a section of repeating rows, with the screen the section is on.
 * null when no section reader can read the field (the business rule check then skips it).
 */
export function readFieldValues(
  detail: any,
  field: {formCode: string; sectionCode: string; fieldKey: string},
): {target: Gap['target']; entries: Entry[]} | null {
  const section = sectionFor(field);
  if (!section || (section.has && !section.has(field.fieldKey))) return null;
  const entries = section.appKeys?.has(field.fieldKey) ? [{item: null, value: get(detail, field.fieldKey)}] : section.read(detail, field.fieldKey);
  return {target: section.target, entries};
}

export type MandatoryBucketCounts = {total: number; completed: number};

export type MandatoryEvaluation = {
  gaps: Gap[];
  counts: {
    form: MandatoryBucketCounts;
    legal: MandatoryBucketCounts;
    documents: MandatoryBucketCounts;
  };
};

const isEmpty = (v: unknown, boolean: boolean) =>
  boolean ? !v : v === undefined || v === null || (Array.isArray(v) ? v.length === 0 : String(v).trim() === '');

/**
 * Evaluates all enforceable mandatory field rules of a workflow and returns both the missing gaps and per-target
 * completion counts (`form`, `legal`, `documents`) so progress bars stay aligned with the exact check rules.
 */
export function evaluateMandatoryRules(detail: any, rules: FieldRule[], stageName: (code: string) => string | undefined): MandatoryEvaluation {
  const gaps: Gap[] = [];
  const counts = {
    form: {total: 0, completed: 0},
    legal: {total: 0, completed: 0},
    documents: {total: 0, completed: 0},
  };
  const noRows = new Set<string>();
  for (const r of rules) {
    const section = sectionFor(r);
    // The master decides what is enforceable (is_enforceable); a reader that lists its keys can still refuse one it cannot read.
    if (!section || !r.enforceable || (section.has && !section.has(r.fieldKey))) continue;
    const bucket = section.target === 'LEGAL' ? counts.legal : section.target === 'DOCUMENTS' ? counts.documents : counts.form;
    // A value of the application itself (not of a row) is read from the detail, whether or not the section has rows.
    const appLevel = !!section.appKeys?.has(r.fieldKey);
    // A required field on a section of repeating rows means the section needs at least one row (one gap per section, not per field).
    if (!appLevel && section.noRows?.(detail)) {
      bucket.total += 1;
      if (!noRows.has(r.sectionCode)) {
        noRows.add(r.sectionCode);
        gaps.push({target: section.target, label: `At least one entry in ${r.section}`, detail: stageName(r.stageCode)});
      }
      continue;
    }
    const entries = appLevel ? [{item: null, value: get(detail, r.fieldKey)}] : section.read(detail, r.fieldKey);
    if (!entries.length) continue;
    const boolean = (section.booleanKeys?.has(r.fieldKey) ?? false) || (section.isBoolean?.(r.fieldKey) ?? false);
    const missing = entries.filter(e => isEmpty(e.value, boolean));
    bucket.total += 1;
    bucket.completed += (entries.length - missing.length) / entries.length;
    if (!missing.length) continue;
    const items = missing.map(e => e.item).filter(Boolean);
    gaps.push({
      target: section.target,
      label: r.fieldLabel,
      detail: [r.section, items.length ? items.join(', ') : null, stageName(r.stageCode)].filter(Boolean).join(', '),
    });
  }
  return {gaps, counts};
}

/**
 * What is missing for the mandatory field rules of a workflow. `detail` is the application detail
 * (customer, profile, pic, projects, bankReferences, financingProposal, proposal.units, financialStatements, legal).
 */
export function mandatoryGaps(detail: any, rules: FieldRule[], stageName: (code: string) => string | undefined): Gap[] {
  return evaluateMandatoryRules(detail, rules, stageName).gaps;
}
