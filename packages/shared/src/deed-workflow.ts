import {validateInput} from './input-validation';
import {legalDeedFields, stakeholderFields} from './fields';
/**
 * Deed approval states, the values of crm_fap_legal_deeds.approval_status. NOT_STARTED means the deed was never
 * submitted. REJECTED covers a deed rejected by a level, and a deed opened again by the rejection of its stage or group: it is
 * changed and submitted again. An APPROVED deed is locked. Who approves a deed is only ever the approval of its section in the
 * workflow; without one a submitted deed is stored as APPROVED with nobody as decider and reads "Submitted".
 */
export const deedApprovalLabels: Record<string, string> = {
  NOT_STARTED: 'Not submitted',
  IN_APPROVAL: 'In approval',
  APPROVED: 'Approved',
  REJECTED: 'Rejected',
};
export const DEED_EDIT_AUTHORITY = 'CRM_LEGAL_EDIT';
type DeedActor = {
  id?: string;
  name?: string;
  username?: string;
  /** The id of the signed-in user (users table). */
  portalUserId?: number;
  role?: string;
  isAdmin?: boolean;
  authorities?: string[];
};
/** True when the actor holds the authority (from their DB roles). */
const actorCan = (actor: DeedActor | null | undefined, authority: string) => {
  if (!actor) return false;
  const target = authority.toLowerCase();
  return (actor.authorities || []).some(a => String(a).toLowerCase() === target);
};
export class DeedWorkflowError extends Error {
  constructor(
    message: string,
    public status = 422,
  ) {
    super(message);
  }
}
const assert = (ok: unknown, message: string, status = 422) => {
  if (!ok) throw new DeedWorkflowError(message, status);
};
const fields = [
  'id',
  'type',
  'source',
  'createdAt',
  'deedNumber',
  'deedDate',
  'ministerialDecreeNumber',
  'ministerialDecreeDate',
  'documentId',
  'remarks',
  'remarkCategoryId',
  'remarkCategoryIds',
  'categoryRemarks',
  'infoAdded',
  'parties',
  'stakeholders',
];
/**
 * The type a deed is stored with: establishment or amendment (any case). An empty type is the establishment deed for the first deed and
 * an amendment for the others; another type is refused.
 */
export function storedDeedType(type: unknown, index: number): 'establishment' | 'amendment' {
  const t = typeof type === 'string' ? type.trim().toLowerCase() : type === undefined || type === null ? '' : String(type);
  if (!t) return index === 0 ? 'establishment' : 'amendment';
  assert(t === 'establishment' || t === 'amendment', 'The deed type must be Establishment or Amendment.');
  return t as 'establishment' | 'amendment';
}

/** The deeds with the type each one is stored with (storedDeedType), so a check reads what the save stores. */
export const withStoredDeedTypes = (deeds: unknown) =>
  Array.isArray(deeds) ? deeds.map((d, i) => (d && typeof d === 'object' && !Array.isArray(d) ? {...d, type: storedDeedType((d as any).type, i)} : d)) : deeds;

