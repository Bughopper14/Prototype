import type {RuleConflict} from '@liugong/shared';

/** The colour class of a rule among the rules it is used with: red when it contradicts one, yellow when they narrow each other, '' when it is fine. */
export function ruleMark(conflicts: RuleConflict[], ruleCode: string): '' | ' is-contradicting' | ' is-narrowed' {
  const own = conflicts.filter(c => c.ruleCodes.includes(ruleCode));
  if (!own.length) return '';
  return own.some(c => c.kind === 'CONTRADICTION') ? ' is-contradicting' : ' is-narrowed';
}
