/** One row of the checklist table matching the clean stage-tabbed mockup. */
import {documentApproval, openedAgain} from '@/modules/crm/applications/components/workspace/approval-shared';
import {ApprovalStepper} from '@/modules/crm/documents/components/checklist/ApprovalStepper';
import {formatBytes} from '@/shared/lib/format';
import type {ChecklistRow} from '@/modules/crm/documents/lib/checklist/types';
import {UploadError} from '@/shared/ui/UploadError';
import {Check, ChevronRight, Clock, Eye, Lock, Paperclip, Upload, X} from 'lucide-react';

function formatShortUpdated(iso?: string | null): string {
  if (!iso) return '';
  const d = new Date(iso);
  if (isNaN(d.getTime())) return '';
  const months = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
  return `updated ${d.getDate()} ${months[d.getMonth()]}`;
}

export function ChecklistRowItem({
  row,
  isUploading,
  uploadError,
  onInspect,
  onUpload,
  onRequestApproval,
}: {
  row: ChecklistRow;
  isUploading: boolean;
  /** Why the last files chosen for this row were not uploaded (type, size or the server). */
  uploadError?: string;
  onInspect: (row: ChecklistRow, options?: {history?: boolean}) => void;
  onUpload: (code: string, chkId?: string, replaceFileId?: string) => void;
  onRequestApproval?: (row: ChecklistRow) => void;
}) {

  const files = row.files || [];
  const hasFile = files.length > 0;
  const currentFile = files.find((f: any) => f.isCurrent) || files[files.length - 1] || null;

  const approval = documentApproval(row.check?.approval);
  const steps: any[] = approval?.steps || [];
  const totalSteps = steps.length;
  const approvedSteps = steps.filter((s: any) => s.status === 'APPROVED').length;
  // approved before, then opened by the rejection of its stage or group: it only has to be submitted again
  const isOpened = openedAgain([...steps, ...(approval?.waitingSteps || [])]);
  const isRejected =
    !isOpened &&
    !approval?.reopened &&
    (row.check?.approvalStatus === 'REJECTED' ||
      approval?.state === 'REJECTED' ||
      steps.some((s: any) => s.status === 'REJECTED' && !s.reopened));
  // its own approval is done, but it counts as approved only after this other one
  const waitingFor: string | undefined = approval?.waitingFor;
  const isApproved =
    !isOpened &&
    !isRejected &&
    !waitingFor &&
    !approval?.reopened &&
    (row.check?.approvalStatus === 'APPROVED' ||
      approval?.state === 'APPROVED' ||
      (totalSteps > 0 && approvedSteps === totalSteps));
  const isInReview = !isOpened && !isApproved && !isRejected && approval?.state === 'IN_APPROVAL';
  const isWaiting = !!waitingFor && !isRejected && !isOpened;
  // submitted, in a workflow without an approval for it
  const isSubmitted = !!row.check?.submitted;
  const canSubmit = hasFile && !!onRequestApproval && !!approval?.canRequest && !isInReview;
  const isLocked = isInReview;
  const formOnly = !!row.check?.blockManualUpload;
  // where it comes in instead (null: with its form)
  const uploadVia: string | null = row.check?.uploadVia || null;

  const ext = currentFile?.fileName ? String(currentFile.fileName).split('.').pop()?.toUpperCase() || 'FILE' : '';

  const showOpened = hasFile && isOpened;
  // approved before and opened again by the rejection of its stage or group: it keeps reading Approved here (the rejected part says why)
  const dotClass = isApproved || showOpened
    ? 'doc-chk-dot--approved'
    : isRejected
      ? 'doc-chk-dot--rejected'
      : isInReview || isWaiting
        ? 'doc-chk-dot--review'
        : hasFile
          ? 'doc-chk-dot--ready'
          : 'doc-chk-dot--missing';

  const statusTitle = !hasFile
    ? 'Waiting for file'
    : isRejected
      ? 'Rejected'
      : isApproved || isOpened
        ? 'Approved'
        : isInReview
          ? 'In approval'
          : isWaiting
            ? `Waiting for ${waitingFor}`
            : approval?.inheritedFrom && approval.again
              ? 'Not submitted'
              : isSubmitted
                ? 'Submitted'
                : totalSteps === 0 && !approval?.inheritedFrom
                  ? 'Uploaded'
                  : 'Ready to submit';

  const statusColor = !hasFile
    ? '#64748b'
    : isRejected
      ? '#dc2626'
      : isApproved || isOpened
        ? '#16a34a'
        : isInReview || isWaiting
          ? '#d97706'
          : '#2563eb';

  const statusSub = !hasFile
    ? row.check?.addLocked
      ? 'Locked after submit'
      : formOnly
        ? `Upload via ${uploadVia || 'form'}`
        : 'Upload a file to start'
    : isOpened
      ? `All ${Math.max(1, totalSteps)} approved`
      : waitingFor
      ? isRejected
        ? `Via ${waitingFor}`
        : 'Document approval done'
      : approval?.inheritedFrom
      ? `Via ${approval.inheritedFrom.label}`
      : isSubmitted
        ? row.check?.linkedTo
          ? `Via ${row.check.linkedTo}`
          : 'With the stage submit'
        : row.check?.linkedTo
        ? `Via ${row.check.linkedTo}`
        : isApproved
        ? `All ${Math.max(1, totalSteps)} approved`
        : isInReview
          ? `${approvedSteps}/${totalSteps} approved`
          : isRejected
            ? 'Re-upload or resubmit'
            : totalSteps > 0
              ? `${totalSteps} approval${totalSteps > 1 ? 's' : ''} after submit`
              : 'Sent with the stage submit';

  // why it was rejected: the remarks stored on the document, else those of the rejecting level (its own approval or the one it waits for), as plain text
  const rejectionRemarks = isRejected
    ? String(
        row.check?.approvalRemarks ||
          [...steps, ...(approval?.waitingSteps || [])]
            .filter((s: any) => s.status === 'REJECTED' && !s.reopened)
            .flatMap((s: any) => s.decisions || [])
            .find((d: any) => d.decision === 'REJECTED' && d.remarks)?.remarks ||
          '',
      )
        .replace(/<[^>]*>/g, ' ')
        .replace(/&nbsp;/gi, ' ')
        .replace(/\s+/g, ' ')
        .trim()
    : '';

  // inherited from a parent: only flagged when the parent is approved but a newer file is not covered by it
  const unapprovedCount =
    totalSteps > 0 && (!approval?.inheritedFrom || approval?.again)
      ? files.filter((f: any) => String(f.approvalStatus || 'NOT_STARTED').toUpperCase() !== 'APPROVED').length
      : 0;
  const approvedFileCount =
    totalSteps > 0
      ? files.filter((f: any) => String(f.approvalStatus || 'NOT_STARTED').toUpperCase() === 'APPROVED').length
      : 0;

  return (
    <tr className="doc-chk-row">
      {/* 1. DOCUMENT */}
      <td>
        <div className="doc-chk-doc-cell">
          <span className={`doc-chk-dot ${dotClass}`}>
            {(isApproved || showOpened) && <Check size={10} strokeWidth={3} />}
            {(isInReview || isWaiting) && <Clock size={10} />}
            {isRejected && <X size={10} strokeWidth={3} />}
          </span>
          <div>
            <div className="doc-chk-name">{row.name}</div>
            <UploadError message={uploadError} style={{margin: '2px 0 4px'}} />
            <div className="doc-chk-sub-row">
              {hasFile ? (
                <>
                  <button
                    type="button"
                    className="doc-chk-files-pill"
                    onClick={() => onInspect(row)}
                  >
                    <Paperclip size={11} />
                    <span>
                      {files.length} {files.length === 1 ? 'file' : 'files'}
                    </span>
                    <ChevronRight size={11} />
                  </button>
                  <span className="doc-chk-file-meta">
                    {ext}
                    {files.length === 1 && currentFile?.fileSize
                      ? `, ${formatBytes(currentFile.fileSize, {style: 'units', placeholder: '—'})}`
                      : currentFile?.createdAt
                        ? `, ${formatShortUpdated(currentFile.createdAt)}`
                        : ''}
                  </span>
                  {unapprovedCount > 0 && !isInReview && (approvedFileCount > 0 || approval?.again) && (
                    <span
                      style={{
                        display: 'inline-flex',
                        alignItems: 'center',
                        padding: '1px 7px',
                        borderRadius: 999,
                        fontSize: 10.5,
                        fontWeight: 700,
                        background: '#ffedd5',
                        color: '#c2410c',
                      }}
                      title={
                        approvedFileCount > 0
                          ? `${approvedFileCount} file(s) already approved, ${unapprovedCount} new file(s) not submitted yet`
                          : `${unapprovedCount} file(s) not submitted yet`
                      }
                    >
                      {approvedFileCount > 0 ? `${unapprovedCount} new, not submitted` : 'Not submitted'}
                    </span>
                  )}
                </>
              ) : (
                <span className="doc-chk-file-meta">Not uploaded</span>
              )}
            </div>
          </div>
        </div>
      </td>

      {/* 2. APPROVAL */}
      <td>
        {/* the document has no approval of its own: say which one it is connected to (crm_master_mapping_documents) */}
        {approval?.inheritedFrom && (
          <div className="doc-chk-status-sub" style={{marginBottom: 4}}>
            Connected to {approval.inheritedFrom.label} approval
          </div>
        )}
        {totalSteps > 0 ? (
          <ApprovalStepper steps={steps} />
        ) : (
          <div>
            <div className="doc-chk-status-title" style={{color: '#475569'}}>
              No approval needed
            </div>
            <div className="doc-chk-status-sub">
              {row.isMandatory ? 'Required document' : 'Optional document'}
            </div>
            {row.check?.linkedTo && (
              <div className="doc-chk-status-sub">Connected to {row.check.linkedTo} (no approval in this workflow)</div>
            )}
          </div>
        )}
      </td>

      {/* 3. STATUS */}
      <td>
        <div className="doc-chk-status-title" style={{color: statusColor}}>
          {statusTitle}
        </div>
        <div className="doc-chk-status-sub">{statusSub}</div>
        {rejectionRemarks && (
          <div
            className="doc-chk-status-sub"
            title={rejectionRemarks}
            style={{color: '#b91c1c', marginTop: 2, display: '-webkit-box', WebkitLineClamp: 2, WebkitBoxOrient: 'vertical', overflow: 'hidden'}}
          >
            Remarks: {rejectionRemarks}
          </div>
        )}
      </td>

      {/* 4. ACTIONS */}
      <td>
        <div className="doc-chk-actions-cell">
          {!hasFile ? (
            formOnly ? (
              <span
                className="doc-inspect-btn"
                style={{opacity: 0.65, cursor: 'not-allowed', pointerEvents: 'none'}}
                title={uploadVia ? `Upload via ${uploadVia}` : 'Upload via the Customer / Legal / Stakeholders form'}
              >
                <Lock size={12} />
                <span>Via {uploadVia || 'form'}</span>
              </span>
            ) : (
              <button
                type="button"
                className="doc-inspect-btn"
                disabled={isUploading || isLocked || row.check?.addLocked}
                title={row.check?.addLocked ? 'The FAP form is locked: this document cannot be added' : undefined}
                onClick={() => onUpload(row.code, row.chkId)}
              >
                <Upload size={13} />
                <span>{isUploading ? 'Uploading...' : 'Upload'}</span>
              </button>
            )
          ) : canSubmit ? (
            <button
              type="button"
              className="doc-inspect-btn doc-inspect-btn--primary"
              style={{flex: 'none', padding: '6px 14px'}}
              onClick={() => onInspect(row)}
            >
              <span>Submit</span>
            </button>
          ) : (
            <button
              type="button"
              className="doc-inspect-btn"
              onClick={() => onInspect(row)}
            >
              <Eye size={13} />
              <span>View</span>
            </button>
          )}

        </div>
      </td>
    </tr>
  );
}
