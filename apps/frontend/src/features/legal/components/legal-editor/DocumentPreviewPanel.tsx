/** White preview panel of the deed editor (deed file, KTP photo): title, file name, Close button, the file, one hint line. */
import {api} from '@/shared/lib/api';
import {documentFileBadgeInfo, isImageDocumentFile} from '@liugong/shared';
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
    window.addEventListener('keydown', onKey, true);
    return () => window.removeEventListener('keydown', onKey, true);
  }, [onClose]);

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
            <small>{fileName}</small>
          </div>
          <button type="button" className="r1-btn-outline sm doc-preview-close" onClick={onClose}>
            {closeLabel}
          </button>
        </header>
        <div className="doc-preview-stage">
          {!src && !failed ? (
            <p className="doc-preview-note">Loading the file...</p>
          ) : failed ? (
            <p className="doc-preview-note">The file could not be opened.</p>
          ) : isPdf ? (
            <iframe src={src} title={title} className="doc-preview-frame" />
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
