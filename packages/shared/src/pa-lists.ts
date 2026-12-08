/**
 * The lists of the printed Pre-analysis that the comparison shows as one row per label (user, 2026-12-08): the key of the row, the name of the row
 * and which fields of the comparison belong to it (a piece of an entry, or text only the signed document has behind the list). One list for the
 * server (the label of text behind the sign-off block) and the screen (which rows run together).
 */
export type PaList = {key: string; label: string; test: RegExp};

export const PA_LISTS: PaList[] = [
  {key: 'currentProjects', label: 'Existing Project', test: /^currentProjects(?:-\d+|:label)?$/},
  {key: 'historyProjects', label: 'History Project', test: /^historyProjects(?:-\d+|:label)?$/},
  {key: 'investmentProjectPlans', label: 'New Project', test: /^investmentProjectPlans(?:-\d+|:label)?$/},
  {key: 'uboInfo', label: 'UBO', test: /^uboInfo(?:-\d+-.+|:label)?$/},
  {key: 'milestones', label: 'Company Milestones', test: /^milestones(?:-\d+-.+|:label|:head)?$/},
  {key: 'unitComposition', label: 'Current Unit Composition', test: /^unitComposition(?:-\d+-.+|-total|:label|:head)?$/},
  {key: 'slik', label: 'SLIK/Bureau Highlight', test: /^slik(?:-\d+-.+|:label)?$/},
  {key: 'suggestions', label: 'Suggestion', test: /^suggestions(?:-\d+|:label)?$/},
  {key: 'investmentPlan', label: 'Investment Plan', test: /^investmentPlan(?:-\d+|:label)?$/},
  {key: 'competitionTable', label: 'Competition Information', test: /^(?:competitionTable(?:-\d+-.+)?|competition:(?:label|head))$/},
  {key: 'signatory', label: 'Sign-off', test: /^signatory-\d+-.+$/},
];

/** The row of the sign-off block (Propose by, Reviewed by ...) a signed document has and the system has no signatory for. */
export const PA_SIGN_OFF_LABEL = 'Sign-off';
/** The row of a signatory box only the signed document has ("Signatory 4"). */
export const paSignatoryExtraLabel = (n: number) => `Signatory ${n}`;
export const isPaSignatoryExtraLabel = (label: string) => /^Signatory \d+$/.test(label);
