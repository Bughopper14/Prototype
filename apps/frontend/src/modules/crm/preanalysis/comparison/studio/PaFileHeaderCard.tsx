/** Compact top file card shown after the signed Pre-analysis document was uploaded (the counterpart of FapFileHeaderCard). */
import {useRef, useState} from 'react';
import {CheckSquare, FileText, Loader2, ScanLine, Upload} from 'lucide-react';
import {ConfirmUploadBubble} from '@/shared/ui/ConfirmUploadBubble';
import {UploadError} from '@/shared/ui/UploadError';
import {usePaStudio} from '@/modules/crm/preanalysis/comparison/hooks/PaComparisonContext';
import {hasAuthority} from '@/shared/lib/auth';
import {formatDateTime} from '@/shared/lib/format';

export function PaFileHeaderCard() {
  const {a, user, busy, preDoc, allFiles, activeFile, canUpload, mayUpload, scanning, stillReading, reload, sectionApproval, comparison, rows, reviewLocked, approvalStatus, acceptAttr, setHistoryOpen, upload, rerun, uploadError, refuseFile} = usePaStudio();
  const canEditComparison = hasAuthority(user, 'CRM_LEGAL_EDIT');
  const uploadLocked = !canUpload || !!preDoc?.replaceLocked || !!preDoc?.addLocked;
  const fileInputRef = useRef<HTMLInputElement>(null);

  const [confirmOpen, setConfirmOpen] = useState(false);
  const [pendingFile, setPendingFile] = useState<File | null>(null);

  const isEarlier = comparison?.isCurrent === false || activeFile?.isCurrent === false || activeFile?.isActive === false;
  const submitted = !!a.paSubmit?.submitted;
  // a document that is approved, or waits for the comparison approval after its own approval began, restarts its approval with a new file (like the FAP: approval.waitingFor)
  const handedIn =
    submitted ||
    approvalStatus === 'APPROVED' ||
    approvalStatus === 'IN_APPROVAL' ||
    approvalStatus === 'WAITING_COMPARISON' ||
    (!!preDoc?.approval?.waitingFor && approvalStatus !== 'REJECTED') ||
    sectionApproval?.state === 'APPROVED' ||
    sectionApproval?.state === 'OPEN';
  // one per label of a list, as the table counts them
  const noted = rows.filter(r => r.status === 'noted').length;
  const earlierPill =
    activeFile?.approvalStatus === 'APPROVED'
      ? {label: 'Approved', tone: 'verified'}
      : activeFile?.approvalStatus === 'REJECTED'
        ? {label: 'Rejected', tone: 'danger'}
        : {label: 'Earlier file', tone: 'muted'};
  const statusPill = isEarlier
    ? earlierPill
    : scanning
      ? {label: 'Scanning…', tone: 'info'}
      : stillReading
        ? {label: 'Still reading', tone: 'warn'}
      : approvalStatus === 'APPROVED' || sectionApproval?.state === 'APPROVED'
        ? {label: 'Approved', tone: 'verified'}
        : approvalStatus === 'IN_APPROVAL' || sectionApproval?.state === 'OPEN'
          ? {label: 'In approval', tone: 'info'}
          : approvalStatus === 'REJECTED' || sectionApproval?.state === 'REJECTED' || sectionApproval?.state === 'REOPENED'
            ? {label: 'Rejected', tone: 'danger'}
            : submitted
              ? {label: 'Submitted', tone: 'verified'}
              : comparison && !comparison.hasDifferences
                ? noted
                  ? {label: `${noted} differences noted`, tone: 'warn'}
                  : {label: 'No differences', tone: 'verified'}
                : comparison
                  ? {label: 'Needs review', tone: 'warn'}
                  : {label: 'Uploaded', tone: 'info'};

  const uploadedDate = formatDateTime(activeFile?.uploadedAt || activeFile?.createdAt);
  const uploadedBy = activeFile?.uploadedByName || activeFile?.uploadedBy || '';
  const metaParts = [
    activeFile?.fileName || 'Signed Pre-analysis document',
    uploadedDate ? `uploaded ${uploadedDate}${uploadedBy ? ` by ${uploadedBy}` : ''}` : uploadedBy ? `by ${uploadedBy}` : '',
  ].filter(Boolean);

  return (
    <section className="fap-r2-file-card">
      <div className="fap-r2-file-left">
        <div className="fap-r2-file-icon">
          <FileText size={19} />
        </div>
        <div className="fap-r2-file-info">
          <div className="fap-r2-file-title-row">
            <h3>Signed Pre-analysis document</h3>
            <span className={`fap-r2-pill ${statusPill.tone}`}>{statusPill.label}</span>
          </div>
          <p title={metaParts.join(' — ')}>{metaParts.join(' — ')}</p>
        </div>
      </div>

      <div className="fap-r2-file-actions">
        <button type="button" className="fap-r2-btn-outline" onClick={() => setHistoryOpen(true)}>
          <CheckSquare size={14} />
          <span>Upload history ({allFiles.length})</span>
        </button>

        {stillReading && (
          <button type="button" className="fap-r2-btn-outline" onClick={reload}>
            <ScanLine size={14} />
            <span>Check again</span>
          </button>
        )}

        {canEditComparison && (
          <button
            type="button"
            className="fap-r2-btn-outline"
            disabled={busy || scanning || stillReading || reviewLocked}
            title={reviewLocked ? 'Locked: the comparison of a submitted or earlier file cannot change' : undefined}
            onClick={rerun}
          >
            {busy || scanning ? <Loader2 size={14} className="spin" /> : <ScanLine size={14} />}
            <span>Re-scan OCR</span>
          </button>
        )}

        {mayUpload && (
          <>
            <button
              type="button"
              className="fap-r2-btn-outline"
              disabled={busy || uploadLocked}
              title={uploadLocked ? 'Locked: this file is in approval or its stage is submitted, so it cannot be replaced. It opens again if it is rejected.' : undefined}
              onClick={() => fileInputRef.current?.click()}
            >
              <Upload size={14} />
              <span>{approvalStatus === 'APPROVED' ? 'Upload new file' : 'Replace file'}</span>
            </button>
            <input
              ref={fileInputRef}
              type="file"
              accept={acceptAttr}
              style={{display: 'none'}}
              disabled={busy || uploadLocked}
              onChange={e => {
                const f = e.target.files?.[0];
                e.target.value = '';
                if (!f) return;
                // wrong type or too large: the red message under the card, before the user is asked anything
                if (refuseFile(f)) return;
                if (handedIn) {
                  setPendingFile(f);
                  setConfirmOpen(true);
                } else upload(f);
              }}
            />
          </>
        )}
      </div>
      <UploadError message={uploadError} style={{flexBasis: '100%', marginTop: -4}} />
      <ConfirmUploadBubble
        open={confirmOpen}
        title="Are you sure?"
        message="This Pre-analysis document has already been submitted. Uploading a new file will compare it again and restart the approval process for this document."
        onCancel={() => {
          setPendingFile(null);
          setConfirmOpen(false);
        }}
        onConfirm={() => {
          if (pendingFile) upload(pendingFile);
          setPendingFile(null);
          setConfirmOpen(false);
        }}
        placement="center"
      />
    </section>
  );
}
