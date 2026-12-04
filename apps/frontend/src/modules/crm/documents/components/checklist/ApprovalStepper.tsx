/** The approval of a document as numbered levels in a row: the same in the Document Checklist and on Document Comparison. */
import {getShortRoleLabel} from '@/modules/crm/documents/components/checklist/DocumentApprovalCell';
import {Check} from 'lucide-react';
import './DocumentInspectModal.css';

/** The steps as levels: steps with the same order are asked at the same time. */
export function approvalLevels(steps: any[]): {order: number; items: any[]}[] {
  const levels = new Map<number, any[]>();
  steps.forEach((s, idx) => {
    const order = Number(s.order ?? s.sortOrder ?? idx + 1);
    levels.set(order, [...(levels.get(order) || []), {...s, _idx: idx}]);
  });
  return Array.from(levels.entries())
    .sort((a, b) => a[0] - b[0])
    .map(([order, items]) => ({order, items}));
}

export function ApprovalStepper({steps}: {steps: any[]}) {
  return (
    <div className="doc-chk-stepper">
      {approvalLevels(steps).map((level, i) => {
        const approved = level.items.every(s => s.status === 'APPROVED');
        const rejected = level.items.some(s => s.status === 'REJECTED' && !s.reopened);
        const pending = level.items.some(s => s.status === 'PENDING');
        return (
          <div key={level.order} className="doc-chk-tier">
            <div className="doc-chk-tier-top">
              <span className={`doc-chk-tier-circle ${approved ? 'is-approved' : rejected ? 'is-rejected' : pending ? 'is-pending' : ''}`}>
                {approved ? <Check size={11} strokeWidth={3} /> : i + 1}
              </span>
            </div>
            <span className="doc-chk-tier-label">{level.items.map(s => getShortRoleLabel(s, s._idx)).join(' + ')}</span>
          </div>
        );
      })}
    </div>
  );
}
