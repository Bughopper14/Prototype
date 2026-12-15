import {PdfPageCanvas} from '@/modules/crm/documents/components/checklist/PdfPageCanvas';
import {ApprovalChain} from '@/modules/crm/applications/components/workspace/ApprovalChain';
import {ReopenedDetails} from '@/modules/crm/applications/components/workspace/ReopenedNotice';
import {documentApproval, fileSteps, keptApproved, openedAgain, reopenCauses, stageTitle} from '@/modules/crm/applications/components/workspace/approval-shared';
import {SubmitApprovalConfirmModal} from '@/modules/crm/documents/components/checklist/SubmitApprovalConfirmModal';
import {downloadChecklistZip} from '@/modules/crm/documents/lib/download-zip';
import {formatBytes} from '@/shared/lib/format';
import {stakeholderDeedGroups, type StakeholderFileEntry} from '@/modules/crm/documents/lib/checklist/stakeholder-files';
import type {ChecklistRow} from '@/modules/crm/documents/lib/checklist/types';
import {api} from '@/shared/lib/api';
import {UploadError} from '@/shared/ui/UploadError';
import {
  Check,
  CheckSquare,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  Clock,
  Download,
  FileText,
  Maximize2,
  Minimize2,
  Minus,
  Plus,
  RefreshCw,
  RotateCcw,
  RotateCw,
  Send,
  Trash2,
  X,
} from 'lucide-react';
import {useCallback, useEffect, useMemo, useRef, useState} from 'react';
import {documentFileBadgeInfo, isImageDocumentFile, isPdfFile} from '@liugong/shared';
import './DocumentInspectModal.css';

function formatShortDate(iso?: string | null): string {
  if (!iso) return '';
  const d = new Date(iso);
  if (isNaN(d.getTime())) return '';
  const months = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
  const hh = String(d.getHours()).padStart(2, '0');
  const mm = String(d.getMinutes()).padStart(2, '0');
  return `${d.getDate()} ${months[d.getMonth()]}, ${hh}:${mm}`;
}