export function deedData(deed: any) {
  return Object.fromEntries(
    fields.filter(key => deed[key] !== undefined).map(key => [key, structuredClone(deed[key])]),
  );
}
export function deedApprovalStatus(deed: any) {
  return deed?.approval?.status || 'NOT_STARTED';
}
/** A deed that waits for its approval: it cannot be changed or deleted. */
export const deedInApproval = (deed: any) => deedApprovalStatus(deed) === 'IN_APPROVAL';
export function publishedDeeds(legal: any) {
  return (legal?.deeds || [])
    .filter((d: any) => deedApprovalStatus(d) === 'APPROVED')
    .map((d: any) => ({...d, approvedAt: d.approval?.decidedAt ?? null}));
}
export function mergeLegal(previous: any, incoming: any) {
  assert(incoming && typeof incoming === 'object' && !Array.isArray(incoming), 'The legal data is not valid.');
  if (incoming.deeds !== undefined) assert(Array.isArray(incoming.deeds), 'The list of deeds must be an array.');
  const prior = Array.isArray(previous?.deeds) ? previous.deeds : [],
    ids = new Set<string>();

  const normDate = (d: any) => {
    if (!d) return null;
    if (d instanceof Date) {
      const y = d.getFullYear();
      const m = String(d.getMonth() + 1).padStart(2, '0');
      const day = String(d.getDate()).padStart(2, '0');
      return `${y}-${m}-${day}`;
    }
    const str = String(d).trim();
    const match = str.match(/^(\d{4}-\d{2}-\d{2})/);
    return match ? match[1] : (str.slice(0, 10) || null);
  };
  const normStr = (s: any) => (s === undefined || s === null ? '' : String(s).trim());
  const normType = (t: any) =>
    String(t || '').trim().toLowerCase() === 'establishment' ? 'establishment' : 'amendment';

  const deeds = (incoming.deeds || []).map((input: any) => {
    assert(input && typeof input === 'object' && !Array.isArray(input), 'Every deed must be an object.');
    assert(input.id && typeof input.id === 'string', 'Every deed must have an ID.');
    assert(!ids.has(input.id), 'Deed IDs must be unique.');
    ids.add(input.id);
    const old = prior.find((d: any) => d.id === input.id),
      data = deedData(input);
    if (!old) return {...data, approval: {status: 'NOT_STARTED', revision: 1}};

    const isOldApproved = deedApprovalStatus(old) === 'APPROVED';
    const isOldInApproval = deedInApproval(old);

    const coreChanged =
      normStr(old.deedNumber) !== normStr(input.deedNumber) ||
      normDate(old.deedDate) !== normDate(input.deedDate) ||
      normType(old.type || old.deed_type) !== normType(input.type || input.deed_type) ||
      normStr(old.ministerialDecreeNumber) !== normStr(input.ministerialDecreeNumber) ||
      normDate(old.ministerialDecreeDate) !== normDate(input.ministerialDecreeDate) ||
      (input.documentId !== undefined && normStr(old.documentId) !== normStr(input.documentId));

    assert(
      !coreChanged || !isOldInApproval,
      'The deed is being reviewed. Wait for the result before changing it.',
      409,
    );
    // An approved deed is locked: it is only opened again when its stage or group is rejected.
    assert(!coreChanged || !isOldApproved, 'The deed is approved and locked.', 409);

    if (isOldApproved && !coreChanged) {
      return {
        ...old,
        approval: old.approval || {status: 'APPROVED', revision: 1},
      };
    }

    const approval = old.approval || {status: 'NOT_STARTED', revision: 1};
    return {
      ...data,
      approval,
    };
  });
  for (const old of prior)
    assert(
      ids.has(old.id) || (!deedInApproval(old) && deedApprovalStatus(old) !== 'APPROVED'),
      'A deed in approval or already approved cannot be deleted. Make a change and submit it again.',
      409,
    );
  // a repeated deed number and an amendment dated before the establishment deed are refused by business rules (Master Data), not here
  return {...incoming, deeds};
}
/**
 * May this deed be submitted in a workflow without an approval for the deeds? Throws with the reason when not: the editor right,
 * a deed that is still open, the same revision the person saw, and complete data. Nothing is approved or rejected here: with an
 * approval in the workflow the deed goes through that approval instead.
 */
export function assertDeedSubmittable(deed: any, actor: DeedActor, revision: number, requiredKeys: string[] = []) {
  assert(deed, 'Deed not found.', 404);
  assert(revision === (deed.approval?.revision || 1), 'The deed has changed. Open it again before continuing.', 409);
  assert(actorCan(actor, DEED_EDIT_AUTHORITY), 'This account is not allowed to submit deeds.', 403);
  assert(['NOT_STARTED', 'REJECTED'].includes(deedApprovalStatus(deed)), 'The deed is already submitted or approved.', 409);
  // which deed fields must be filled is the workflow's rule (Workflow setup): requiredKeys are the mandatory keys of the deed section
  for (const f of legalDeedFields)
    if (requiredKeys.includes(f.key)) assert(String(deed[f.key] || '').trim(), `${f.label} is required before the deed is submitted.`);
  if (deed.type === 'amendment' && requiredKeys.includes('remarkCategoryIds'))
    assert(
      deed.remarkCategoryId || (Array.isArray(deed.remarkCategoryIds) && deed.remarkCategoryIds.length),
      'The category of an amendment deed is required.',
    );
  // how many stakeholders a deed needs is a business rule (Master Data), checked by the caller; the deed type and a stakeholder's name are Workflow mandatory fields
  try {
    validateInput(deedData(deed));
    for (const r of Array.isArray(deed.stakeholders) ? deed.stakeholders : []) validateInput({...r, nationalityType: r.citizenship === 'FOREIGN' ? 'WNA' : 'WNI'});
  } catch (err: any) {
    if (err instanceof DeedWorkflowError) throw err;
    throw new DeedWorkflowError(err?.message || 'The deed data is not valid.', 422);
  }
}

