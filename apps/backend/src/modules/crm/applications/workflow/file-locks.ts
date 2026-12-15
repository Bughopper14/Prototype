import {deedApprovalStatus, deedInApproval} from '@liugong/shared';

/**
 * What has been submitted can no longer be changed: a file or a deed that is in approval, approved, or submitted where there is no approval.
 * When the stage is submitted everything under it closes: the signed documents, Legal (no new deed, no new deed file) and the documents that come
 * in with the form (NIB, NPWP) or have no form at all. What was there at that moment stays. What was rejected (needs changes) is open again, and
 * so is everything when the stage is rejected (its form opens). A change after that is a change request. Pure functions over the detail.
 */
type Time = Date | string | null | undefined;
const ms = (t: Time) => (t ? new Date(t).getTime() : NaN);
const latest = (...times: Time[]) => {
  const all = times.map(ms).filter(t => !Number.isNaN(t));
  return all.length ? Math.max(...all) : NaN;
};

/** Where the stage of the FAP form stands: submitted (the form is locked, since when) and approved (closed). */
export type FapStage = {locked: boolean; lockedAt?: Time; closed: boolean};

/** Was it already there when the FAP form was locked? (An unknown time counts as there.) */
const atLock = (createdAt: Time, stage?: FapStage) => !!stage?.locked && !(ms(createdAt) > ms(stage.lockedAt));

/** A deed is frozen while it is in approval or approved, once the stage is approved, and (unless rejected) when it was submitted with the stage. */
export function deedFrozen(deed: any, stage: FapStage): boolean {
  if (deedInApproval(deed) || deedApprovalStatus(deed) === 'APPROVED' || stage.closed) return true;
  return atLock(deed.createdAt, stage) && deedApprovalStatus(deed) !== 'REJECTED';
}

export type LockContext = {
  /** The document has an approval of its own in the workflow: only that approval locks its files. */
  ownApproval: boolean;
  /** When the stages that submit this document were submitted (null: not submitted, or opened again). */
  stageSubmittedAt: Time[];
  /** The file closed by "Submit FAP Document" in a workflow without that approval. */
  submittedFileId?: string | null;
  /** Set when the document belongs to a form or section (crm_master_mapping_documents). */
  fapStage?: FapStage;
  /** The documents of the deeds (Legal section): each deed with the time it was submitted, and the stakeholders it holds. */
  deeds?: {frozen: boolean; submittedAt: Time; stakeholderIds: string[]}[];
};

/**
 * Marks each file `locked`, and the document `addLocked` (no file can be added), `replaceLocked` (its own single file cannot be replaced) and
 * `submitted` (no approval, and all its files are submitted).
 */
export function lockDocument(doc: any, ctx: LockContext) {
  // also while the corrected file of a rejection has not been submitted again
  const needsChanges = doc.approvalStatus === 'REJECTED' || doc.approval?.state === 'REJECTED' || !!doc.approval?.afterRejection;
  const deeds = ctx.deeds || [];
  const coveredBy = (f: any, at: number) => !Number.isNaN(at) && ms(f.createdAt) <= at;
  const files = (doc.files || []).map((f: any) => {
    // a document with an approval of its own (a KTP with one) that was opened again (the approver chose it, like NIB): its files open, also under an approved deed
    if (ctx.ownApproval && needsChanges) return {...f, locked: false};
    // a stakeholder's own document follows the deed that holds the stakeholder, not the other deeds
    const own = f.stakeholderId ? deeds.filter(d => d.stakeholderIds.includes(f.stakeholderId)) : [];
    if (own.length) {
      const byDeed = own.some(d => d.frozen && (!!ctx.fapStage?.locked || coveredBy(f, latest(d.submittedAt, ...ctx.stageSubmittedAt))));
      // a deed opened again does not open what has an approval of its own: that approval still locks it (below), like NIB
      if (byDeed || !ctx.ownApproval) return {...f, locked: byDeed};
    } else if (deeds.some(d => d.frozen && coveredBy(f, ms(d.submittedAt)))) {
      // a file given with a frozen deed stays, also while another deed needs changes (a corrected file is added beside it)
      return {...f, locked: true};
    }
    if (needsChanges) return {...f, locked: false};
    const locked =
      !!ctx.fapStage?.closed ||
      atLock(f.createdAt, ctx.fapStage) ||
      f.approvalStatus === 'APPROVED' ||
      f.approvalStatus === 'IN_APPROVAL' ||
      f.id === ctx.submittedFileId ||
      (!ctx.ownApproval && coveredBy(f, latest(...ctx.stageSubmittedAt)));
    return {...f, locked};
  });
  return {
    ...doc,
    files,
    // nothing new goes in once the stage is submitted (and after it is approved); what was rejected is open again, and so is the Legal
    // section while a deed needs changes (a new deed is refused by the Legal save, a corrected file goes in beside the old one)
    addLocked: !!ctx.fapStage?.closed || (!!ctx.fapStage?.locked && !needsChanges && !(ctx.deeds || []).some(d => !d.frozen)),
    replaceLocked: files.some((f: any) => f.locked && !f.stakeholderId),
    submitted: !doc.approval && files.length > 0 && files.every((f: any) => f.locked),
  };
}
