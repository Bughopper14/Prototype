import {approverLabel} from '@liugong/shared';

/** The outcome an archived version records (backend `decision`, read from the frozen approval steps): null for a version made at a submit. */
export type ArchiveDecisionData = {
  outcome: 'APPROVED' | 'REJECTED';
  round: number;
  decidedBy: string | null;
  decidedAt: string | null;
  level: number;
  authority: string;
  remarks: string | null;
  /** The group whose approval made the version ("Marketing"), null for a stage decision. */
  group?: string | null;
  steps: {level: number; name: string; authority: string; status: string; decision: 'APPROVED' | 'REJECTED' | null; decidedBy: string | null; decidedAt: string | null; remarks: string | null}[];
};

const when = (v?: string | null) => (v ? new Date(v).toLocaleString('en-GB') : '');
const STEP_STATUS: Record<string, string> = {APPROVED: 'Approved', REJECTED: 'Rejected', CANCELLED: 'Cancelled', PENDING: 'Pending', WAITING: 'Waiting'};

/** The short text of an outcome for a version list: "Rejected (round 2, level 1)". */
export const decisionSummary = (d?: ArchiveDecisionData | null) =>
  d ? `${d.outcome === 'REJECTED' ? 'Rejected' : 'Approved'} (${d.group ? `${d.group} group, ` : ''}round ${d.round}, level ${d.level})` : '';

/** Who decided the round of this version, at which level, why, and what every level of that round did. */
export function ArchiveDecision({decision}: {decision?: ArchiveDecisionData | null}) {
  if (!decision) return null;
  const rejected = decision.outcome === 'REJECTED';
  const tone = rejected ? {bg: '#fef2f2', border: '#fecaca', text: '#991b1b'} : {bg: '#f0fdf4', border: '#bbf7d0', text: '#166534'};
  return (
    <div style={{background: tone.bg, border: `1px solid ${tone.border}`, borderRadius: 8, padding: 12}}>
      <div style={{fontWeight: 700, fontSize: 13, color: tone.text}}>
        {rejected ? 'Rejected' : 'Approved'} by {decision.decidedBy || '-'}, {decision.group ? `${decision.group} group ` : ''}level {decision.level} ({approverLabel(decision.authority)}), round {decision.round}
        {decision.decidedAt ? `, ${when(decision.decidedAt)}` : ''}
      </div>
      {decision.remarks && (
        <div style={{marginTop: 6, fontSize: 13, color: '#0f172a', whiteSpace: 'pre-wrap'}}>
          <span style={{fontWeight: 600}}>{rejected ? 'Reason' : 'Note'}:</span> {decision.remarks}
        </div>
      )}
      {decision.steps.length > 1 && (
        <table style={{marginTop: 8, width: '100%', borderCollapse: 'collapse', fontSize: 12}}>
          <thead>
            <tr style={{textAlign: 'left', color: '#64748b'}}>
              <th style={{padding: '4px 6px'}}>Level</th>
              <th style={{padding: '4px 6px'}}>Approver</th>
              <th style={{padding: '4px 6px'}}>Status</th>
              <th style={{padding: '4px 6px'}}>Decided by</th>
              <th style={{padding: '4px 6px'}}>Remarks</th>
            </tr>
          </thead>
          <tbody>
            {decision.steps.map((s, i) => (
              <tr key={i} style={{borderTop: `1px solid ${tone.border}`}}>
                <td style={{padding: '4px 6px'}}>{s.level}</td>
                <td style={{padding: '4px 6px'}}>{approverLabel(s.authority)}</td>
                <td style={{padding: '4px 6px'}}>{STEP_STATUS[s.status] || s.status}</td>
                <td style={{padding: '4px 6px'}}>{s.decidedBy ? `${s.decidedBy}${s.decidedAt ? `, ${when(s.decidedAt)}` : ''}` : '-'}</td>
                <td style={{padding: '4px 6px', whiteSpace: 'pre-wrap'}}>{s.remarks || '-'}</td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
    </div>
  );
}
