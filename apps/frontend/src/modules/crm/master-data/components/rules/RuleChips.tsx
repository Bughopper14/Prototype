/** The rules of one field or document type in the table. Rules that do not go together are yellow (narrow each other) or red (contradict); the tooltip says why. */
import {describeRule, ruleConflicts} from '@liugong/shared';
import {TriangleAlert} from 'lucide-react';
import type {BusinessRuleRow} from './BusinessRulesView';
import {ruleMark} from './rule-marks';

export function RuleChips({rules}: {rules: BusinessRuleRow[]}) {
  const conflicts = ruleConflicts(rules);
  return (
    <div className="master-rules-chips">
      {rules.map(r => {
        const mark = ruleMark(conflicts, r.code);
        const why = conflicts.filter(c => c.ruleCodes.includes(r.code)).map(c => c.message).join('\n');
        return (
          <span
            key={r.code}
            className={`master-rule-chip${r.isActive ? '' : ' is-off'}${mark}`}
            title={[r.name ? `${r.name} (${r.code})` : r.code, why].filter(Boolean).join('\n')}
          >
            {mark && <TriangleAlert size={12} role="img" aria-label={why} />}
            {describeRule(r)}
            {!r.isActive && <em>off</em>}
          </span>
        );
      })}
    </div>
  );
}
