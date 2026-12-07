/** What the submitter view and the approver view share: the types of an approval, the layers of a step list and which files a round was about. */
import {approverLabel, comparisonProfileOfSection} from '@liugong/shared';
/** What a step shows: a step the group's rejection opened again is REJECTED in the database, but nobody rejected it. */
export const shownStatus = (s: Step) => (s.reopened ? 'REOPENED' : s.status);
export const stageTitle = (name: string) => (/\bstage\b/i.test(name) ? name : `${name} stage`);
/** What was rejected, in words: "Group Marketing", "FAP Stage". */
export const rejectedPart = (c: Pick<ReopenCause, 'scope' | 'name'>) => (c.scope === 'STAGE' ? stageTitle(c.name.replace(/^Stage\s+/i, '')) : c.name);
/** Approved before, then opened by the rejection of its stage or group: nobody rejected this thing itself. */
export const openedAgain = (steps: {status?: string; reopened?: boolean}[]) => steps.some(s => s.reopened) && !steps.some(s => s.status === 'REJECTED' && !s.reopened);
/*
 * A document that only follows the approval of its stage (through the form) stays approved when the stage is opened again: nobody rejected the
 * document, its approval is history. The stage reads as rejected. (The backend's checklist-status says the same.)
 */
export const followsStage = (approval: any) => approval?.inheritedFrom?.type === 'FORM';
export const keptApproved = (approval: any): boolean => followsStage(approval) && !!approval.steps?.length && approval.steps.every((s: any) => s.reopened);
/** Opened-again steps read as the approval they were. */
export const asHistory = (steps: any[]) => steps.map(s => ({...s, status: 'APPROVED', reopened: false, reopenedBy: null}));
/**Theapprovalofadocumentasitsrowanditsviewshowit.*/
export const documentApproval = (approval: any) => (keptApproved(approval) ? {...approval, state: 'APPROVED', steps: asHistory(approval.steps)} : approval);
/** For a single file: when every step on that file's round was approved (even if later reopened), the file itself keeps its historical Approved chain. */
export const fileSteps = (_approval: any, steps: any[]) =>
  steps.length > 0 && steps.every(s => s.reopened || s.status === 'APPROVED') ? asHistory(steps) : steps;
/** Each rejection behind the opened-again steps, once. */
export const reopenCauses = (steps: Step[]) => [
  ...new Map(steps.flatMap(s => (s.reopened && s.reopenedBy ? [[`${s.reopenedBy.name}|${s.reopenedBy.decidedAt}`, s.reopenedBy] as const] : []))).values(),
];
export const STEP_LABEL: Record<string, string> = {WAITING: 'Waiting its turn', PENDING: 'In approval', APPROVED: 'Approved', REJECTED: 'Rejected', CANCELLED: 'Closed', REOPENED: 'Rejected'};

/** The rejection of a stage or a group that opened an approved step again. */
export type ReopenCause = {scope: string; name: string; by: string; remarks: string | null; decidedAt: string};
export type Step = {id: string; name: string; status: string; reopened?: boolean; reopenedBy?: ReopenCause | null; startedAt?: string | null; sortOrder: number; authorityName: string; canAct: boolean; /** The person may decide it only as administrator. */ asAdmin?: boolean; decisions: {by: string; decision: string; remarks: string | null; decidedAt: string; via: string}[]};
export type Scope = {scope: string; scopeName: string; roundNo: number; /** Who asked for this round. */ startedBy?: string | null; sectionCode?: string | null; subjectId?: string | null; checklistId?: string | null; stageCode?: string | null; groupCode?: string | null; documentCode?: string | null; /** Things below (deeds, documents, stages) that are not approved yet: until then the approvers do not see this one. */ locked?: boolean; lockedBy?: number; steps: Step[]};
export type Approval = {state: string; stateName: string; current: Scope[]; history: Scope[]};

/** The steps of a thing as layers: steps with the same order are one layer (all asked at the same time), the next layer starts when the one before is approved. */
export function layersOf(steps: Step[]): Step[][] {
  const layers: Step[][] = [];
  for (const st of [...steps].sort((a, b) => a.sortOrder - b.sortOrder)) {
    const last = layers[layers.length - 1];
    if (last && last[0].sortOrder === st.sortOrder) last.push(st);
    else layers.push([st]);
  }
  return layers;
}

/** Does this step wait for the signed-in person themself? An administrator may decide others too, but it is not their turn. */
export const isMyTurn = (s?: Step | null) => !!s?.canAct && !s.asAdmin;
/** The heading of a part the signed-in person can decide. */
export const decideTitle = (s: Step) => (isMyTurn(s) ? `Waiting on you (${whoOf(s)})` : `Waiting on ${whoOf(s)}, you can decide as administrator`);

