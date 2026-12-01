import {validateInput} from './input-validation';
/**
 * Deed approval states, the values of crm_fap_legal_deeds.approval_status. NOT_STARTED means the deed was never
 * submitted. REJECTED covers a deed rejected by a level or returned with remarks, and a deed opened again by the rejection of its
 * group: it is changed and submitted again. An APPROVED deed is locked.
 */
export const deedApprovalLabels: Record<string, string> = {
  NOT_STARTED: 'Draft',
  IN_APPROVAL: 'Pending Legal Approval',
  APPROVED: 'Approved',
  REJECTED: 'Rejected',
};
/** The authority that edits deeds (managed in user management, stored in the DB). */
/**
 * RETIRED: the authority CRM_DEED_APPROVE no longer exists (a deed is approved by the approval of its section in the workflow). The name is kept only
 * because modules/users/users.repository.ts (another developer's) still imports it; nothing in the CRM uses it.
 */
export const DEED_APPROVE_AUTHORITY = 'CRM_DEED_APPROVE';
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
const isAdminActor = (actor: DeedActor | null | undefined) =>
  Boolean(actor?.isAdmin || actor?.role === 'ADMIN');
/** True when the actor holds the authority (from the DB roles); administrators hold every authority. */
export const actorCan = (actor: DeedActor | null | undefined, authority: string) => {
  if (!actor) return false;
  if (isAdminActor(actor)) return true;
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
  'remarks',
  'remarkCategoryId',
  'remarkCategoryIds',
  'categoryRemarks',
  'infoAdded',
  'parties',
  'stakeholders',
];
export function deedData(deed: any) {
  return Object.fromEntries(
    fields.filter(key => deed[key] !== undefined).map(key => [key, structuredClone(deed[key])]),
  );
}
export function deedApprovalStatus(deed: any) {
  return deed?.approval?.status || 'NOT_STARTED';
}
export function deedApprovalLabel(deed: any) {
  const status = deedApprovalStatus(deed);
  return deedApprovalLabels[status] || status;
}
/** A deed that waits for its approval: it cannot be changed or deleted. */
export const deedInApproval = (deed: any) => deedApprovalStatus(deed) === 'IN_APPROVAL';
export function publishedDeeds(legal: any) {
  return (legal?.deeds || [])
    .filter((d: any) => d.approvedSnapshot)
    .map((d: any) => ({...d.approvedSnapshot, id: d.id, approvedAt: d.approvedAt}));
}
export function mergeLegal(previous: any, incoming: any) {
  assert(incoming && typeof incoming === 'object' && !Array.isArray(incoming), 'Format data legal tidak valid.');
  if (incoming.deeds !== undefined) assert(Array.isArray(incoming.deeds), 'Daftar akta harus berupa array.');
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
    assert(input && typeof input === 'object' && !Array.isArray(input), 'Setiap item akta harus berupa objek.');
    assert(input.id && typeof input.id === 'string', 'Setiap akta wajib memiliki ID.');
    assert(!ids.has(input.id), 'ID akta tidak boleh duplikat.');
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
      normDate(old.ministerialDecreeDate) !== normDate(input.ministerialDecreeDate);

    assert(
      !coreChanged || !isOldInApproval,
      'Akta sedang diperiksa. Tunggu hasil pemeriksaan sebelum mengubah data.',
      409,
    );
    // An approved deed is locked: it is only opened again when its stage or group is rejected.
    assert(!coreChanged || !isOldApproved, 'Akta sudah disetujui dan terkunci.', 409);

    if (isOldApproved && !coreChanged) {
      return {
        ...old,
        approval: old.approval || {status: 'APPROVED', revision: 1},
        ...(old.approvedSnapshot ? {approvedSnapshot: old.approvedSnapshot, approvedAt: old.approvedAt} : {}),
      };
    }

    const approval = old.approval || {status: 'NOT_STARTED', revision: 1};
    return {
      ...data,
      approval,
      ...(old.approvedSnapshot ? {approvedSnapshot: old.approvedSnapshot, approvedAt: old.approvedAt} : {}),
    };
  });
  for (const old of prior)
    assert(
      ids.has(old.id) || (!deedInApproval(old) && !old.approvedSnapshot),
      'Akta dalam proses approval atau sudah disetujui tidak boleh dihapus. Buat perubahan dan ajukan ulang.',
      409,
    );
  // one number, one deed: the form says so, and the server too (two open tabs must not store the same deed twice)
  const seen = new Set<string>();
  for (const d of deeds) {
    const no = String(d.deedNumber ?? '').trim().toLowerCase();
    if (!no) continue;
    assert(!seen.has(no), `Nomor akta ${String(d.deedNumber).trim()} sudah dipakai oleh akta lain di aplikasi ini.`, 422);
    seen.add(no);
  }
  const est = deeds.find((d: any) => d.type === 'establishment');
  if (est?.deedDate) {
    const estDate = normDate(est.deedDate);
    if (estDate) {
      for (const d of deeds) {
        if (d.type === 'amendment' && d.deedDate) {
          const amdDate = normDate(d.deedDate);
          if (amdDate) {
            assert(
              amdDate >= estDate,
              `Tanggal akta perubahan (${d.deedDate}) tidak boleh sebelum tanggal akta pendirian (${est.deedDate}).`,
            );
          }
        }
      }
    }
  }
  return {...incoming, deeds};
}
/**
 * One approval action on a deed: SUBMIT (NOT_STARTED or REJECTED → IN_APPROVAL), APPROVE (IN_APPROVAL → APPROVED, by
 * someone other than the submitter), REJECT or REMARKS (IN_APPROVAL → REJECTED, with the reason). Returns the deed with
 * its new approval; the caller stores it.
 */