export function DocumentInspectModal({
  row,
  application,
  initialFileId,
  openHistory,
  onClose,
  onUpload,
  onDelete,
  error,
  deletingFileId,
  onRequestApproval,
  onDownloadAll,
  approvalBusy,
  canDecide,
  decisionBusy,
  onApprove,
  onReject,
}: {
  row: ChecklistRow;
  application?: any;
  initialFileId?: string | null;
  /** Opens with the drawer of earlier files shown (from the History button of the row). */
  openHistory?: boolean;
  onClose: () => void;
  onUpload?: (code: string, chkId?: string, replaceFileId?: string) => void;
  onDelete?: (fileId: string, code: string) => void;
  /** Why the last upload or action on this document failed (the message on the page is behind this dialog). */
  error?: string | null;
  deletingFileId?: string | null;
  /** Resolves to false when the request failed: the dialog then stays open. */
  onRequestApproval?: (row: ChecklistRow) => Promise<boolean | void> | void;
  onDownloadAll?: () => void;
  approvalBusy?: string | null;
  canDecide?: boolean;
  decisionBusy?: boolean;
  onApprove?: () => void;
  onReject?: () => void;
}) {
  const files: any[] = row.files || [];
  const historicalFiles: any[] = row.historicalFiles || row.check?.historicalFiles || [];
  const allFiles = useMemo(() => [...files, ...historicalFiles], [files, historicalFiles]);
  const [selectedFileId, setSelectedFileId] = useState<string | null>(() => {
    if (initialFileId && allFiles.some(f => f.id === initialFileId)) return initialFileId;
    const cur = files.find(f => f.isCurrent) || files[files.length - 1] || historicalFiles[0];
    return cur?.id || null;
  });
  const [showHistory, setShowHistory] = useState(() => !!openHistory || !files.length);
  const [previewUrl, setPreviewUrl] = useState<string>('');
  const [loadingPreview, setLoadingPreview] = useState(false);
  const [previewError, setPreviewError] = useState(false);
  const [zoom, setZoom] = useState(100);
  const [fullScreen, setFullScreen] = useState(false);
  const [pageNum, setPageNum] = useState(1);
  const [numPages, setNumPages] = useState(1);
  const [jumpSeq, setJumpSeq] = useState(0);
  const [collapsedDeeds, setCollapsedDeeds] = useState<Set<string>>(() => new Set());
  const [rotation, setRotation] = useState(0);
  const [confirming, setConfirming] = useState(false);
  const [reasonOpen, setReasonOpen] = useState(false);
  const [downloadingAll, setDownloadingAll] = useState(false);
  const [draggingCanvas, setDraggingCanvas] = useState(false);
  const panStateRef = useRef<{el: HTMLDivElement; startX: number; startY: number; scrollLeft: number; scrollTop: number} | null>(null);

  useEffect(() => {
    if (!draggingCanvas) return;
    const onMove = (e: MouseEvent) => {
      const s = panStateRef.current;
      if (!s) return;
      s.el.scrollLeft = s.scrollLeft - (e.clientX - s.startX);
      s.el.scrollTop = s.scrollTop - (e.clientY - s.startY);
    };
    const onUp = () => {
      panStateRef.current = null;
      setDraggingCanvas(false);
    };
    window.addEventListener('mousemove', onMove);
    window.addEventListener('mouseup', onUp);
    return () => {
      window.removeEventListener('mousemove', onMove);
      window.removeEventListener('mouseup', onUp);
    };
  }, [draggingCanvas]);

  const onCanvasMouseDown = (e: React.MouseEvent<HTMLDivElement>) => {
    if (e.button !== 0) return;
    const el = e.currentTarget;
    if (el.scrollWidth <= el.clientWidth && el.scrollHeight <= el.clientHeight) return;
    e.preventDefault();
    panStateRef.current = {
      el,
      startX: e.clientX,
      startY: e.clientY,
      scrollLeft: el.scrollLeft,
      scrollTop: el.scrollTop,
    };
    setDraggingCanvas(true);
  };

  useEffect(() => {
    if (allFiles.length && (!selectedFileId || !allFiles.some(f => f.id === selectedFileId))) {
      const cur = files.find(f => f.isCurrent) || files[files.length - 1] || historicalFiles[0];
      setSelectedFileId(cur?.id || null);
    }
  }, [allFiles, files, historicalFiles, selectedFileId]);

  const activeFile = useMemo(
    () => allFiles.find(f => f.id === selectedFileId) || files[files.length - 1] || historicalFiles[0] || null,
    [allFiles, files, historicalFiles, selectedFileId],
  );

  useEffect(() => {
    setRotation(0);
    setZoom(100);
    setPageNum(1);
    setNumPages(1);
  }, [activeFile?.id]);

  useEffect(() => {
    if (!fullScreen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        if (document.querySelector('.dd-decision-scrim')) return;
        e.stopPropagation();
        setFullScreen(false);
      }
    };
    window.addEventListener('keydown', onKeyDown, true);
    return () => window.removeEventListener('keydown', onKeyDown, true);
  }, [fullScreen]);

  // the file whose preview is wanted (a slower answer for an earlier choice is dropped) and the address held in memory
  const wanted = useRef<string | null>(null);
  const held = useRef('');
  const showPreview = useCallback((url: string) => {
    if (held.current) URL.revokeObjectURL(held.current);
    held.current = url;
    setPreviewUrl(url);
  }, []);

  const loadPreview = useCallback(
    async (fileId: string) => {
      setLoadingPreview(true);
      setPreviewError(false);
      const stillWanted = () => wanted.current === fileId;
      const failed = () => {
        if (!stillWanted()) return;
        showPreview('');
        setPreviewError(true);
      };
      try {
        const res = await api(`/files/${fileId}/url`);
        if (!res?.url) return failed();
        const probe = await fetch(res.url, {credentials: 'same-origin'});
        if (!probe.ok) return failed();
        const blob = await probe.blob();
        if (stillWanted()) showPreview(URL.createObjectURL(blob));
      } catch {
        failed();
      } finally {
        if (stillWanted()) setLoadingPreview(false);
      }
    },
    [showPreview],
  );

  useEffect(() => {
    wanted.current = activeFile?.id ?? null;
    if (!activeFile?.id) {
      showPreview('');
      return;
    }
    loadPreview(activeFile.id);
  }, [activeFile?.id, loadPreview, showPreview]);

  useEffect(
    () => () => {
      wanted.current = null;
      if (held.current) URL.revokeObjectURL(held.current);
      held.current = '';
    },
    [],
  );

  async function handleDownloadFile(fileId: string) {
    try {
      const res = await api(`/files/${fileId}/url?download=1`);
      if (res?.url) {
        const a = document.createElement('a');
        a.href = res.url;
        a.download = '';
        a.click();
      }
    } catch {
      // ignore
    }
  }

  // as recorded: it says why something was opened again; `approval` is how the document reads
  const recorded = row.check?.approval;
  const kept = keptApproved(recorded);
  const approval = documentApproval(recorded);
  const steps: any[] = approval?.steps || [];
  const totalSteps = steps.length;
  const approvedSteps = steps.filter((s: any) => s.status === 'APPROVED').length;
  const isOpened = openedAgain([...steps, ...(approval?.waitingSteps || [])]);
  const isRejected = !isOpened && !approval?.reopened && (approval?.state === 'REJECTED' || steps.some((s: any) => s.status === 'REJECTED' && !s.reopened));
  // its own approval is done, but it counts as approved only after this other one
  const waitingFor: string | undefined = approval?.waitingFor;
  const isApproved = !isOpened && !isRejected && !waitingFor && !approval?.reopened && (approval?.state === 'APPROVED' || (totalSteps > 0 && approvedSteps === totalSteps));
  const isInReview = !isOpened && !isApproved && !isRejected && approval?.state === 'IN_APPROVAL';
  const isWaiting = !!waitingFor && !isRejected && !isOpened;
  const formOnly = !!row.check?.blockManualUpload;
  const canSubmit = !!onRequestApproval && !!approval?.canRequest && !isInReview;
  const canReplace = !!onUpload && !isInReview && !formOnly && !row.check?.replaceLocked && !row.check?.addLocked;
  // only the FAP is one file that a new one replaces: any other document takes one more file, also beside a locked one
  const canAdd = !!onUpload && !isInReview && !formOnly && !row.check?.addLocked && !(row.code === 'FAP' && row.check?.replaceLocked);
  const isSubmitting = approvalBusy === row.chkId;
  // one file replaced by a new one (the old one goes to history when it was handed in): an open file of a checklist document; the signed FAP and
  // Pre-analysis replace their one file through their own screen, a stakeholder's file through its form
  const canReplaceFile = (f: any) =>
    !!onUpload && !isInReview && !formOnly && !row.check?.addLocked && !f.locked && !f.stakeholderId && row.code !== 'FAP' && row.code !== 'PREANALYSIS';
  // the button at the bottom replaces the document's one file; with several files each has its own Replace (and Add file adds one), so it is not shown
  const soleFile = files.length === 1 && canReplaceFile(files[0]) ? files[0] : null;
  const replaceSole = () => onUpload!(row.code, row.chkId, soleFile!.id);

  // opened again by the rejection of its stage or group: it keeps reading Approved (the rejected part says why)
  const statusText = isRejected
    ? 'Rejected'
    : isApproved || isOpened
      ? 'Approved'
      : isInReview
        ? 'In approval'
        : isWaiting
          ? `Waiting for ${waitingFor}`
          : row.check?.submitted
            ? 'Submitted'
            : 'Ready to submit';
  const statusPillClass = isRejected
    ? 'is-rejected'
    : isApproved || isOpened
      ? 'is-approved'
      : isInReview || isWaiting
        ? 'is-in-review'
        : '';

  // the approval levels as they stand for the chosen file (an earlier or reopened file keeps its historical Approved decisions; a new one has none yet)
  const paneSteps: any[] = fileSteps(recorded, activeFile?.approvalSteps || steps);
  // why the document type was opened again by a higher-level rejection, for the header pill dropdown only
  const openedSteps: any[] = [...(recorded?.steps || []), ...(recorded?.waitingSteps || []), ...((activeFile?.isActive !== false && activeFile?.approvalSteps) || [])];
  const hasReopenCause = (kept || isOpened) && reopenCauses(openedSteps).length > 0;
  // the same chain as on the Approvals tab; a file nobody was asked about reads as not submitted
  const chainOf = (list: any[]) => list.map((s, i) => ({...s, id: s.id || s.code || String(i), sortOrder: s.sortOrder ?? s.order ?? i + 1, decisions: s.decisions || []}));
  const chain = chainOf(paneSteps);
  const notAsked = chain.every(s => !s.status || s.status === 'NOT_STARTED');
  // approved on its own, held until another approval (the Document Comparison): that one's levels and notes are shown too
  const waitingChain = chainOf(fileSteps(recorded, (activeFile && files.some((f: any) => f.id === activeFile.id) && approval?.waitingSteps) || []));

  const deedGroups = stakeholderDeedGroups(files, row.code, application);
  const realDeedCount = deedGroups.filter(g => !g.isFallback).length;
  const activeOwner = deedGroups.flatMap(g => g.items.map(item => ({...item, deedTitle: g.title}))).find(item => item.file?.id === activeFile?.id);
  const toggleDeed = (key: string) =>
    setCollapsedDeeds(prev => {
      const next = new Set(prev);
      if (!next.delete(key)) next.add(key);
      return next;
    });

  const companyName = application?.customer?.companyName || application?.companyName || '';
  const appNumber = application?.applicationNumber || application?.application_number || '';
  const isPdf = isPdfFile(activeFile?.fileName, activeFile?.mimeType);
  const isImage = !isPdf && isImageDocumentFile(activeFile?.fileName, activeFile?.mimeType);
  const activeBadge = documentFileBadgeInfo(activeFile?.fileName, activeFile?.mimeType);

  const renderFile = (f: any, owner?: StakeholderFileEntry) => {
    const fBadge = documentFileBadgeInfo(f.fileName, f.mimeType);
    const fBadgeClass = fBadge.kind === 'pdf' ? '' : fBadge.kind === 'img' ? 'is-img' : 'is-doc';
    const active = activeFile?.id === f.id;
    const fStatus = String(f.approvalStatus || 'NOT_STARTED').toUpperCase();
    // A file whose own approval round was completely approved (even if the parent/scope was later reopened) keeps its historical Approved label;
    // only the document-type modal header carries the rejection notice.
    const rawOwnSteps: any[] = f.approvalSteps || [];
    const fileWasApproved = rawOwnSteps.length > 0 && rawOwnSteps.every((s: any) => s.reopened || s.status === 'APPROVED');
    const fRunning = fStatus === 'IN_APPROVAL' || !!rawOwnSteps.some((s: any) => s.status === 'PENDING');
    const fApproved =
      !fRunning &&
      (fileWasApproved ||
        ((!rawOwnSteps.length || rawOwnSteps.every((s: any) => !s.status || s.status === 'NOT_STARTED')) &&
          (fStatus === 'APPROVED' || f.approvalOutcome === 'APPROVED')));
    const fRejected = !fRunning && !fApproved && (fStatus === 'REJECTED' || f.approvalOutcome === 'REJECTED' || rawOwnSteps.some((s: any) => s.status === 'REJECTED' && !s.reopened));
    const fSubmitted = fApproved || fRejected || fRunning || !!rawOwnSteps.some((s: any) => s.status && s.status !== 'NOT_STARTED');
    const badgeMeta =
      waitingFor && fApproved && !isOpened && !isRejected
        ? {label: `Waiting for ${waitingFor}`, bg: '#fef3c7', color: '#b45309'}
        : fApproved
          ? {label: f.approvedAt ? `Approved on ${formatShortDate(f.approvedAt)}` : 'Approved', bg: '#dcfce7', color: '#15803d'}
          : fRejected
            ? {label: 'Rejected', bg: '#fee2e2', color: '#b91c1c'}
            : fRunning
              ? {label: 'In approval', bg: '#fef3c7', color: '#b45309'}
              : approval?.again || files.some((x: any) => x.approvalStatus === 'APPROVED')
                ? {label: 'Not submitted', bg: '#ffedd5', color: '#c2410c'}
                : row.check?.submitted
                  ? {label: 'Submitted', bg: '#dbeafe', color: '#1d4ed8'}
                  : {label: 'Ready to submit', bg: '#dbeafe', color: '#1d4ed8'};
    return (
      <button
        key={f.id}
        type="button"
        className={`doc-inspect-file-item ${active ? 'is-active' : ''}`}
        onClick={() => setSelectedFileId(f.id)}
      >
        <span className={`doc-inspect-file-badge ${fBadgeClass}`}>
          {fBadge.label}
        </span>
        <div style={{minWidth: 0, flex: 1}}>
          {owner ? (
            <>
              <div className="doc-inspect-file-owner-row">
                <span className="doc-inspect-file-name" title={owner.stakeholderName}>
                  {owner.stakeholderName}
                </span>
                {owner.docKind !== 'Other' && (
                  <span className={`doc-inspect-kind-chip is-${owner.docKind.toLowerCase().replace(/[^a-z]/g, '')}`}>{owner.docKind}</span>
                )}
              </div>
              <div className="doc-inspect-file-size" title={f.fileName}>
                {f.fileName}, {formatBytes(f.fileSize)}
              </div>
            </>
          ) : (
            <>
              <div className="doc-inspect-file-name">{f.fileName}</div>
              <div className="doc-inspect-file-size">{formatBytes(f.fileSize, {style: 'units', placeholder: '—'})}</div>
            </>
          )}
          <div style={{marginTop: 3}}>
            <span
              style={{
                display: 'inline-block',
                fontSize: 10,
                fontWeight: 700,
                padding: '1px 6px',
                borderRadius: 999,
                background: badgeMeta.bg,
                color: badgeMeta.color,
              }}
            >
              {badgeMeta.label}
            </span>
          </div>
        </div>
        {canReplaceFile(f) && (
          <span
            role="button"
            tabIndex={0}
            title="Replace this file"
            style={{display: 'inline-flex', alignItems: 'center', justifyContent: 'center', padding: 4, borderRadius: 6, color: '#00285a', flexShrink: 0, cursor: 'pointer'}}
            onClick={e => {
              e.stopPropagation();
              onUpload!(row.code, row.chkId, f.id);
            }}
            onKeyDown={e => {
              if (e.key === 'Enter' || e.key === ' ') {
                e.preventDefault();
                e.stopPropagation();
                onUpload!(row.code, row.chkId, f.id);
              }
            }}
          >
            <RefreshCw size={13} />
          </span>
        )}
        {onDelete && !isInReview && !fSubmitted && fStatus !== 'APPROVED' && !f.locked && (
          <span
            role="button"
            tabIndex={0}
            title="Delete file"
            style={{
              display: 'inline-flex',
              alignItems: 'center',
              justifyContent: 'center',
              padding: 4,
              borderRadius: 6,
              color: deletingFileId === f.id ? '#94a3b8' : '#dc2626',
              flexShrink: 0,
              cursor: deletingFileId === f.id ? 'not-allowed' : 'pointer',
            }}
            onClick={e => {
              e.stopPropagation();
              if (deletingFileId === f.id) return;
              onDelete(f.id, row.code);
            }}
            onKeyDown={e => {
              if (e.key === 'Enter' || e.key === ' ') {
                e.preventDefault();
                e.stopPropagation();
                if (deletingFileId !== f.id) {
                  onDelete(f.id, row.code);
                }
              }
            }}
          >
            <Trash2 size={13} />
          </span>
        )}
      </button>
    );
  };

  return (
    <div className="doc-inspect-scrim" onMouseDown={e => e.target === e.currentTarget && onClose()}>
      <div className="doc-inspect-modal" role="dialog" aria-modal="true" aria-label={row.name}>
        {/* Header */}
        <div className="doc-inspect-head">
          <div className="doc-inspect-head-top">
            <div style={{minWidth: 0}}>
              <div className="doc-inspect-title-row">
                <h2 className="doc-inspect-title">{row.name}</h2>
                <span className={`doc-inspect-pill ${statusPillClass}`}>
                    • {statusText}
                    {approval?.inheritedFrom ? ` (via ${approval.inheritedFrom.label})` : waitingFor && (isRejected || isOpened) ? ` (via ${waitingFor})` : ''}
                  </span>
                {kept && hasReopenCause && (() => {
                  const c = reopenCauses(openedSteps)[0];
                  return (
                    <button
                      type="button"
                      className="doc-inspect-pill is-rejected"
                      aria-expanded={reasonOpen}
                      onClick={() => setReasonOpen(v => !v)}
                      style={{border: 0, cursor: 'pointer', display: 'inline-flex', alignItems: 'center', gap: 5, fontFamily: 'inherit'}}
                    >
                      <span>• {stageTitle(recorded.inheritedFrom.label)} rejected (by {c.by})</span>
                      <ChevronDown size={13} style={{transform: reasonOpen ? 'rotate(180deg)' : 'none', transition: 'transform 0.16s ease'}} />
                    </button>
                  );
                })()}
              </div>
              <p className="doc-inspect-sub">
                {companyName}
                {appNumber ? `, ${appNumber}` : ''}
                {activeFile?.createdAt ? `, uploaded ${formatShortDate(activeFile.createdAt)}` : ''}
              </p>
            </div>
            <div className="doc-inspect-head-actions">
              {files.length > 0 && (onDownloadAll || application?.id) && (
                <button
                  type="button"
                  className="doc-inspect-btn"
                  disabled={downloadingAll}
                  onClick={async () => {
                    if (onDownloadAll) {
                      onDownloadAll();
                      return;
                    }
                    if (!application?.id) return;
                    setDownloadingAll(true);
                    try {
                      await downloadChecklistZip(application.id);
                    } finally {
                      setDownloadingAll(false);
                    }
                  }}
                >
                  <Download size={14} />
                  <span>{downloadingAll ? 'Preparing ZIP...' : 'Download all'}</span>
                </button>
              )}
              <button type="button" className="icon-button" onClick={onClose} aria-label="Close">
                <X size={18} />
              </button>
            </div>
          </div>
          {hasReopenCause && reasonOpen && (
            <ReopenedDetails
              steps={openedSteps}
              stage={kept ? recorded.inheritedFrom.label : undefined}
              actionLabel={!kept ? waitingFor || recorded?.inheritedFrom?.label || row.name : undefined}
            />
          )}
          <UploadError message={error} style={{marginTop: 0}} />
        </div>

        {/* 3-Pane Body */}
        <div className="doc-inspect-body">
          {/* Left: Files */}
          <div className="doc-inspect-files-pane">
            <div className="doc-inspect-section-label">
              FILES ({files.length})
              {deedGroups.length > 0 && (
                <span className="doc-inspect-deeds-badge">
                  , {realDeedCount} {realDeedCount === 1 ? 'deed' : 'deeds'}
                </span>
              )}
            </div>
            {deedGroups.length > 0 ? (
              <div className="doc-inspect-deed-list">
                {deedGroups.map(group => {
                  const isOpen = !collapsedDeeds.has(group.key);
                  return (
                    <div key={group.key} className="doc-inspect-deed-group">
                      <button type="button" className="doc-inspect-deed-head" aria-expanded={isOpen} onClick={() => toggleDeed(group.key)}>
                        <div className="doc-inspect-deed-top">
                          <div className="doc-inspect-deed-title-wrap">
                            <span className={`doc-inspect-deed-type ${group.isFallback ? 'is-fallback' : ''}`}>{group.kindLabel}</span>
                            <span className="doc-inspect-deed-title" title={group.title}>
                              {group.title}
                            </span>
                          </div>
                          {isOpen ? <ChevronDown size={13} /> : <ChevronRight size={13} />}
                        </div>
                        <div className="doc-inspect-deed-counts">
                          <span className="doc-inspect-count-pill is-total">
                            {group.counts.total} {group.counts.total === 1 ? 'doc' : 'docs'}
                          </span>
                          {group.breakdownParts.map(part => (
                            <span key={part.label} className={`doc-inspect-count-pill is-${part.tone}${part.count === 0 ? ' is-zero' : ''}`}>
                              {part.count} {part.label}
                            </span>
                          ))}
                        </div>
                      </button>
                      {isOpen && (
                        <div className="doc-inspect-deed-body">
                          {group.items.length === 0 ? (
                            <div className="doc-inspect-deed-empty">No stakeholder document uploaded</div>
                          ) : (
                            group.items.map(item => renderFile(item.file, item))
                          )}
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            ) : (
              files.map((f: any) => renderFile(f))
            )}
            {canAdd && onUpload && (
              <button
                type="button"
                className="doc-inspect-add-btn"
                onClick={() => onUpload(row.code, row.chkId)}
              >
                <Plus size={14} />
                <span>Add file</span>
              </button>
            )}

            {historicalFiles.length > 0 && (
              <>
                {/* a drawer: earlier files stay out of the way until they are asked for */}
                <button
                  type="button"
                  className="doc-inspect-section-label"
                  aria-expanded={showHistory}
                  onClick={() => setShowHistory(v => !v)}
                  style={{marginTop: 16, display: 'flex', alignItems: 'center', gap: 6, width: '100%', background: 'transparent', border: 0, padding: '6px 0', cursor: 'pointer'}}
                >
                  <ChevronRight size={13} style={{transform: showHistory ? 'rotate(90deg)' : 'none'}} />
                  <span>HISTORICAL ({historicalFiles.length})</span>
                </button>
                {showHistory && historicalFiles.map((f: any) => {
                  const fBadge = documentFileBadgeInfo(f.fileName, f.mimeType);
                  const fBadgeClass = fBadge.kind === 'pdf' ? '' : fBadge.kind === 'img' ? 'is-img' : 'is-doc';
                  const active = activeFile?.id === f.id;
                  const fStatus = String(f.approvalStatus || '').toUpperCase();
                  const ownSteps: any[] = fileSteps(recorded, f.approvalSteps || []);
                  const histBadge =
                    fStatus === 'APPROVED' || f.approvalOutcome === 'APPROVED' || (ownSteps.length > 0 && ownSteps.every((s: any) => s.status === 'APPROVED'))
                      ? {label: f.approvedAt ? `Approved on ${formatShortDate(f.approvedAt)}` : 'Approved', bg: '#dcfce7', color: '#15803d'}
                      : fStatus === 'REJECTED' || f.approvalOutcome === 'REJECTED'
                        ? {label: 'Rejected', bg: '#fee2e2', color: '#b91c1c'}
                        // a replaced file stays as history only when it was handed in (a file replaced before that is deleted), so without a decision it was submitted
                        : {label: 'Submitted', bg: '#dbeafe', color: '#1d4ed8'};
                  return (
                    <button
                      key={f.id}
                      type="button"
                      className={`doc-inspect-file-item ${active ? 'is-active' : ''}`}
                      style={{opacity: active ? 1 : 0.78, border: `1px dashed ${active ? '#93c5fd' : '#cbd5e1'}`, filter: active ? 'none' : 'grayscale(0.6)'}}
                      onClick={() => setSelectedFileId(f.id)}
                    >
                      <span className={`doc-inspect-file-badge ${fBadgeClass}`}>
                        {fBadge.label}
                      </span>
                      <div style={{minWidth: 0, flex: 1}}>
                        <div className="doc-inspect-file-name">{f.fileName}</div>
                        <div className="doc-inspect-file-size">{formatBytes(f.fileSize, {style: 'units', placeholder: '—'})}</div>
                        <div style={{marginTop: 3}}>
                          <span
                            style={{
                              display: 'inline-block',
                              fontSize: 10,
                              fontWeight: 700,
                              padding: '1px 6px',
                              borderRadius: 999,
                              background: histBadge.bg,
                              color: histBadge.color,
                            }}
                          >
                            {histBadge.label}
                          </span>
                        </div>
                      </div>
                    </button>
                  );
                })}
              </>
            )}
          </div>

          {/* Center: Preview */}
          <div className="doc-inspect-preview-pane">
            <div className="doc-inspect-preview-toolbar">
              <div style={{display: 'flex', alignItems: 'center', gap: 10, minWidth: 0}}>
                <span style={{fontWeight: 600, color: '#0f172a', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap'}}>
                  {activeFile?.fileName || 'Not uploaded'}
                </span>
              </div>
              <div style={{display: 'flex', alignItems: 'center', gap: 6}}>
                {activeFile && (
                  <button
                    type="button"
                    className="doc-inspect-btn"
                    style={{padding: '5px 8px'}}
                    onClick={() => setFullScreen(true)}
                    title="Full screen"
                    aria-label="Enter full screen"
                  >
                    <Maximize2 size={13} />
                  </button>
                )}
                <div className="doc-inspect-zoom-group">
                  <button
                    type="button"
                    className="doc-inspect-pager-btn"
                    onClick={() => setZoom(z => Math.max(50, z - 25))}
                    title="Zoom out"
                  >
                    <Minus size={12} />
                  </button>
                  <span style={{fontSize: 12, fontWeight: 600, minWidth: 42, textAlign: 'center', color: '#0f172a'}}>
                    {zoom === 100 ? 'Fit page' : `${zoom}%`}
                  </span>
                  <button
                    type="button"
                    className="doc-inspect-pager-btn"
                    onClick={() => setZoom(z => Math.min(200, z + 25))}
                    title="Zoom in"
                  >
                    <Plus size={12} />
                  </button>
                </div>
                {activeFile && (
                  <button
                    type="button"
                    className="doc-inspect-btn"
                    style={{padding: '5px 8px'}}
                    onClick={() => setRotation(r => (r + 90) % 360)}
                    title="Rotate right 90°"
                  >
                    <RotateCw size={13} />
                  </button>
                )}
                {activeFile && (
                  <button
                    type="button"
                    className="doc-inspect-btn"
                    style={{padding: '5px 8px'}}
                    onClick={() => setRotation(r => (r + 270) % 360)}
                    title="Rotate left 90°"
                  >
                    <RotateCcw size={13} />
                  </button>
                )}
              </div>
            </div>

            <div
              className="doc-inspect-preview-canvas"
              onMouseDown={onCanvasMouseDown}
              style={{
                cursor: draggingCanvas ? 'grabbing' : (isImage || isPdf) && previewUrl && !previewError && zoom > 100 ? 'grab' : undefined,
                userSelect: draggingCanvas ? 'none' : undefined,
              }}
            >
              {loadingPreview ? (
                <div style={{color: '#64748b', fontSize: 13}}>Loading preview...</div>
              ) : isPdf && previewUrl && !previewError ? (
                <PdfPageCanvas
                  url={previewUrl}
                  pageNum={pageNum}
                  jumpSeq={0}
                  zoom={zoom}
                  rotation={rotation}
                  onNumPages={n => setNumPages(Math.max(1, n))}
                  onError={() => setPreviewError(true)}
                />
              ) : isImage && previewUrl && !previewError ? (
                <img
                  src={previewUrl}
                  alt={activeFile?.fileName || 'Document preview'}
                  draggable={false}
                  className="doc-inspect-preview-img"
                  style={{width: `${zoom}%`, transform: rotation ? `rotate(${rotation}deg)` : undefined}}
                  onError={() => setPreviewError(true)}
                />
              ) : (
                <div style={{textAlign: 'center', color: '#64748b', fontSize: 13}}>
                  <FileText size={28} style={{margin: '0 auto 8px', color: '#94a3b8'}} />
                  <div>
                    {activeFile && !isPdf && !isImage
                      ? `Preview is not available for ${activeBadge.label} files.`
                      : 'Unable to preview this file.'}
                  </div>
                  {activeFile && (
                    <button
                      type="button"
                      className="doc-inspect-btn"
                      style={{marginTop: 10}}
                      onClick={() => handleDownloadFile(activeFile.id)}
                    >
                      <Download size={13} />
                      <span>Download file</span>
                    </button>
                  )}
                </div>
              )}
            </div>
          </div>

          {/* Right: File Meta & Approver Stepper + Footer */}
          <div className="doc-inspect-right-pane">
            <div className="doc-inspect-right-scroll">
              {activeFile && (
                <div className="doc-inspect-meta-block">
                  <div className="doc-inspect-section-label">THIS FILE</div>
                  <div className="doc-inspect-meta-title">{activeFile.fileName}</div>
                  {activeOwner && (
                    <div className="doc-inspect-meta-sub" style={{color: '#1e293b', fontWeight: 600}}>
                      {activeOwner.deedTitle} - {activeOwner.stakeholderName}
                      {activeOwner.docKind !== 'Other' ? ` (${activeOwner.docKind})` : ''}
                    </div>
                  )}
                  <div className="doc-inspect-meta-sub">
                    {isPdf ? 'PDF document' : isImage ? 'Image' : `${activeBadge.label} file`}, {formatBytes(activeFile.fileSize, {style: 'units', placeholder: '—'})}
                  </div>
                  {(activeFile.uploadedBy || activeFile.createdAt) && (
                    <div className="doc-inspect-meta-sub">
                      Uploaded{activeFile.uploadedBy ? ` by ${activeFile.uploadedBy}` : ''}
                      {activeFile.createdAt ? `, ${formatShortDate(activeFile.createdAt)}` : ''}
                    </div>
                  )}
                  <button
                    type="button"
                    className="doc-inspect-dl-link"
                    onClick={() => handleDownloadFile(activeFile.id)}
                  >
                    Download this file
                  </button>
                </div>
              )}

              <div>
                <div className="doc-inspect-section-label" style={{marginBottom: 10}}>
                  APPROVAL CHAIN (THIS FILE)
                </div>
                {chain.length > 0 ? (
                  <ApprovalChain compact steps={chain} notSubmitted={notAsked} notice={activeFile?.isActive === false ? 'past' : 'none'} />
                ) : (
                  <div className="doc-inspect-meta-sub">No approval needed for this document.</div>
                )}
                {waitingChain.length > 0 && (
                  <>
                    <div className="doc-inspect-section-label" style={{margin: '18px 0 10px'}}>
                      {String(waitingFor || '').toUpperCase()}
                    </div>
                    <ApprovalChain compact steps={waitingChain} notice="none" />
                  </>
                )}
              </div>
            </div>

            {/* Footer: Decision actions (when reviewing) or Replace + Submit for approval */}
            <div className={`doc-inspect-right-footer${canDecide && onApprove && onReject ? ' is-decision-footer' : ''}`}>
              {canDecide && onApprove && onReject ? (
                <>
                  <button
                    type="button"
                    className="doc-inspect-btn doc-inspect-btn--reject"
                    disabled={decisionBusy}
                    onClick={onReject}
                  >
                    <X size={13} strokeWidth={2.5} />
                    <span>Reject</span>
                  </button>
                  <button
                    type="button"
                    className="doc-inspect-btn doc-inspect-btn--approve"
                    disabled={decisionBusy}
                    onClick={onApprove}
                  >
                    <Check size={13} strokeWidth={2.5} />
                    <span>Approve</span>
                  </button>
                </>
              ) : canSubmit ? (
                <>
                  {canReplace && soleFile && (
                    <button
                      type="button"
                      className="doc-inspect-btn"
                      disabled={isSubmitting}
                      onClick={replaceSole}
                    >
                      <RefreshCw size={13} />
                      <span>Replace</span>
                    </button>
                  )}
                  <button
                    type="button"
                    className="doc-inspect-btn doc-inspect-btn--primary"
                    disabled={isSubmitting}
                    onClick={() => setConfirming(true)}
                  >
                    <Send size={13} />
                    <span>{isSubmitting ? 'Submitting...' : 'Submit for approval'}</span>
                  </button>
                </>
              ) : isApproved && !kept ? (
                <div style={{display: 'flex', alignItems: 'center', justifyContent: 'space-between', width: '100%', gap: 8}}>
                  <span className="doc-inspect-locked-note">
                    <CheckSquare size={14} />
                    <span>Approved and locked</span>
                  </span>
                  {canReplace && soleFile && (
                    <button
                      type="button"
                      className="doc-inspect-btn"
                      onClick={replaceSole}
                    >
                      <RefreshCw size={13} />
                      <span>Re-upload</span>
                    </button>
                  )}
                </div>
              ) : isWaiting ? (
                <div style={{display: 'flex', alignItems: 'center', justifyContent: 'space-between', width: '100%', gap: 8}}>
                  <span className="doc-inspect-locked-note">
                    <Clock size={14} color="#d97706" />
                    <span>Waiting for {waitingFor}</span>
                  </span>
                  {canReplace && soleFile && (
                    <button type="button" className="doc-inspect-btn" onClick={replaceSole}>
                      <RefreshCw size={13} />
                      <span>Re-upload</span>
                    </button>
                  )}
                </div>
              ) : isInReview ? (
                <span className="doc-inspect-locked-note">
                  <Clock size={14} color="#d97706" />
                  <span>In approval ({approvedSteps}/{totalSteps})</span>
                </span>
              ) : (
                canReplace && soleFile && (
                  <button
                    type="button"
                    className="doc-inspect-btn"
                    onClick={replaceSole}
                  >
                    <RefreshCw size={13} />
                    <span>Replace</span>
                  </button>
                )
              )}
            </div>
          </div>
        </div>
      </div>
      {confirming && (
        <SubmitApprovalConfirmModal
          title="Submit for approval?"
          documentName={row.name}
          files={files.map((f: any) => f.fileName)}
          steps={steps}
          busy={isSubmitting}
          onClose={() => setConfirming(false)}
          onConfirm={async () => {
            const done = await onRequestApproval?.(row);
            setConfirming(false);
            if (done !== false) onClose();
          }}
        />
      )}
      {fullScreen && (
        <div className="doc-inspect-fs-overlay" role="dialog" aria-modal="true" aria-label={`${row.name} full screen`}>
          <div className="doc-inspect-fs-bar">
            <div className="doc-inspect-fs-title-wrap">
              <span className="doc-inspect-fs-title">{row.name}</span>
              <span className="doc-inspect-fs-sub">
                {[companyName, appNumber].filter(Boolean).join(' - ')}
              </span>
            </div>

            <div className="doc-inspect-fs-zoom">
              {isPdf && numPages > 1 && (
                <button
                  type="button"
                  className="doc-inspect-fs-icon-btn"
                  disabled={pageNum <= 1}
                  onClick={() => {
                    setPageNum(p => Math.max(1, p - 1));
                    setJumpSeq(s => s + 1);
                  }}
                  title="Previous page"
                >
                  <ChevronLeft size={13} />
                </button>
              )}
              <button
                type="button"
                className="doc-inspect-fs-icon-btn"
                onClick={() => setZoom(z => Math.max(50, z - 25))}
                title="Zoom out"
              >
                <Minus size={12} />
              </button>
              <span style={{minWidth: 82, textAlign: 'center'}}>
                {zoom === 100 ? 'Fit page' : `${zoom}%`}
                {isPdf ? ` - ${pageNum} / ${numPages}` : ' - 1 / 1'}
              </span>
              <button
                type="button"
                className="doc-inspect-fs-icon-btn"
                onClick={() => setZoom(z => Math.min(200, z + 25))}
                title="Zoom in"
              >
                <Plus size={12} />
              </button>
              {isPdf && numPages > 1 && (
                <button
                  type="button"
                  className="doc-inspect-fs-icon-btn"
                  disabled={pageNum >= numPages}
                  onClick={() => {
                    setPageNum(p => Math.min(numPages, p + 1));
                    setJumpSeq(s => s + 1);
                  }}
                  title="Next page"
                >
                  <ChevronRight size={13} />
                </button>
              )}
            </div>

            <div className="doc-inspect-fs-actions">
              <button type="button" className="doc-inspect-fs-exit" onClick={() => setFullScreen(false)}>
                <Minimize2 size={13} />
                <span>Exit full screen</span>
              </button>
              {canDecide && onApprove && onReject && (
                <>
                  <span className="doc-inspect-fs-divider" aria-hidden="true" />
                  <button
                    type="button"
                    className="doc-inspect-fs-reject"
                    disabled={decisionBusy}
                    onClick={onReject}
                  >
                    <X size={13} strokeWidth={2.5} />
                    <span>Reject</span>
                  </button>
                  <button
                    type="button"
                    className="doc-inspect-fs-approve"
                    disabled={decisionBusy}
                    onClick={onApprove}
                  >
                    <Check size={13} strokeWidth={2.5} />
                    <span>Approve</span>
                  </button>
                </>
              )}
            </div>
          </div>

          <div
            className="doc-inspect-fs-canvas"
            onMouseDown={onCanvasMouseDown}
            style={{
              cursor: draggingCanvas ? 'grabbing' : (isImage || isPdf) && previewUrl && !previewError && zoom > 100 ? 'grab' : undefined,
              userSelect: draggingCanvas ? 'none' : undefined,
            }}
          >
            {loadingPreview ? (
              <div style={{color: '#94a3b8', fontSize: 13, margin: 'auto'}}>Loading preview...</div>
            ) : isPdf && previewUrl && !previewError ? (
              <PdfPageCanvas
                url={previewUrl}
                pageNum={pageNum}
                jumpSeq={jumpSeq}
                zoom={zoom}
                rotation={rotation}
                fitMode="page"
                onNumPages={n => setNumPages(Math.max(1, n))}
                onVisiblePageChange={setPageNum}
                onError={() => setPreviewError(true)}
              />
            ) : isImage && previewUrl && !previewError ? (
              <img
                src={previewUrl}
                alt={activeFile?.fileName || 'Document preview'}
                draggable={false}
                style={{width: zoom === 100 ? 'auto' : `${zoom}%`, maxHeight: zoom === 100 ? 'calc(100vh - 110px)' : undefined, margin: 'auto', transform: rotation ? `rotate(${rotation}deg)` : undefined}}
                onError={() => setPreviewError(true)}
              />
            ) : (
              <div style={{textAlign: 'center', color: '#94a3b8', fontSize: 13, margin: 'auto'}}>
                <FileText size={32} style={{margin: '0 auto 10px'}} />
                <div>Preview is not available for this file.</div>
              </div>
            )}
          </div>

          <div className="doc-inspect-fs-hint">Esc to exit full screen</div>
        </div>
      )}
    </div>
  );
}
