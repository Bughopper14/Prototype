/** Where the Document Comparison approval of an application stands, from the steps of its newest round. */
export type ComparisonState = 'NONE' | 'OPEN' | 'APPROVED' | 'REJECTED' | 'REOPENED';

type Step = {status: string; reopened: boolean; startedAt?: Date | string | null};

/** `uploadedAt`: the upload times of the signed FAP files. A file uploaded after the round started leaves nothing of that round (NONE). */
export function comparisonState(steps: Step[], uploadedAt: (Date | string)[]): ComparisonState {
  const started = Math.min(...steps.filter(s => s.startedAt).map(s => new Date(s.startedAt!).getTime()));
  if (!steps.length || uploadedAt.some(t => new Date(t).getTime() > started)) return 'NONE';
  if (steps.some(s => s.status === 'REJECTED' && !s.reopened)) return 'REJECTED';
  if (steps.some(s => s.reopened)) return 'REOPENED';
  return steps.every(s => s.status === 'APPROVED') ? 'APPROVED' : 'OPEN';
}
