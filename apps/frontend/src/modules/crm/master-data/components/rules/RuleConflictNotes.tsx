/** Above the buttons of a rules drawer: the ticked rules that contradict each other (they cannot be saved) and the ones that narrow each other. */
import type {RuleConflict} from '@liugong/shared';

export function RuleConflictNotes({conflicts}: {conflicts: RuleConflict[]}) {
  if (!conflicts.length) return null;
  return (
    <div className="master-rule-conflicts">
      {conflicts.map(c =>
        c.kind === 'CONTRADICTION' ? (
          <div key={c.ruleCodes.join('|')} className="error" role="alert">
            {c.message}
          </div>
        ) : (
          <div key={c.ruleCodes.join('|')} className="master-rule-warning" role="status">
            {c.message}
          </div>
        ),
      )}
    </div>
  );
}