/** Who approves a step, from the approval layer of the workflow (the same rule the server uses in its messages). */
export const whoOf = (s: Step) => approverLabel(s.authorityName);

/** A Document Comparison section (FAP or Pre-analysis) is the approval of a signed document: on screen it is a document, not a deed. */
const isComparisonScope = (c: {scope: string; sectionCode?: string | null}) => c.scope === 'SECTION' && !!comparisonProfileOfSection(c.sectionCode);
export const isDocumentScope = (c: {scope: string; sectionCode?: string | null}) => c.scope === 'DOCUMENT' || isComparisonScope(c);
/** The checklist document a document scope is about. */
export const documentOfScope = (docs: any[], c: Scope) =>
  isComparisonScope(c)
    ? docs.find(x => x.documentCode === comparisonProfileOfSection(c.sectionCode)?.document)
    : docs.find(x => x.id === c.checklistId || (x.documentCode && c.documentCode && x.documentCode === c.documentCode));

/*
 * A round of a document is about the files that were there when it started, never about a file added afterwards. The helpers below keep the
 * two apart on screen: what an earlier round decided stays with its own files, and a newer file reads as not submitted yet.
 */
const fileTime = (v?: string | null) => (v ? new Date(v).getTime() : NaN);
/** When a round was asked for: its first step started (Infinity when none did). */
const roundStart = (c: Scope) => Math.min(...c.steps.map(s => fileTime(s.startedAt)).filter(t => !Number.isNaN(t)));
const sameThing = (a: Scope, b: Scope) =>
  (['scope', 'groupCode', 'stageCode', 'checklistId', 'sectionCode', 'subjectId'] as const).every(k => (a[k] ?? '') === (b[k] ?? ''));

/** The files a round was about: those there when it started and not replaced by then. */
export function filesOfRound(round: Scope, doc: any): any[] {
  const start = roundStart(round);
  const every: any[] = [...(doc?.files || []), ...(doc?.historicalFiles || [])];
  return every.filter(f => {
    const added = fileTime(f.createdAt);
    if (!Number.isFinite(start) || !(added <= start)) return false;
    if (f.isActive !== false) return true;
    // an earlier file stops counting when the next file of the same owner replaced it
    return !every.some(n => (n.stakeholderId ?? null) === (f.stakeholderId ?? null) && fileTime(n.createdAt) > added && fileTime(n.createdAt) <= start);
  });
}

/**
 * The documents behind the approval of a deed: from the documents connected to that section (crm_master_mapping_documents), the files that were
 * there when it was asked; a stakeholder's own file only when the deed holds that stakeholder. Each file carries its checklist document.
 */
export function filesOfDeed(round: Scope, docs: any[], deed: any): any[] {
  const people = new Set((deed?.stakeholders || []).map((s: any) => s.id));
  return docs
    .filter(d => d.mappedSection === round.sectionCode)
    .flatMap(d =>
      filesOfRound(round, d)
        .filter(f => !f.stakeholderId || people.has(f.stakeholderId))
        .map(f => {
          const person = (deed?.stakeholders || []).find((s: any) => s.id === f.stakeholderId);
          return {...f, document: d, label: person ? `${person.name || [person.firstName, person.lastName].filter(Boolean).join(' ')} - ${d.documentName}` : d.documentName};
        }),
    );
}

/** A round as it stands now. `earlier` is set when the round is finished and a file was added since: nothing is decided about the document as it is. */
export type Shown = Scope & {earlier?: Scope};
export function asShown(c: Scope, docs: any[]): Shown {
  if (!isDocumentScope(c) || c.steps.some(s => s.status === 'PENDING' || s.status === 'WAITING')) return c;
  const start = roundStart(c);
  const files: any[] = documentOfScope(docs, c)?.files || [];
  if (!Number.isFinite(start) || !files.some(f => fileTime(f.createdAt) > start)) return c;
  return {...c, locked: false, earlier: c, steps: c.steps.map(s => ({...s, status: 'NOT_STARTED', reopened: false, startedAt: null, canAct: false, decisions: []}))};
}

/** What the newest round of this thing that was about the file says of it (null: no round was about it). */
export function fileDecision(file: any, thing: Scope, approval: Approval, doc: any): 'APPROVED' | 'REJECTED' | 'IN_APPROVAL' | null {
  const round = [...approval.history, ...approval.current]
    .filter(r => sameThing(r, thing) && filesOfRound(r, doc).some(f => f.id === file.id))
    .sort((a, b) => roundStart(b) - roundStart(a))[0];
  if (!round) return null;
  if (round.steps.some(s => shownStatus(s) === 'REJECTED')) return 'REJECTED';
  if (round.steps.length > 0 && round.steps.every(s => s.reopened || s.status === 'APPROVED')) return 'APPROVED';
  return round.steps.some(s => s.status === 'PENDING') ? 'IN_APPROVAL' : null;
}