export function deedTransition(
  deed: any,
  action: string,
  actor: DeedActor & {id: string; name: string; role: string},
  options: {revision: number; comments?: string},
  now = new Date(),
) {
  assert(deed, 'Akta tidak ditemukan.', 404);
  assert(
    options.revision === (deed.approval?.revision || 1),
    'Akta telah berubah. Buka ulang sebelum melanjutkan.',
    409,
  );
  const status = deedApprovalStatus(deed),
    comments = String(options.comments || '').trim(),
    date = now.toISOString();
  assert(comments.length <= 10000, 'Catatan maksimal 10.000 karakter.');
  const approval: any = {...deed.approval};
  if (action === 'SUBMIT') {
    assert(actorCan(actor, DEED_EDIT_AUTHORITY), 'Akun ini tidak memiliki hak untuk mengajukan akta.', 403);
    assert(['NOT_STARTED', 'REJECTED'].includes(status), 'Akta sudah diajukan atau disetujui.', 409);
    for (const key of ['deedNumber', 'deedDate', 'ministerialDecreeNumber', 'ministerialDecreeDate'])
      assert(String(deed[key] || '').trim(), `${key} wajib diisi sebelum mengajukan akta.`);
    assert(['establishment', 'amendment'].includes(deed.type), 'Pilih jenis akta.');
    if (deed.type === 'amendment')
      assert(
        deed.remarkCategoryId || (Array.isArray(deed.remarkCategoryIds) && deed.remarkCategoryIds.length),
        'Kategori akta perubahan wajib dipilih.',
      );
    assert(
      Array.isArray(deed.stakeholders) && deed.stakeholders.length,
      'Tambahkan stakeholder/shareholder sebelum mengajukan akta.',
    );
    try {
      validateInput(deedData(deed), now, false);
      for (const r of deed.stakeholders) {
        validateInput({...r, nationalityType: r.citizenship === 'FOREIGN' ? 'WNA' : 'WNI'}, now);
        assert(
          [r.firstName, r.lastName, r.name].some(x => String(x || '').trim()),
          'Nama stakeholder wajib diisi.',
        );
        // which other stakeholder fields are mandatory is the workflow's rule (Workflow setup), not a rule of this file
      }
    } catch (err: any) {
      if (err instanceof DeedWorkflowError) throw err;
      throw new DeedWorkflowError(err?.message || 'Data akta tidak valid.', 422);
    }
    Object.assign(approval, {status: 'IN_APPROVAL', remarks: null, submittedBy: actor.name || actor.username, submittedById: actor.portalUserId ?? null, submittedAt: date});
  } else if (action === 'APPROVE') {
    assert(
      isAdminActor(actor) ||
        actorCan(actor, 'CRM_DEED-REVIEW_LEGAL_APPROVE') ||
        actorCan(actor, 'CRM_LEGAL_EDIT') ||
        actorCan(actor, 'CRM_DEED-REVIEW_BP_APPROVE') ||
        actorCan(actor, 'CRM_DEED-REVIEW_BS_APPROVE'),
      'Akun ini tidak memiliki hak untuk menyetujui akta.',
      403,
    );
    assert(status === 'IN_APPROVAL', 'Akta belum diajukan untuk approval.', 409);
    if (!isAdminActor(actor))
      assert(Number(approval.submittedById) !== Number(actor.portalUserId), 'Pengaju dan approver harus berbeda.', 403);
    Object.assign(approval, {status: 'APPROVED', remarks: comments || null, decidedBy: actor.name || actor.username, decidedAt: date});
  } else if (action === 'REJECT' || action === 'REMARKS') {
    assert(
      (isAdminActor(actor) ||
        actorCan(actor, 'CRM_DEED-REVIEW_LEGAL_APPROVE') ||
        actorCan(actor, 'CRM_LEGAL_EDIT') ||
        actorCan(actor, 'CRM_DEED-REVIEW_BP_APPROVE') ||
        actorCan(actor, 'CRM_DEED-REVIEW_BS_APPROVE')) &&
        status === 'IN_APPROVAL',
      'Pengembalian akta tidak tersedia untuk akun/status ini.',
      403,
    );
    assert(comments, action === 'REJECT' ? 'Alasan penolakan wajib diisi.' : 'Remarks wajib diisi.');
    Object.assign(approval, {status: 'REJECTED', remarks: comments});
  } else throw new DeedWorkflowError('Aksi approval tidak valid.');
  return {
    ...deed,
    approval,
    ...(action === 'APPROVE' ? {approvedSnapshot: deedData(deed), approvedAt: date} : {}),
  };
}

