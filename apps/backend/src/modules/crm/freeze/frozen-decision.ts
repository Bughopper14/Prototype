/**
 * The outcome an archived version records: for a freeze made at a decision (APPROVED / REJECTED), the round that decision closed, read from the
 * approval steps of the application snapshot of that moment (crm_frozen_application_approval_steps). The decision is written before the snapshot
 * is taken, so the newest decided step of the snapshot is the one that made the version. Null for a freeze made at a submit or an upload.
 */
type FrozenStep = Record<string, any>;

export type FrozenDecisionStep = {
  level: number;
  name: string;
  authority: string;
  status: string;
  decision: 'APPROVED' | 'REJECTED' | null;
  decidedBy: string | null;
  decidedAt: Date | string | null;
  remarks: string | null;
};

export type FrozenDecision = {
  outcome: 'APPROVED' | 'REJECTED';
  round: number;
  /** The decision that closed the round: the reject, or the last approval. */
  decidedBy: string | null;
  decidedAt: Date | string | null;
  level: number;
  authority: string;
  remarks: string | null;
  /** The group whose approval made the version ("Marketing"), null for a stage decision. */
  group: string | null;
  /** Every step of that round, by level. */
  steps: FrozenDecisionStep[];
};

const time = (v: unknown) => (v ? new Date(v as any).getTime() : 0);
const sameScope = (a: FrozenStep, b: FrozenStep) =>
  ['scope_type', 'group_code', 'stage_code', 'section_code', 'document_code', 'subject_id', 'round_no'].every(k => (a[k] ?? null) === (b[k] ?? null));

export function frozenDecision(statusCode: string, steps: FrozenStep[], groups: FrozenStep[] = []): FrozenDecision | null {
  if (statusCode !== 'APPROVED' && statusCode !== 'REJECTED') return null;
  const decided = steps.filter(s => s.decision && s.decided_at);
  if (!decided.length) return null;
  const last = decided.reduce((a, b) => (time(b.decided_at) > time(a.decided_at) ? b : a));
  const round = steps.filter(s => sameScope(s, last));
  const orders = [...new Set(round.map(s => Number(s.sort_order)))].sort((a, b) => a - b);
  const levelOf = (s: FrozenStep) => orders.indexOf(Number(s.sort_order)) + 1;
  return {
    outcome: statusCode,
    round: Number(last.round_no),
    decidedBy: last.decided_by_name ?? null,
    decidedAt: last.decided_at ?? null,
    level: levelOf(last),
    authority: last.authority_name ?? '',
    remarks: last.decision_remarks ?? null,
    group: last.scope_type === 'GROUP' ? groups.find(g => g.group_code === last.group_code)?.group_name || last.group_code || null : null,
    steps: [...round]
      .sort((a, b) => levelOf(a) - levelOf(b) || String(a.authority_name).localeCompare(String(b.authority_name)))
      .map(s => ({
        level: levelOf(s),
        name: s.name,
        authority: s.authority_name,
        status: s.status,
        decision: s.decision ?? null,
        decidedBy: s.decided_by_name ?? null,
        decidedAt: s.decided_at ?? null,
        remarks: s.decision_remarks ?? null,
      })),
  };
}
