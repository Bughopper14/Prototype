/** Comment box for the approver and the error message. */

export function DeedApprovalComments({
  canDecide,
  error,
  comments,
  setComments,
}: {
  canDecide: boolean;
  error: string;
  comments: string;
  setComments: (v: string) => void;
}) {
  return (
    <>
      {canDecide && (
        <label className="deed-approval-comments">
          Notes (optional when approving, required for Reject)
          <textarea
            aria-label="Remarks"
            rows={3}
            maxLength={10000}
            value={comments}
            onChange={e => setComments(e.target.value)}
            placeholder="Add a note for the record. To send the deed back to MKT, write what must be changed and use Reject."
          />
        </label>
      )}
      {canDecide && !comments.trim() && (
        <ul className="muted deed-approval-hint">
          <li>
            <b>Approve</b>: the deed is correct. A note is optional.
          </li>
          <li>
            <b>Reject</b>: the deed goes back to MKT as "Rejected" with your reason, whether it is wrong or only needs a change. MKT fixes it and
            submits it again.
          </li>
          <li>Reject stays grey until you write in the box above.</li>
        </ul>
      )}
      {error && (
        <div className="error" role="alert">
          {error}
        </div>
      )}
    </>
  );
}