/** Legal takes new deeds until the FAP stage is approved (what was submitted or approved is locked deed by deed). */
export function canEditLegal(actor: any, application: any) {
  if (!actor) return false;
  if (application?.fapStageApproved) return false;
  return actorCan(actor, DEED_EDIT_AUTHORITY);
}

export function saveSingleDeed(previous: any, deedId: string, input: any) {
  assert(input?.id === deedId, 'The deed ID does not match.');
  const data = deedData(input);
  const prior = Array.isArray(previous?.deeds) ? previous.deeds : [];
  const target = mergeLegal({deeds: prior.filter((d: any) => d.id === deedId)}, {deeds: [data]}).deeds[0];
  return {
    ...previous,
    deeds: prior.some((d: any) => d.id === deedId)
      ? prior.map((d: any) => (d.id === deedId ? target : d))
      : [...prior, target],
    selectedDeedId: deedId,
  };
}

export function deedBaseline(legal: any, deed: any) {
  if (!deed || deed.type === 'establishment') return null;

  const toDateStr = (d: any) => String(d?.deedDate || '').slice(0, 10);
  const toMs = (v: any) => {
    if (!v) return 0;
    const ms = v instanceof Date ? v.getTime() : Date.parse(String(v));
    return Number.isNaN(ms) ? 0 : ms;
  };
  const targetDate = toDateStr(deed);
  const targetTime = toMs(deed.approval?.decidedAt || deed.createdAt);

  const isEarlier = (cand: any) => {
    const cDate = toDateStr(cand);
    const cType = cand?.type;
    if (!targetDate) return cType === 'establishment' || (targetTime > 0 && toMs(cand.approval?.decidedAt || cand.createdAt) < targetTime);
    if (!cDate) return cType === 'establishment';
    if (cDate < targetDate) return true;
    if (cDate > targetDate) return false;
    if (cType === 'establishment' && deed.type === 'amendment') return true;
    return targetTime > 0 && toMs(cand.approval?.decidedAt || cand.createdAt) < targetTime;
  };

  const sortPriorDesc = (a: any, b: any) => {
    const da = toDateStr(a),
      db = toDateStr(b);
    if (da !== db) return db.localeCompare(da);
    const ta = a?.type === 'amendment' ? 1 : 0;
    const tb = b?.type === 'amendment' ? 1 : 0;
    if (ta !== tb) return tb - ta;
    return (
      toMs(b.approval?.decidedAt || b.createdAt) - toMs(a.approval?.decidedAt || a.createdAt) ||
      String(b.approval?.decidedAt || b.createdAt || '').localeCompare(String(a.approval?.decidedAt || a.createdAt || ''))
    );
  };

  const candidates = (legal?.deeds || []).filter((d: any) => d.id !== deed.id && isEarlier(d));
  const approvedPrior = candidates
    .filter((d: any) => deedApprovalStatus(d) === 'APPROVED')
    .sort(sortPriorDesc);
  const pool = approvedPrior.length
    ? approvedPrior
    : candidates.filter((d: any) => deedApprovalStatus(d) !== 'REJECTED').sort(sortPriorDesc);

  if (!pool.length) return null;
  const chosen = pool[0];
  return structuredClone(chosen);
}

/** The master form section that holds the deeds (crm_master_form_sections.code): a repeating section whose rows are the deeds, approved one by one. */
export const DEED_SECTION = 'LEGAL-DEEDS-AMENDMENTS';

