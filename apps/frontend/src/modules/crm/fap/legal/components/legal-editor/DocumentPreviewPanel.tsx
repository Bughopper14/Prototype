/** White preview panel of the deed editor (deed file, KTP photo): title, file name, Close button, the file, one hint line. */
import {PdfPageCanvas} from '@/modules/crm/documents/components/checklist/PdfPageCanvas';
import {api} from '@/shared/lib/api';
import {documentFileBadgeInfo, isImageDocumentFile} from '@liugong/shared';
import {ChevronLeft, ChevronRight} from 'lucide-react';
import {useEffect, useState} from 'react';
import {createPortal} from 'react-dom';

export function DocumentPreviewPanel({
  title,
  fileName,
  mime,
  url,
  fileId,
  hint,
  closeLabel = 'Close preview',
  drawerWidth = 540,
  onClose,
  onPrev,
  onNext,
  position,
}: {
  title: string;
  fileName: string;
  mime?: string;
  /** The file to show; when only `fileId` is given the address is asked from the server. */
  url?: string;
  fileId?: string;
  hint?: string;
  closeLabel?: string;
  /** Width of the drawer the preview opens from: the panel sits in the page beside it and leaves the drawer visible. */
  drawerWidth?: number;
  onClose: () => void;
  /** Several files in one preview (KTP + NPWP): arrows step between them, `position` reads like "1 of 2". */
  onPrev?: () => void;
  onNext?: () => void;
  position?: string;
}) {
  const [fetched, setFetched] = useState('');
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    if (url || !fileId) return;
    let live = true;
    setFailed(false);
    api(`/files/${fileId}/url`)
      .then((res: any) => {
        if (!live) return;
        if (res?.url) setFetched(res.url);
        else setFailed(true);
      })
      .catch(() => live && setFailed(true));
    return () => {
      live = false;
    };
  }, [url, fileId]);

  useEffect(() => {
    // captured first: Escape closes the preview only, not the drawer behind it
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return;
      e.stopPropagation();
      onClose();
    };
    const onArrow = (e: KeyboardEvent) => {
      const t = e.target as HTMLElement | null;
      if (t && /^(INPUT|TEXTAREA|SELECT)$/.test(t.tagName)) return;
      if (e.key === 'ArrowLeft' && onPrev) onPrev();
      if (e.key === 'ArrowRight' && onNext) onNext();
    };
    window.addEventListener('keydown', onKey, true);
    window.addEventListener('keydown', onArrow);
    return () => {
      window.removeEventListener('keydown', onKey, true);
      window.removeEventListener('keydown', onArrow);
    };
  }, [onClose, onPrev, onNext]);

  const src = url || fetched;
  const isPdf = /pdf/i.test(mime || '') || /\.pdf($|\?)/i.test(fileName) || /^data:application\/pdf/i.test(src);
  const isImage = !isPdf && (isImageDocumentFile(fileName, mime) || /^data:image\//i.test(src));
  const badge = documentFileBadgeInfo(fileName, mime);

  return createPortal(
    <div
      className="doc-preview-scrim"
      style={{right: `min(${drawerWidth}px, 96vw)`}}
      role="dialog"
      aria-modal="true"
      aria-label={title}
      onClick={onClose}
    >
      <div className="doc-preview-panel" onClick={e => e.stopPropagation()}>
        <header className="doc-preview-head">
          <div>
            <h3>{title}</h3>
            <small>
              {fileName}
              {position ? `  (${position})` : ''}
            </small>
          </div>
          <button type="button" className="r1-btn-outline sm doc-preview-close" onClick={onClose}>
            {closeLabel}
          </button>
        </header>
        <div className="doc-preview-stage">
          {onPrev && (
            <button type="button" className="doc-preview-arrow left" aria-label="Previous file" onClick={onPrev}>
              <ChevronLeft size={20} />
            </button>
          )}
          {onNext && (
            <button type="button" className="doc-preview-arrow right" aria-label="Next file" onClick={onNext}>
              <ChevronRight size={20} />
            </button>
          )}
          {!src && !failed ? (
            <p className="doc-preview-note">Loading the file...</p>
          ) : failed ? (
            <p className="doc-preview-note">The file could not be opened.</p>
          ) : isPdf ? (
            // drawn by pdf.js, not the browser's viewer: no toolbar or side panel in any browser
            <div className="doc-preview-pdf">
              <PdfPageCanvas
                url={src}
                pageNum={1}
                jumpSeq={0}
                zoom={100}
                rotation={0}
                onNumPages={() => {}}
                onError={() => setFailed(true)}
              />
            </div>
          ) : isImage ? (
            <img src={src} alt={fileName} className="doc-preview-image" />
          ) : (
            <p className="doc-preview-note">
              A preview is not available for {badge.label} files.{' '}
              <a href={src} target="_blank" rel="noreferrer" download={fileName}>
                Download the file
              </a>
            </p>
          )}
        </div>
        {hint && <footer className="doc-preview-foot">{hint}</footer>}
      </div>
    </div>,
    document.body,
  );
}
