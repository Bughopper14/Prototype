/** The centered preview of an identity file (KTP, NPWP ...) from the contact drawer of the customer page (REDESIGN.svg, Contacts C3). */
import {PdfPageCanvas} from '@/modules/crm/documents/components/checklist/PdfPageCanvas';
import {isImageDocumentFile} from '@liugong/shared';
import {X} from 'lucide-react';
import {useEffect, useState} from 'react';
import {createPortal} from 'react-dom';
import type {PersonDoc} from './contact-fields';

export function ContactDocPreview({doc, subtitle, onClose}: {doc: PersonDoc; subtitle: string; onClose: () => void}) {
  const [pages, setPages] = useState(0);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    // captured first: Escape closes the preview only, not the drawer under it
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return;
      e.stopPropagation();
      onClose();
    };
    window.addEventListener('keydown', onKey, true);
    return () => window.removeEventListener('keydown', onKey, true);
  }, [onClose]);

  const isPdf = /pdf/i.test(doc.mime || '') || /\.pdf($|\?)/i.test(doc.fileName) || /^data:application\/pdf/i.test(doc.url);
  const isImage = !isPdf && (isImageDocumentFile(doc.fileName, doc.mime) || /^data:image\//i.test(doc.url));

  return createPortal(
    <div className="cdv-preview-scrim" role="dialog" aria-modal="true" aria-label={doc.fileName} onClick={onClose}>
      <div className="cdv-preview" onClick={e => e.stopPropagation()}>
        <header className="cdv-preview-head">
          <div>
            <h3>{doc.fileName}</h3>
            <p>{subtitle}</p>
          </div>
          <button type="button" className="cdv-drawer-close" onClick={onClose} aria-label="Close preview">
            <X size={18} />
          </button>
        </header>
        <div className="cdv-preview-stage">
          {failed ? (
            <p className="cdv-preview-note">The file could not be opened.</p>
          ) : isPdf ? (
            <div className="cdv-preview-pdf">
              <PdfPageCanvas url={doc.url} pageNum={1} jumpSeq={0} zoom={100} rotation={0} onNumPages={setPages} onError={() => setFailed(true)} />
            </div>
          ) : isImage ? (
            <img src={doc.url} alt={doc.fileName} className="cdv-preview-image" onError={() => setFailed(true)} />
          ) : (
            <p className="cdv-preview-note">
              A preview is not available for {doc.badge.label} files.{' '}
              <a href={doc.url} target="_blank" rel="noreferrer" download={doc.fileName}>
                Download the file
              </a>
            </p>
          )}
        </div>
        {isPdf && pages > 0 && !failed && <footer className="cdv-preview-foot">{pages === 1 ? 'Page 1 of 1' : `${pages} pages`}</footer>}
      </div>
    </div>,
    document.body,
  );
}