/** The master form section of the Document Comparison (the signed FAP document against the FAP form), approved as a whole. */
export const COMPARISON_SECTION = 'DOCUMENT-COMPARISON';
/** Code of the Pre-analysis form's Document Comparison approval section (crm_master_form_sections.code). */
export const PA_COMPARISON_SECTION = 'PA-DOCUMENT-COMPARISON';

/**
 * The signed documents that are compared with a form and approved through a section of their own: the FAP (Document Comparison) and the Pre-analysis
 * (Pre-analysis Document Comparison). Code that has to treat both the same loops over this list instead of naming one of them.
 */
export const COMPARISON_PROFILES = [
  {key: 'fap', section: COMPARISON_SECTION, document: 'FAP', screen: 'FAP', label: 'Document Comparison', documentName: 'FAP'},
  {key: 'pa', section: PA_COMPARISON_SECTION, document: 'PREANALYSIS', screen: 'PRE_ANALYSIS', label: 'Pre-analysis Document Comparison', documentName: 'Pre-analysis'},
] as const;
export type ComparisonProfile = (typeof COMPARISON_PROFILES)[number];
export const comparisonProfileOfSection = (section?: string | null): ComparisonProfile | undefined => COMPARISON_PROFILES.find(p => p.section === section);
export const comparisonProfileOfDocument = (document?: string | null): ComparisonProfile | undefined => COMPARISON_PROFILES.find(p => p.document === document);

export type DeedMandatoryField = {key: string; label: string};
export type DeedStakeholderGap = {index: number; name: string; fields: DeedMandatoryField[]};
export type DeedMandatoryGaps = {
  deedMissing: DeedMandatoryField[];
  stakeholderMissing: DeedStakeholderGap[];
};

/** Treats blank strings, whitespace, and UI placeholders ('-' or '00000' for postalCode) as empty. */
export function isStakeholderFieldEmpty(key: string, rawVal: unknown): boolean {
  const s = rawVal === undefined || rawVal === null ? '' : String(rawVal).trim();
  if (!s || s === '-') return true;
  if (key === 'postalCode' && s === '00000') return true;
  return false;
}

/** The deed's own file as a form field (FAP-FORM.LEGAL-DEEDS-AMENDMENTS.DEED-FILE). Its value is the file linked to the deed (documentId). */
export const DEED_FILE_FIELD = {key: 'deedFile', code: 'FAP-FORM.LEGAL-DEEDS-AMENDMENTS.DEED-FILE', label: 'Deed File'} as const;

function isDeedFieldEmpty(key: string, deed: any): boolean {
  if (key === DEED_FILE_FIELD.key) return !(deed?.documentId || deed?.approval?.documentId);
  if (key === 'type') return !['establishment', 'amendment'].includes(String(deed?.type || '').toLowerCase());
  if (key === 'remarkCategoryIds') {
    const ids = Array.isArray(deed?.remarkCategoryIds) ? deed.remarkCategoryIds.filter(Boolean) : [];
    return ids.length === 0 && !String(deed?.remarkCategoryId || '').trim();
  }
  if (key === 'remarks') {
    return !String(deed?.remarks || '')
      .replace(/<[^>]*>/g, '')
      .trim();
  }
  const v = deed?.[key];
  return v === undefined || v === null || String(v).trim() === '';
}

const DEED_FIELD_ORDER: {key: string; label: string}[] = [
  {key: 'type', label: 'Deed Type'},
  ...legalDeedFields.map(f => ({key: f.key, label: f.label})),
  {key: 'remarkCategoryIds', label: 'Remarks Categories'},
  {key: 'remarks', label: 'Remarks'},
  {key: DEED_FILE_FIELD.key, label: DEED_FILE_FIELD.label},
];

