/**
 * An approval is asked for a document, but a round only covers the files that were there when it started: a file added afterwards has no
 * decision yet, and an earlier file keeps the decisions of its own round. Pure functions over the application detail.
 */
type Time = Date | string | null | undefined;
type Step = {code: string; status: string; reopened?: boolean; reopenedBy?: unknown; startedAt?: Time; decisions?: any[]};
export type Round = {steps: Step[]; subjectId?: string | null};

const ms = (t: Time) => (t ? new Date(t).getTime() : NaN);

/** When a round was asked for (its first step started), NaN when it never started. */
export function roundStart(round?: Round | null): number {
  const all = (round?.steps || []).map(s => ms(s.startedAt)).filter(t => !Number.isNaN(t));
  return all.length ? Math.min(...all) : NaN;
}

/** Was a file uploaded after this round was asked for? */
export const addedAfter = (files: any[], round?: Round | null) => files.some(f => ms(f.createdAt) > roundStart(round));

/** Each file with the approval levels as they stand for that file (`approvalSteps`) and what its round came to (`approvalOutcome`). */
export function withFileApproval(doc: any, roundsFor: (file: any) => Round[]) {
  const levels: any[] = doc.approval?.steps || [];
  if (!levels.length) return doc;
  const everyFile: any[] = [...(doc.files || []), ...(doc.historicalFiles || [])];
  const stamp = (file: any) => {
    const added = ms(file.createdAt);
    // an earlier file stops counting when the next file of the same owner replaced it
    const next = file.isActive === false ? everyFile.filter(f => (f.stakeholderId ?? null) === (file.stakeholderId ?? null) && ms(f.createdAt) > added).map(f => ms(f.createdAt)) : [];
    const until = next.length ? Math.min(...next) : Infinity;
    const round = roundsFor(file)
      .filter(r => roundStart(r) >= added && roundStart(r) < until)
      .sort((a, b) => roundStart(b) - roundStart(a))[0];
    const approvalSteps = levels.map(level => {
      const step: any = round?.steps.find(s => s.code === level.code);
      return {...level, status: step?.status ?? 'NOT_STARTED', reopened: !!step?.reopened, reopenedBy: step?.reopenedBy ?? null, startedAt: step?.startedAt ?? null, decisions: step?.decisions || []};
    });
    const rejected = approvalSteps.some(s => s.status === 'REJECTED' && !s.reopened);
    const approved = !!round && approvalSteps.every(s => s.status === 'APPROVED');
    return {...file, approvalSteps, approvalOutcome: rejected ? 'REJECTED' : approved ? 'APPROVED' : null};
  };
  return {...doc, files: (doc.files || []).map(stamp), historicalFiles: (doc.historicalFiles || []).map(stamp)};
}

/**
 * The files of the application that were ever submitted: in an approval round (also one of the stage or the deed it follows), decided, or
 * handed in where there is no approval. A replaced file that is not among them was never submitted: it is a plain replace, not history.
 */
export function submittedFiles(documents: any[]): Set<string> {
  const out = new Set<string>();
  for (const d of documents)
    for (const f of [...(d.files || []), ...(d.historicalFiles || [])])
      if (
        f.locked ||
        (f.approvalStatus && f.approvalStatus !== 'NOT_STARTED') ||
        f.approvalOutcome ||
        (f.approvalSteps || []).some((s: any) => s.status && s.status !== 'NOT_STARTED')
      )
        out.add(f.id);
  return out;
}

/**
 * True when the current active file of a signed document (FAP or Pre-analysis) was already submitted in an approval round
 * (its document approval, comparison section approval, or stage approval), even if that round was later rejected.
 */
export function comparisonFileSubmittedInRounds(
  doc: any,
  sectionCode: string,
  stageCode: string | undefined,
  rounds: (Round & {scope?: string; checklistId?: string | null; sectionCode?: string | null; stageCode?: string | null})[],
): boolean {
  const files: any[] = doc?.files || [];
  const file = files.find(f => f.isCurrent) || files[files.length - 1];
  if (!file?.id) return false;
  if (submittedFiles([doc]).has(file.id)) return true;
  const uploadedAt = ms(file.createdAt);
  if (Number.isNaN(uploadedAt)) return false;
  return rounds.some(
    r =>
      roundStart(r) >= uploadedAt &&
      ((r.scope === 'DOCUMENT' && r.checklistId === doc.id) ||
        (r.scope === 'SECTION' && r.sectionCode === sectionCode && !r.subjectId) ||
        (!!stageCode && r.scope === 'STAGE' && r.stageCode === stageCode)),
  );
}