/** Legal takes new deeds until the FAP stage is approved (what was submitted or approved is locked deed by deed). */
export function canEditLegal(actor: any, application: any) {
  if (!actor) return false;
  if (application?.fapStageApproved) return false;
  return isAdminActor(actor) || actorCan(actor, DEED_EDIT_AUTHORITY);
}

export function saveSingleDeed(previous: any, deedId: string, input: any) {
  assert(input?.id === deedId, 'ID akta tidak sesuai.');
  const data = deedData(input);
  try {
    validateInput({deeds: [data]});
  } catch (e) {}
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

  const toDateStr = (d: any) => String((d?.approvedSnapshot || d)?.deedDate || d?.deedDate || '').slice(0, 10);
  const toMs = (v: any) => {
    if (!v) return 0;
    const ms = v instanceof Date ? v.getTime() : Date.parse(String(v));
    return Number.isNaN(ms) ? 0 : ms;
  };
  const targetDate = toDateStr(deed);
  const targetTime = toMs(deed.approvedAt || deed.createdAt);

  const isEarlier = (cand: any) => {
    const cDate = toDateStr(cand);
    const cType = (cand?.approvedSnapshot || cand)?.type || cand?.type;
    if (!targetDate) return cType === 'establishment' || (targetTime > 0 && toMs(cand.approvedAt || cand.createdAt) < targetTime);
    if (!cDate) return cType === 'establishment';
    if (cDate < targetDate) return true;
    if (cDate > targetDate) return false;
    if (cType === 'establishment' && deed.type === 'amendment') return true;
    return targetTime > 0 && toMs(cand.approvedAt || cand.createdAt) < targetTime;
  };

  const sortPriorDesc = (a: any, b: any) => {
    const da = toDateStr(a),
      db = toDateStr(b);
    if (da !== db) return db.localeCompare(da);
    const ta = (a?.approvedSnapshot || a)?.type === 'amendment' ? 1 : 0;
    const tb = (b?.approvedSnapshot || b)?.type === 'amendment' ? 1 : 0;
    if (ta !== tb) return tb - ta;
    return (
      toMs(b.approvedAt || b.createdAt) - toMs(a.approvedAt || a.createdAt) ||
      String(b.approvedAt || b.createdAt || '').localeCompare(String(a.approvedAt || a.createdAt || ''))
    );
  };

  const candidates = (legal?.deeds || []).filter((d: any) => d.id !== deed.id && isEarlier(d));
  const approvedPrior = candidates
    .filter((d: any) => Boolean(d.approvedSnapshot) || deedApprovalStatus(d) === 'APPROVED')
    .sort(sortPriorDesc);
  const pool = approvedPrior.length
    ? approvedPrior
    : candidates.filter((d: any) => deedApprovalStatus(d) !== 'REJECTED').sort(sortPriorDesc);

  if (!pool.length) return null;
  const chosen = pool[0];
  return structuredClone(chosen.approvedSnapshot ? {...chosen.approvedSnapshot, id: chosen.id} : chosen);
}

/** The master form section that holds the deeds (crm_master_form_sections.code): a repeating section whose rows are the deeds, approved one by one. */
export const DEED_SECTION = 'LEGAL-DEEDS-AMENDMENTS';
