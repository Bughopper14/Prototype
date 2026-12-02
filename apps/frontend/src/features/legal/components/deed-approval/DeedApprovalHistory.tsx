/** Earlier approval rounds of the deed. */
import {deedApprovalLabels} from '@liugong/shared';

export function DeedApprovalHistory({deed}: {deed: any}) {
  return (
    <>
      {deed.approvalHistory?.length > 0 && (
        <details className="deed-approval-history">
          <summary>Review history</summary>
          {[...deed.approvalHistory].reverse().map((h: any, i: number) => (
            <div key={i}>
              <b>
                {/* a submit stored as APPROVED had no approval: nobody approved it */}
                {h.action === 'REMARKS' ? 'Remarks' : h.action === 'SUBMIT' && h.status === 'APPROVED' ? 'Submitted' : deedApprovalLabels[h.status]}, {h.actor}
              </b>
              <small>{new Date(h.at).toLocaleString('en-GB', {timeZone: 'Asia/Bangkok'})}</small>
              {h.comments && <p>{h.comments}</p>}
            </div>
          ))}
        </details>
      )}
    </>
  );
}
