import {PreAnalysisForm} from '@/modules/crm/shell/components/lazy';
import {api} from '@/shared/lib/api';
import {hasAuthority} from '@/shared/lib/auth';
import {useMasterData} from '@/shared/master-data';
import {Modal} from '@/shared/ui/Modal';
import {
  acceptedFileTypesForDocument,
  detectDocumentFileType,
  documentAcceptAttr,
  documentFileBadgeInfo,
  formatDocumentFileTypes,
  isImageDocumentFile,
  isPdfFile,
} from '@liugong/shared';
import {
  ArrowRight,
  Download,
  ExternalLink,
  FileCheck2,
  FileText,
  History,
  Maximize2,
  Minimize2,
  Minus,
  Plus,
  Send,
  Upload,
} from 'lucide-react';
import {useCallback, useEffect, useRef, useState} from 'react';
import {buildInspectRow} from '@/modules/crm/applications/components/workspace/ApprovalSummary';
import {DocumentInspectModal} from '@/modules/crm/documents/components/checklist/LazyDocumentInspectModal';
import './PreAnalysisDocumentsView.css';

function formatBytes(bytes?: number | null): string {
  if (!bytes) return '0 B';
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

function formatUploadedDate(iso?: string | null): string {
  if (!iso) return '';
  const d = new Date(iso);
  if (isNaN(d.getTime())) return '';
  const months = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
  const hh = String(d.getHours()).padStart(2, '0');
  const mm = String(d.getMinutes()).padStart(2, '0');
  return `${d.getDate()} ${months[d.getMonth()]} ${d.getFullYear()}, ${hh}:${mm}`;
}

function stripHtml(raw?: string | null): string {
  if (!raw) return '';
  return raw
    .replace(/<br\s*\/?>/gi, '\n')
    .replace(/<\/(p|div|li|h[1-6])>/gi, '\n')
    .replace(/<[^>]+>/g, '')
    .replace(/&nbsp;/gi, ' ')
    .replace(/&amp;/gi, '&')
    .replace(/&lt;/gi, '<')
    .replace(/&gt;/gi, '>')
    .replace(/&quot;/gi, '"')
    .replace(/&#39;/gi, "'")
    .trim();
}

export function PreAnalysisDocumentsView({
  a,
  user,
  onChange,
  notify,
  onOpenChecklist,
}: {
  a: any;
  user: any;
  onChange: (updated: any) => void;
  notify: (msg: string) => void;
  onOpenChecklist?: () => void;
}) {
  const fileInputRef = useRef<HTMLInputElement>(null);
  const [dragOver, setDragOver] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');
  const [previewUrl, setPreviewUrl] = useState<string>('');
  const [loadingPreview, setLoadingPreview] = useState(false);
  const [previewError, setPreviewError] = useState<{code: string; time: string} | null>(null);
  const [zoom, setZoom] = useState<number>(100);
  const [fullscreen, setFullscreen] = useState(false);
  const [historyOpen, setHistoryOpen] = useState(false);

  const docs: any[] = Array.isArray(a?.documentChecks)
    ? a.documentChecks
    : Array.isArray(a?.documents)
      ? a.documents
      : [];
  const preDoc =
    docs.find(d => ['PRE-ANALYSIS', 'PREANALYSIS', 'PRE_ANALYSIS'].includes((d.stageCode || '').toUpperCase())) ||
    docs.find(d => (d.documentCode || '').includes('PRE_ANALYSIS') || (d.documentCode || '').includes('PREANALYSIS')) ||
    null;

  const master = useMasterData();
  const allowedFileTypes = acceptedFileTypesForDocument(
    master.documents,
    preDoc?.documentCode || 'PREANALYSIS',
    preDoc?.acceptedFileTypes,
  );
  const acceptAttr = documentAcceptAttr(allowedFileTypes);
  const acceptLabel = formatDocumentFileTypes(allowedFileTypes);

  const files: any[] = preDoc?.files || [];
  const currentFile = files.find(f => f.isCurrent) || files[files.length - 1] || null;

  const approval = preDoc?.approval || null;
  const approvalStatus = preDoc?.approvalStatus || approval?.state || 'NOT_STARTED';
  const isInApproval = approvalStatus === 'IN_APPROVAL';
  const isApproved = approvalStatus === 'APPROVED';
  const isRejected = approvalStatus === 'REJECTED';
  const isUploaded = !!currentFile;

  const canUpload =
    (hasAuthority(user, 'CRM_DOCUMENT_UPLOAD') ||
      hasAuthority(user, 'CRM_APPLICATION_CREATE') ||
      hasAuthority(user, 'CRM_APPLICATION_EDIT')) &&
    !isInApproval;
  const canSubmit = hasAuthority(user, 'CRM_WORKFLOW_SUBMIT') && isUploaded && (approvalStatus === 'NOT_STARTED' || isRejected);

  const statusLabel = isApproved
    ? 'Approved'
    : isInApproval
      ? 'In approval'
      : isRejected
        ? 'Rejected'
        : isUploaded
          ? 'Uploaded'
          : 'Not uploaded';

  const statusClass = isApproved
    ? 'is-approved'
    : isInApproval
      ? 'is-in-approval'
      : isRejected
        ? 'is-rejected'
        : isUploaded
          ? 'is-uploaded'
          : '';

  const loadPreview = useCallback(async (fileId: string) => {
    setLoadingPreview(true);
    setPreviewError(null);
    try {
      const res = await api(`/files/${fileId}/url`);
      if (!res?.url) {
        setPreviewUrl('');
        setPreviewError({code: 'Error 404', time: formatUploadedDate(new Date().toISOString())});
        return;
      }
      const probe = await fetch(res.url, {credentials: 'same-origin'});
      if (!probe.ok) {
        setPreviewUrl('');
        setPreviewError({
          code: `Error ${probe.status}`,
          time: formatUploadedDate(new Date().toISOString()),
        });
        return;
      }
      const blob = await probe.blob();
      if (!blob || blob.size === 0) {
        setPreviewUrl('');
        setPreviewError({code: 'Corrupted file', time: formatUploadedDate(new Date().toISOString())});
        return;
      }
      const objectUrl = URL.createObjectURL(blob);
      setPreviewUrl(prev => {
        if (prev.startsWith('blob:')) URL.revokeObjectURL(prev);
        return objectUrl;
      });
    } catch {
      setPreviewUrl('');
      setPreviewError({code: 'Error 500', time: formatUploadedDate(new Date().toISOString())});
    } finally {
      setLoadingPreview(false);
    }
  }, []);

  // Automatically load inline preview URL when a file is uploaded
  useEffect(() => {
    if (!currentFile?.id) {
      setPreviewUrl(prev => {
        if (prev.startsWith('blob:')) URL.revokeObjectURL(prev);
        return '';
      });
      setPreviewError(null);
      return;
    }
    loadPreview(currentFile.id);
  }, [currentFile?.id, loadPreview]);

  async function handleFileUpload(file: File) {
    if (!preDoc) {
      setError('Pre-analysis document checklist item was not found on this application.');
      return;
    }
    const detected = detectDocumentFileType(file.name, file.type);
    if (!detected || !allowedFileTypes.includes(detected)) {
      setError(`Upload a valid ${acceptLabel} file.`);
      return;
    }
    if (file.size > 20 * 1024 * 1024) {
      setError('Maximum file size is 20 MB.');
      return;
    }

    setUploading(true);
    setError('');
    try {
      const form = new FormData();
      form.append('file', file);
      form.append('checklistId', preDoc.id);
      form.append('documentCode', preDoc.documentCode || 'PRE_ANALYSIS_DOC');
      await api(`/applications/${a.id}/documents/upload`, 'POST', form);
      const refreshed = await api(`/applications/${a.id}`);
      onChange(refreshed);
      notify(`Uploaded ${file.name}`);
    } catch (err: any) {
      setError(err?.message || 'Failed to upload Pre-analysis document.');
    } finally {
      setUploading(false);
    }
  }

  async function handleDownloadFile(fileId: string) {
    setError('');
    try {
      const res = await api(`/files/${fileId}/url?download=1`);
      if (res?.url) {
        const link = document.createElement('a');
        link.href = res.url;
        link.download = '';
        link.click();
      }
    } catch (err: any) {
      setError(err?.message || 'Unable to download document.');
    }
  }

  // the same document view as the checklist and the approvals, to look at only
  const [viewFileId, setViewFileId] = useState<string | null>(null);
  const viewRow = viewFileId && preDoc ? buildInspectRow(preDoc) : null;

  async function handleSubmitForApproval() {
    if (!preDoc) return;
    setSubmitting(true);
    setError('');
    try {
      const updated = await api(`/applications/${a.id}/documents/${preDoc.id}/submit-approval`, 'POST', {});
      onChange(updated);
      notify(`${preDoc.documentName || 'Pre-analysis document'} sent for approval`);
    } catch (err: any) {
      setError(err?.message || 'Failed to submit document for approval.');
    } finally {
      setSubmitting(false);
    }
  }

  const isPdf = isPdfFile(currentFile?.fileName, currentFile?.mimeType);
  const isImage = !isPdf && isImageDocumentFile(currentFile?.fileName, currentFile?.mimeType);
  const currentBadge = documentFileBadgeInfo(currentFile?.fileName, currentFile?.mimeType);

  return (
    <div className="prea-docs-wrap">
      <input
        ref={fileInputRef}
        type="file"
        accept={acceptAttr}
        style={{display: 'none'}}
        onChange={e => {
          const f = e.target.files?.[0];
          if (f) handleFileUpload(f);
          e.target.value = '';
        }}
      />

      {error && (
        <div className="error" role="alert">
          {error}
        </div>
      )}

      {/* Top Header Card */}
      <div className="prea-docs-header-card">
        <div className="prea-docs-header-left">
          <div className="prea-docs-icon-box">
            <FileText size={18} />
          </div>
          <div>
            <div className="prea-docs-title-row">
              <h3 className="prea-docs-title">
                Pre-analysis document: {preDoc?.documentName || 'Lembar Dokumen Pra-Analisis Kredit'}
              </h3>
              <span className={`prea-docs-status-pill ${statusClass}`}>{statusLabel}</span>
            </div>
            <p className="prea-docs-subtitle">
              {currentFile ? (
                <>
                  {currentFile.fileName}, {formatBytes(currentFile.fileSize)}
                  {currentFile.createdAt ? `, uploaded ${formatUploadedDate(currentFile.createdAt)}` : ''}
                  {currentFile.uploadedBy ? ` by ${currentFile.uploadedBy}` : ''}
                </>
              ) : (
                'Credit worthiness worksheet, business evaluation and scoring by Credit Analyst, verified by Credit Analyst'
              )}
            </p>
          </div>
        </div>

        {currentFile ? (
          <div className="prea-docs-file-actions">
            <button
              type="button"
              className="prea-docs-btn"
              onClick={() => setHistoryOpen(true)}
            >
              <History size={14} />
              <span>Upload history ({files.length})</span>
            </button>
            <button
              type="button"
              className="prea-docs-btn"
              onClick={() => handleDownloadFile(currentFile.id)}
            >
              <Download size={14} />
              <span>Download</span>
            </button>
            {canUpload && (
              <button
                type="button"
                className="prea-docs-btn"
                disabled={uploading}
                onClick={() => fileInputRef.current?.click()}
              >
                <Upload size={14} />
                <span>{uploading ? 'Uploading...' : 'Replace file'}</span>
              </button>
            )}
            {canSubmit && (
              <button
                type="button"
                className="prea-docs-btn prea-docs-btn--primary"
                disabled={submitting}
                onClick={handleSubmitForApproval}
              >
                <Send size={14} />
                <span>{submitting ? 'Submitting...' : 'Submit for approval'}</span>
              </button>
            )}
          </div>
        ) : null}
      </div>

      {isRejected && preDoc?.approvalRemarks && (
        <div className="prea-docs-remarks">
          <strong>Rejected:</strong> {stripHtml(preDoc.approvalRemarks)}
        </div>
      )}

      {/* Uploaded state -> 50/50 Comparison: Left = System Pre-Analysis Form, Right = Uploaded Document */}
      {currentFile ? (
        <div className="prea-docs-comparison-grid">
          {/* Left Pane (50%): the saved Pre-Analysis Form as its document */}
          <div className="prea-docs-preview-card">
            <div className="prea-docs-preview-toolbar">
              <span className="prea-docs-preview-filename">
                System Pre-Analysis Form (Live Data)
              </span>
              <span style={{fontSize: 12, color: '#64748b'}}>
                {a?.preAnalysisNumber || a?.applicationNumber || ''}
              </span>
            </div>
            <PreAnalysisForm
              key={`prea-doc-compare-${a.id}`}
              previewOnly
              applicationId={a.id}
              application={a}
              isNew={false}
              busy={false}
              customer={a.customer}
              pic={a.pic}
              profile={a}
            />
          </div>

          {/* Right Pane (50%): Uploaded Pre-Analysis Document */}
          <div className={`prea-docs-preview-card ${fullscreen ? 'is-fullscreen' : ''}`}>
          <div className="prea-docs-preview-toolbar">
            <span className="prea-docs-preview-filename">{currentFile.fileName}</span>
            <div className="prea-docs-preview-controls">
              {isImage && (
                <>
                  <button
                    type="button"
                    className="prea-docs-zoom-btn"
                    onClick={() => setZoom(z => Math.max(50, z - 25))}
                    title="Zoom out"
                  >
                    <Minus size={13} />
                  </button>
                  <button
                    type="button"
                    className="prea-docs-zoom-btn"
                    onClick={() => setZoom(100)}
                    title="Fit width"
                  >
                    {zoom === 100 ? 'Fit width' : `${zoom}%`}
                  </button>
                  <button
                    type="button"
                    className="prea-docs-zoom-btn"
                    onClick={() => setZoom(z => Math.min(200, z + 25))}
                    title="Zoom in"
                  >
                    <Plus size={13} />
                  </button>
                </>
              )}
              <button
                type="button"
                className="prea-docs-zoom-btn"
                onClick={() => setFullscreen(f => !f)}
              >
                {fullscreen ? <Minimize2 size={13} /> : <Maximize2 size={13} />}
                <span style={{marginLeft: 5}}>{fullscreen ? 'Exit full screen' : 'Full screen'}</span>
              </button>
            </div>
          </div>

          <div className="prea-docs-preview-canvas">
            {loadingPreview ? (
              <div style={{color: '#64748b', fontSize: 13}}>Loading preview...</div>
            ) : !isPdf && !isImage ? (
              <div className="prea-docs-preview-error">
                <div className="prea-docs-error-circle">
                  <FileText size={20} />
                </div>
                <div className="prea-docs-error-title">
                  Preview is not available for {currentBadge.label} files
                </div>
                <div className="prea-docs-error-desc">
                  This document is saved safely. Download it to view or edit locally.
                </div>
                <div className="prea-docs-error-actions">
                  <button
                    type="button"
                    className="prea-docs-btn prea-docs-btn--primary"
                    onClick={() => currentFile?.id && handleDownloadFile(currentFile.id)}
                  >
                    <Download size={14} />
                    <span>Download file</span>
                  </button>
                </div>
              </div>
            ) : previewUrl && !previewError ? (
              isPdf ? (
                <iframe
                  src={previewUrl}
                  title={currentFile.fileName}
                  className="prea-docs-preview-iframe"
                  onError={() =>
                    setPreviewError({code: 'Preview error', time: formatUploadedDate(new Date().toISOString())})
                  }
                />
              ) : (
                <img
                  src={previewUrl}
                  alt={currentFile.fileName}
                  className="prea-docs-preview-img"
                  style={{width: `${zoom}%`}}
                  onError={() =>
                    setPreviewError({code: 'Corrupted image', time: formatUploadedDate(new Date().toISOString())})
                  }
                />
              )
            ) : (
              <div className="prea-docs-preview-error">
                <div className="prea-docs-error-circle">
                  <FileText size={20} />
                </div>
                <div className="prea-docs-error-title">This file can't be previewed right now</div>
                <div className="prea-docs-error-desc">
                  The preview server did not respond or the file may be corrupted. The file itself is safe — you can download it or try again.
                </div>
                <div className="prea-docs-error-actions">
                  <button
                    type="button"
                    className="prea-docs-btn"
                    onClick={() => currentFile?.id && loadPreview(currentFile.id)}
                  >
                    Try again
                  </button>
                  <button
                    type="button"
                    className="prea-docs-btn prea-docs-btn--primary"
                    onClick={() => currentFile?.id && handleDownloadFile(currentFile.id)}
                  >
                    <Download size={14} />
                    <span>Download file</span>
                  </button>
                </div>
                {previewError && (
                  <div className="prea-docs-error-meta">
                    {previewError.code}, {previewError.time}
                  </div>
                )}
              </div>
            )}
          </div>
        </div>
        </div>
      ) : (
        /* Not uploaded state -> Dropzone + Bottom Helper */
        <>
          <div className="prea-docs-main-card">
            <div
              className={`prea-docs-dropzone ${dragOver ? 'is-dragover' : ''}`}
              onClick={() => canUpload && !uploading && fileInputRef.current?.click()}
              onDragOver={e => {
                if (!canUpload) return;
                e.preventDefault();
                setDragOver(true);
              }}
              onDragLeave={() => setDragOver(false)}
              onDrop={e => {
                if (!canUpload) return;
                e.preventDefault();
                setDragOver(false);
                const f = e.dataTransfer.files?.[0];
                if (f && !uploading) handleFileUpload(f);
              }}
            >
              <div className="prea-docs-drop-circle">
                <Download size={18} />
              </div>
              <div className="prea-docs-drop-title">Drop the Pre-analysis document here, or browse</div>
              <div className="prea-docs-drop-hint">{acceptLabel}, up to 20 MB</div>
              {canUpload && (
                <button
                  type="button"
                  className="prea-docs-browse-btn"
                  disabled={uploading}
                  onClick={e => {
                    e.stopPropagation();
                    fileInputRef.current?.click();
                  }}
                >
                  {uploading ? 'Uploading...' : 'Browse file'}
                </button>
              )}
            </div>
          </div>

          <div className="prea-docs-footer-banner">
            <div className="prea-docs-footer-left">
              <FileCheck2 size={15} color="#64748b" />
              <span>This is the only document needed for Pre-analysis. It also appears in Document Checklist.</span>
            </div>
            {onOpenChecklist && (
              <button type="button" className="prea-docs-footer-link" onClick={onOpenChecklist}>
                <span>Open Document Checklist</span>
                <ArrowRight size={14} />
              </button>
            )}
          </div>
        </>
      )}

      {/* Upload History Modal */}
      {historyOpen && (
        <Modal title={`Upload History (${files.length})`} onClose={() => setHistoryOpen(false)}>
          <div className="prea-docs-history-list">
            {[...files].reverse().map((f: any, idx: number) => (
              <div key={f.id || idx} className="prea-docs-history-item">
                <div>
                  <div className="prea-docs-file-name">
                    {f.fileName} {f.isCurrent ? '(Current)' : ''}
                  </div>
                  <div className="prea-docs-file-sub">
                    {formatBytes(f.fileSize)}
                    {f.createdAt ? `, ${formatUploadedDate(f.createdAt)}` : ''}
                    {f.uploadedBy ? `, ${f.uploadedBy}` : ''}
                  </div>
                </div>
                <div style={{display: 'flex', gap: 6}}>
                  <button
                    type="button"
                    className="prea-docs-btn"
                    onClick={() => setViewFileId(f.id)}
                  >
                    <ExternalLink size={13} />
                    <span>View</span>
                  </button>
                  <button
                    type="button"
                    className="prea-docs-btn"
                    onClick={() => handleDownloadFile(f.id)}
                  >
                    <Download size={13} />
                  </button>
                </div>
              </div>
            ))}
          </div>
        </Modal>
      )}
      {viewRow && <DocumentInspectModal row={viewRow} application={a} initialFileId={viewFileId} onClose={() => setViewFileId(null)} />}
    </div>
  );
}
