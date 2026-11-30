/** View, upload / replace and delete buttons of a document row matching the mockup. */
import {Upload, Eye, Loader2} from 'lucide-react';
import {isStageApproved} from '@/features/documents/lib/checklist/lock';
import type {ChecklistRow} from '@/features/documents/lib/checklist/types';

export function DocumentRowActions({
  row,
  application,
  isUploading,
  onPreview,
  onUpload,
}: {
  row: ChecklistRow;
  application?: any;
  isUploading: boolean;
  deletingFileId: string | null;
  onPreview: (row: ChecklistRow) => void;
  onUpload: (code: string, chkId?: string) => void;
  onDelete: (fileId: string, code: string) => void;
}) {
  const hasFile = (row.files || []).length > 0;
  const canPreview = row.isAvailable && (hasFile || !!row.previewUrl);
  // The FAP has one current signed file (a new one replaces it); every other document keeps all its files.
  const replaces = row.code === 'FAP';

  const approval = row.check?.approval;
  const isPendingApproval =
    approval?.state === 'IN_APPROVAL' ||
    approval?.state === 'PENDING' ||
    row.check?.approvalStatus === 'IN_APPROVAL' ||
    row.check?.approval_status === 'IN_APPROVAL';
  const isApproved =
    approval?.state === 'APPROVED' ||
    row.check?.approvalStatus === 'APPROVED' ||
    row.check?.approval_status === 'APPROVED' ||
    row.status === 'VERIFIED';
  const isStageDone = isStageApproved(application, row.stage);
  const isLockedForUpload = isPendingApproval || isApproved || isStageDone;

  const handleUploadClick = () => {
    if (isLockedForUpload) return;
    onUpload(row.code, row.chkId);
  };

  if (!hasFile) {
    return (
      <div style={{display: 'flex', justifyContent: 'center', position: 'relative'}}>
        <button
          type="button"
          className="btn-action-primary"
          title={isPendingApproval ? 'Document is currently in approval' : isApproved || isStageDone ? 'Approved · locked' : 'Upload file now'}
          disabled={isUploading || isLockedForUpload}
          onClick={handleUploadClick}
        >
          {isUploading ? <Loader2 size={13} className="spin" /> : <Upload size={13} />}
          <span>Upload</span>
        </button>
      </div>
    );
  }

  return (
    <div style={{display: 'flex', gap: '6px', justifyContent: 'center', position: 'relative'}}>
      {canPreview && (
        <button
          type="button"
          className="btn-outline"
          style={{height: '32px', padding: '0 10px', fontSize: '11.5px'}}
          title="Preview Physical Document"
          onClick={() => onPreview(row)}
        >
          <Eye size={13} />
          <span>View</span>
        </button>
      )}

      <button
        type="button"
        className="btn-outline"
        style={{
          height: '32px',
          padding: '0 10px',
          fontSize: '11.5px',
          ...(isLockedForUpload ? {opacity: 0.5, cursor: 'not-allowed'} : {}),
        }}
        title={
          isPendingApproval
            ? 'Document is currently in approval process'
            : isApproved || isStageDone
            ? 'Approved · locked'
            : replaces
            ? 'Upload a new signed file (the current one is replaced)'
            : 'Upload an additional file'
        }
        disabled={isUploading || isLockedForUpload}
        onClick={handleUploadClick}
      >
        {isUploading ? <Loader2 size={13} className="spin" /> : <Upload size={13} />}
        <span>{replaces ? 'Replace' : 'Add file'}</span>
      </button>
    </div>
  );
}
