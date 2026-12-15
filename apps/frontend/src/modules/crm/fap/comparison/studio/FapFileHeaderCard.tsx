/** Compact top file card shown after a signed FAP form has been uploaded (Redesign 2, Screens 2-5). */
import {useRef, useState} from 'react';
import {CheckSquare, FileText, Loader2, ScanLine, Upload} from 'lucide-react';
import {ConfirmUploadBubble} from '@/shared/ui/ConfirmUploadBubble';
import {useWorkspace} from '@/modules/crm/applications/components/workspace/WorkspaceContext';
import {useDocumentsStudioContext} from '@/modules/crm/documents/components/studio/DocumentsContext';
import {hasAuthority} from '@/shared/lib/auth';
import {useUploadRules} from '@/shared/master-data';
import {UploadError} from '@/shared/ui/UploadError';
import {UPLOAD_DOCUMENT} from '@liugong/shared';
import {formatDateTime} from '@/shared/lib/format';

export function FapFileHeaderCard() {
  const {
    a,
    busy,
    activeItem,
    activeFiles,
    activeFile,
    canUpload,
    isFapOcrScanning,
    fapComparison,
    setShowHistoryModal,
    handleFileUpload,
    handleRunFapComparison,
    uploadError,
    refuseFile,
  } = useDocumentsStudioContext();
  const {user} = useWorkspace();
  const canEditComparison = hasAuthority(user, 'CRM_LEGAL_EDIT');

  const fileInputRef = useRef<HTMLInputElement>(null);
  const [confirmOpen, setConfirmOpen] = useState(false);
  const [pendingFile, setPendingFile] = useState<File | null>(null);
  const fapAcceptAttr = useUploadRules(UPLOAD_DOCUMENT.SIGNED_FAP).accept;

  const isEarlier =
    fapComparison?.isCurrent === false || activeFile?.isCurrent === false || activeFile?.isActive === false;

  const isApproved =
    activeItem.chk?.approvalStatus === 'APPROVED' ||
    activeItem.chk?.approval?.state === 'APPROVED' ||
    a.comparisonApproval?.state === 'APPROVED';

  const isOpened = a.comparisonApproval?.state === 'REOPENED';
  const isRejected =
    a.comparisonApproval?.state === 'REJECTED' ||
    activeItem.chk?.approvalStatus === 'REJECTED' ||
    activeItem.chk?.approval?.state === 'REJECTED';

  const inApproval =
    activeItem.chk?.approvalStatus === 'IN_APPROVAL' ||
    activeItem.chk?.approval?.state === 'IN_APPROVAL' ||
    a.comparisonApproval?.state === 'OPEN';

  const earlierPill =
    activeFile?.approvalStatus === 'APPROVED'
      ? {label: 'Approved', tone: 'verified'}
      : activeFile?.approvalStatus === 'REJECTED'
        ? {label: 'Rejected', tone: 'danger'}
        : {label: 'Earlier file', tone: 'muted'};

  const statusPill = isEarlier
    ? earlierPill
    : isFapOcrScanning
      ? {label: 'Scanning…', tone: 'info'}
      : isApproved
        ? {label: 'Approved', tone: 'verified'}
        : inApproval
          ? {label: 'In approval', tone: 'info'}
          : isOpened || isRejected
            ? {label: 'Rejected', tone: 'danger'}
            : fapComparison && !fapComparison.hasDifferences
              ? fapComparison.notedDiffs?.length
                ? {label: `${fapComparison.notedDiffs.length} differences noted`, tone: 'warn'}
                : {label: 'No differences', tone: 'verified'}
              : {label: 'Needs review', tone: 'warn'};
  // every file of the FAP, the earlier ones too
  const historyCount = activeFiles.length + (activeItem.chk?.historicalFiles || []).length;

  // handed in (or an earlier file): the result stays as it is
  const scanLocked = fapComparison?.isCurrent === false || !!a.comparisonLocked || !!a.comparisonReviewLocked;
  const uploadedDate = formatDateTime(activeFile?.uploadedAt || activeFile?.createdAt);
  const uploadedBy = activeFile?.uploadedByName || activeFile?.uploadedBy || activeFile?.createdBy || '';
  const metaParts = [
    activeFile?.fileName || 'Signed FAP',
    uploadedDate ? `uploaded ${uploadedDate}${uploadedBy ? ` by ${uploadedBy}` : ''}` : uploadedBy ? `by ${uploadedBy}` : '',
  ].filter(Boolean);

  const onSelectFile = (f: File) => {
    // wrong type or too large: the red message under the card, before the user is asked anything
    if (refuseFile(activeItem, f)) return;
    // a document waiting for another approval has an approval of its own that a new file restarts too
    if (isApproved || activeItem.chk?.approval?.waitingFor) {
      setPendingFile(f);
      setConfirmOpen(true);
    } else {
      handleFileUpload(activeItem, f);
    }
  };

  const uploadLocked = !!activeItem.chk?.replaceLocked || !!activeItem.chk?.addLocked;

  return (
    <section className="fap-r2-file-card">
      <div className="fap-r2-file-left">
        <div className="fap-r2-file-icon">
          <FileText size={19} />
        </div>
        <div className="fap-r2-file-info">
          <div className="fap-r2-file-title-row">
            <h3>Signed FAP form (customer-signed)</h3>
            <span className={`fap-r2-pill ${statusPill.tone}`}>{statusPill.label}</span>
          </div>
          <p title={metaParts.join(' — ')}>{metaParts.join(' — ')}</p>
        </div>
      </div>

      <div className="fap-r2-file-actions">
        <button type="button" className="fap-r2-btn-outline" onClick={() => setShowHistoryModal(true)}>
          <CheckSquare size={14} />
          <span>Upload history ({historyCount})</span>
        </button>

        {canEditComparison && (
          <button
            type="button"
            className="fap-r2-btn-outline"
            disabled={busy || isFapOcrScanning || scanLocked}
            title={scanLocked ? 'Locked: the comparison of a submitted or earlier file cannot change' : undefined}
            onClick={handleRunFapComparison}
          >
            {busy || isFapOcrScanning ? <Loader2 size={14} className="spin" /> : <ScanLine size={14} />}
            <span>Re-scan OCR</span>
          </button>
        )}

        {canUpload && (
          <>
            <button
              type="button"
              className="fap-r2-btn-outline"
              disabled={busy || uploadLocked}
              title={uploadLocked ? 'Locked: this file is in approval or its stage is submitted, so it cannot be replaced. It opens again if it is rejected.' : undefined}
              onClick={() => fileInputRef.current?.click()}
            >
              <Upload size={14} />
              {/* an approved file stays in the history: the new one is another file, not a correction of it */}
              <span>{isApproved ? 'Upload new file' : 'Replace file'}</span>
            </button>
            <input
              ref={fileInputRef}
              type="file"
              accept={fapAcceptAttr}
              style={{display: 'none'}}
              disabled={busy || uploadLocked}
              onChange={e => {
                const f = e.target.files?.[0];
                if (f) onSelectFile(f);
                e.target.value = '';
              }}
            />
          </>
        )}
      </div>
      <UploadError message={uploadError} style={{flexBasis: '100%', marginTop: -4}} />

      <ConfirmUploadBubble
        open={confirmOpen}
        title="Are you sure?"
        message="This FAP document has already been approved. Uploading a new file will restart the approval process for this document."
        onCancel={() => {
          setPendingFile(null);
          setConfirmOpen(false);
        }}
        onConfirm={() => {
          if (pendingFile) {
            handleFileUpload(activeItem, pendingFile);
            setPendingFile(null);
          }
          setConfirmOpen(false);
        }}
        placement="center"
      />
    </section>
  );
}
