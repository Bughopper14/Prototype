import {PA_DOCUMENT} from '../constants';
import {type CompareScope, customerFields, DEED_FILE_FIELD, deedOfScope, DEED_SECTION, paColumnValue, paListColumn, FORM_SECTION, fieldKeyOfCode, fieldPartOfCode, picFields, profileFields, resolveFinancingMethodGroup, screenOfForm, termsColumnHas, COMPARISON_SECTION, PA_COMPARISON_SECTION} from '@liugong/shared';

/**
 * Mandatory-field check for every section of the FAP form, driven by the workflow's rules
 * (crm_workflow_stage_fields). Pure functions over the application detail.
 *
 * Each section knows where its data lives in the detail (a single object, or a list of items) and how a catalog
 * field key maps to a value. A key that no section can read is "not enforceable"; the Workflow setup page shows it
 * disabled instead of pretending to check it.
 */
/**
 * One required field of a workflow stage, as the master form tables describe it: the form, the section (by its code, never by its name), the field code and
 * whether the master marks it enforceable (crm_master_form_fields.is_enforceable).
 */
export type FieldRule = {stageCode: string; formCode: string; sectionCode: string; section: string; code: string; fieldLabel: string; enforceable: boolean};
export type Gap = {target: 'FAP_FORM' | 'PRE_ANALYSIS' | 'LEGAL' | 'DOCUMENTS'; label: string; detail?: string};

/** `group`: entries of one group are added up together by the total rules (the stakeholders of one deed). */
/** One value of a field. `id`: the row's own id (a deed), `group`: the id of the row it belongs to (the deed of a stakeholder). */
export type Entry = {item: string | null; value: unknown; group?: string; id?: string};
/** A row other rows belong to (a deed and its stakeholders): its id and its name for messages. */
export type Group = {id: string; item: string};
type Section = {
  /** Where the screen should send the user. */
  target: Gap['target'];
  /** Optional: the keys this reader knows how to read. Without it every enforceable key of the section is read by its key. */
  has?: (key: string) => boolean;
  /** One entry per item (a single entry for single-object sections); no entries when the list is empty. */
  read: (detail: any, key: string, code: string) => Entry[];
  /** Keys whose "empty" means false rather than blank. */
  booleanKeys?: Set<string>;
  /** The same, decided by a rule instead of a list. */
  isBoolean?: (key: string, code: string) => boolean;
  /** For a section of repeating rows: true when there is no row at all (the section then needs at least one row). */
  noRows?: (detail: any) => boolean;
  /** Keys of the section that are one value of the application (read from the detail itself), not one per row. */
  appKeys?: Set<string>;
  /** The rows the entries belong to, also those without an entry yet (every deed, for the stakeholders). */
  groups?: (detail: any) => Group[];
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
  group?: (item: any) => string,
  id?: (item: any) => string,
): Section => ({
  target,
  read: (d, key) => items(d).map((it, i) => ({item: name(it, i), value: get(it, rename(key)), group: group?.(it), id: id?.(it)})),
  noRows: d => items(d).length === 0,
});

/** The id a deed is known by in the checks (its id, else its number). */
const deedIdOf = (deed: any) => String(deed.id ?? deed.deedNumber ?? '');
const deedName = (deed: any, i: number) => `deed ${deed.deedNumber || i + 1}`;
const stakeholdersOf = (d: any): any[] =>
  (d.legal?.deeds || []).flatMap((deed: any) => (deed.stakeholders || []).map((s: any) => ({...s, __deed: deed.deedNumber, __deedId: deedIdOf(deed)})));

/** The financing proposal (financingProposal of the detail): one section per card of the screen. */
const proposalOf = (d: any) => d.financingProposal || {};
const proposalGroup = (group: string): Section => ({target: 'FAP_FORM', read: (d, key) => [{item: null, value: proposalOf(d)[group]?.[key]}]});
/**
 * Terms & Conditions: only the terms of the financing method chosen on the form are checked (the other methods are not on screen), and only
 * the fields that method has (Down Payment is Installment Financing only, Security Deposit is not there).
 */