/** Evaluates workflow-mandatory Deed (LEGAL-DEEDS-AMENDMENTS) and Stakeholder (SHAREHOLDERS-MANAGEMENT) fields for a single deed. */
export function deedMandatoryGaps(
  deed: any,
  options: {
    deedMandatoryKeys: Iterable<string>;
    stakeholderMandatoryKeys: Iterable<string>;
    deedLabels?: Record<string, string>;
    stakeholderLabels?: Record<string, string>;
  },
): DeedMandatoryGaps {
  const deedKeys = new Set(options.deedMandatoryKeys);
  const shKeys = new Set(options.stakeholderMandatoryKeys);
  const deedMissing: DeedMandatoryField[] = [];
  for (const f of DEED_FIELD_ORDER) {
    if (!deedKeys.has(f.key)) continue;
    if (isDeedFieldEmpty(f.key, deed)) {
      deedMissing.push({key: f.key, label: options.deedLabels?.[f.key] || f.label});
    }
  }

  const stakeholderMissing: DeedStakeholderGap[] = [];
  const people: any[] = Array.isArray(deed?.stakeholders) ? deed.stakeholders : [];
  const activeShFields = stakeholderFields.filter(f => f.required !== false && !f.locked && shKeys.has(f.key));
  for (let i = 0; i < people.length; i++) {
    const s = people[i];
    const missing: DeedMandatoryField[] = [];
    for (const f of activeShFields) {
      if (isStakeholderFieldEmpty(f.key, s?.[f.key])) {
        missing.push({key: f.key, label: options.stakeholderLabels?.[f.key] || f.label});
      }
    }
    if (missing.length) stakeholderMissing.push({index: i, name: stakeholderDisplayName(s, i), fields: missing});
  }
  return {deedMissing, stakeholderMissing};
}

function stakeholderDisplayName(s: any, index: number): string {
  return (
    [s?.firstName, s?.middleName, s?.lastName].map(x => String(x || '').trim()).filter(Boolean).join(' ') ||
    String(s?.name || '').trim() ||
    `Stakeholder ${index + 1}`
  );
}

/**
 * The refusal of a deed whose person stakeholders lack the file of their identity document (KTP, or the passport for ID type Passport / KITAS), '' when
 * none does. A company stakeholder has no such document. An approved deed is locked, so the file must be there before the deed is sent (user decision
 * 2026-12-18). Reads `ktpUrl` / `passportUrl`, the newest file of each kind the legal read gives every stakeholder.
 */
export function deedIdentityFileError(deed: any): string {
  const missing = deedIdentityFileGaps(deed);
  if (!missing.length) return '';
  const no = String(deed?.deedNumber || '').trim();
  return `Cannot request approval / submit${no ? ` Deed ${no}` : ' this deed'}: the identity document file is missing for ${missing.map(g => `${g.name} (${g.document})`).join(', ')}. Upload it in the stakeholder form and save the deed first.`;
}

export type DeedIdentityGap = {index: number; name: string; document: 'KTP' | 'passport'};

/** The person stakeholders of the deed without the file of their identity document (the list behind `deedIdentityFileError`). */
export function deedIdentityFileGaps(deed: any): DeedIdentityGap[] {
  const people: any[] = Array.isArray(deed?.stakeholders) ? deed.stakeholders : [];
  return people.flatMap((s, index) => {
    if (String(s?.stakeholderType || '').toUpperCase() === 'CORPORATE') return [];
    const passport = String(s?.idType || '').toUpperCase() === 'PASSPORT_KITAS';
    if (passport ? s?.passportUrl : s?.ktpUrl) return [];
    return [{index, name: stakeholderDisplayName(s, index), document: passport ? ('passport' as const) : ('KTP' as const)}];
  });
}

/** Formats a clear user-facing error message explaining missing mandatory deed or stakeholder fields. */
export function formatDeedMandatoryError(deed: any, gaps: DeedMandatoryGaps): string {
  const no = String(deed?.deedNumber || '').trim();
  const prefix = `Cannot request approval / submit${no ? ` Deed ${no}` : ' this deed'}:`;
  const parts: string[] = [];
  if (gaps.deedMissing.length) {
    parts.push(`mandatory deed fields are empty (${gaps.deedMissing.map(f => f.label).join(', ')})`);
  }
  if (gaps.stakeholderMissing.length) {
    const shText = gaps.stakeholderMissing
      .map(s => `${s.name}: ${s.fields.map(f => f.label).join(', ')}`)
      .join('; ');
    parts.push(`mandatory stakeholder fields are empty (${shText})`);
  }
  if (!parts.length) return '';
  return `${prefix} ${parts.join(' and ')}. Fill all mandatory fields first.`;
}