const TERMS: Section = {
  target: 'FAP_FORM',
  read: (d, key) => {
    const fp = proposalOf(d);
    const group = resolveFinancingMethodGroup(fp.facilityProposed?.financingMethod || d.proposal?.financingMethod || '');
    return group && termsColumnHas(group, key) ? [{item: null, value: fp[group]?.[key]}] : [];
  },
};
/** Document Requirements: a tick per master document item, saved under the document code (the field's own part of its code). */
const DOCUMENTS: Section = {
  target: 'FAP_FORM',
  read: (d, _key, code) => [{item: null, value: !!proposalOf(d).documentRequirements?.[fieldPartOfCode(code)]}],
  isBoolean: () => true,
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
  [FORM_SECTION.FAP_SEGMENTATION]: {...list(d => d.projects || [], (_, i) => `project ${i + 1}`), appKeys: new Set(['industrySegment', 'businessRole'])},
  [FORM_SECTION.FAP_BANKS]: {...list(d => d.bankReferences || [], (_, i) => `bank ${i + 1}`), appKeys: new Set(['referenceComments'])},
  [FORM_SECTION.FAP_FACILITY]: proposalGroup('facilityProposed'),
  [FORM_SECTION.FAP_TERMS]: TERMS,
  [FORM_SECTION.FAP_REALIZATION]: proposalGroup('realizationPlan'),
  [FORM_SECTION.FAP_NOTES]: {target: 'FAP_FORM', read: (d, key) => [{item: null, value: proposalOf(d)[key]}]},
  [FORM_SECTION.FAP_DOCUMENTS]: DOCUMENTS,
  [FORM_SECTION.FAP_FINANCIAL]: {
    ...list(d => d.financialStatements || [], (it, i) => `statement ${it.fiscalYear ?? i + 1}`),
    appKeys: new Set(['financialAudited']),
    booleanKeys: new Set(['financialAudited']),
  },
  // the deed file is the file linked to the deed
  [DEED_SECTION]: list(d => d.legal?.deeds || [], deedName, k => (k === DEED_FILE_FIELD.key ? 'documentId' : k), 'LEGAL', undefined, deedIdOf),
  'SHAREHOLDERS-MANAGEMENT': {
    ...list(stakeholdersOf, (it, i) => `${it.firstName || it.name || `stakeholder ${i + 1}`} (deed ${it.__deed || '-'})`, undefined, 'LEGAL', it => String(it.__deedId ?? '')),
    groups: d => (d.legal?.deeds || []).map((deed: any, i: number) => ({id: deedIdOf(deed), item: deedName(deed, i)})),
    // "Minimum items" of this section is per deed: every deed needs that many stakeholders.
  },
};
// A stakeholder without an ID type has the one that goes with the citizenship (the editor does the same), so rules that depend on the ID type can read it.
{
  const base = SECTIONS['SHAREHOLDERS-MANAGEMENT'].read;
  SECTIONS['SHAREHOLDERS-MANAGEMENT'].read = (d, key, code) => {
    const entries = base(d, key, code);
    if (key !== 'idType') return entries;
    const people = stakeholdersOf(d);
    return entries.map((e, i) => ({...e, value: e.value || (people[i]?.citizenship === 'FOREIGN' ? 'PASSPORT_KITAS' : 'KTP_NPWP')}));
  };
}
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
  read: (d, key, code) => {
    const pa = d.preAnalysis || {};
    // a column of a list (UBO name, milestone year ...): one entry per row, empty when the list has no row
    const col = paListColumn(code);
    if (col)
      return col.rows(pa).map(({item, row, group}) => {
        const v = paColumnValue(col, row);
        // a qty of 0 is the blank cell of the screen
        return {item, group, value: blankDeep(v) ? '' : v};
      });
    let v = pa[key];
    if (key === 'investmentPlan') {
      v = Array.isArray(pa.investmentPlanSelected) && pa.investmentPlanSelected.length ? pa.investmentPlanSelected : pa.investmentPlan;
    } else if (key === 'qaIlinkComment') {
      // an upload: filled by the stored file, not by the file name the form shows
      v = pa.qaDocumentPath;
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
const sectionFor = (r: Pick<FieldRule, 'sectionCode' | 'formCode'> & {code?: string}): Section | undefined =>
  SECTIONS[r.sectionCode] ??
  (r.code ? SECTIONS[r.code.split('.')[1]] : undefined) ??
  (screenOfForm(r.formCode) === 'PRE_ANALYSIS' ? PRE_ANALYSIS : undefined);

/**
 * The values of one form field in the detail, one entry per row for a section of repeating rows, with the screen the section is on.
 * null when no section reader can read the field (the business rule check then skips it).
 */
export function readFieldValues(
  detail: any,
  field: {formCode: string; sectionCode: string; code: string},
): {target: Gap['target']; entries: Entry[]; groups?: Group[]} | null {
  const section = sectionFor(field);
  const key = fieldKeyOfCode(field.code);
  if (!section || (section.has && !section.has(key))) return null;
  const own = section.appKeys?.has(key);
  const entries = own ? [{item: null, value: get(detail, key)}] : section.read(detail, key, field.code);
  return {target: section.target, entries, ...(!own && section.groups ? {groups: section.groups(detail)} : {})};
}

/**
 * The value of a deed field in the deed a rule compares with (compareScope: the establishment deed or the first amendment deed).
 * undefined when there is no such deed or the field is not a deed field.
 */
export function readScopedDeedValue(detail: any, field: {formCode: string; sectionCode: string; code: string}, scope: CompareScope): unknown {
  if (field.sectionCode !== DEED_SECTION) return undefined;
  const deed = deedOfScope(detail.legal?.deeds || [], scope);
  return deed ? get(deed, fieldKeyOfCode(field.code)) : undefined;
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
    const key = fieldKeyOfCode(r.code);
    // The master decides what is enforceable (is_enforceable); a reader that lists its keys can still refuse one it cannot read.
    if (!section || !r.enforceable || (section.has && !section.has(key))) continue;
    const bucket = section.target === 'LEGAL' ? counts.legal : section.target === 'DOCUMENTS' ? counts.documents : counts.form;
    // A value of the application itself (not of a row) is read from the detail, whether or not the section has rows.
    const appLevel = !!section.appKeys?.has(key);
    // A required field on a section of repeating rows means the section needs at least one row (one gap per section, not per field).
    if (!appLevel && section.noRows?.(detail)) {
      bucket.total += 1;
      if (!noRows.has(r.sectionCode)) {
        noRows.add(r.sectionCode);
        gaps.push({target: section.target, label: `At least one entry in ${r.section}`, detail: stageName(r.stageCode)});
      }
      continue;
    }
    const entries = appLevel ? [{item: null, value: get(detail, key)}] : section.read(detail, key, r.code);
    if (!entries.length) continue;
    const boolean = (section.booleanKeys?.has(key) ?? false) || (section.isBoolean?.(key, r.code) ?? false);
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
