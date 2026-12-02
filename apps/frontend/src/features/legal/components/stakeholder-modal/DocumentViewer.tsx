/** Document pane: image / PDF viewer or empty dropzone. */
import {AlertCircle, FileText, RotateCw, Sparkles, Upload, ZoomIn, ZoomOut} from 'lucide-react';
import {isImageDocumentFile, isPdfFile} from '@liugong/shared';

import {useStakeholderModalContext} from '@/features/legal/components/stakeholder-modal/StakeholderModalContext';

export function DocumentViewer() {
  const {
    editorLocked,
    docType,
    zoom,
    setZoom,
    rotation,
    setRotation,
    currentAsset,
    handleUploadDoc,
    docTitles,
    uploadError,
    currentAcceptAttr,
    currentAcceptLabel,
  } = useStakeholderModalContext();
  const isPdf =
    isPdfFile(currentAsset.fileName, currentAsset.mime) ||
    /\.pdf(\?|#|$)/i.test(String(currentAsset.url || '')) ||
    String(currentAsset.url || '').startsWith('data:application/pdf');
  const isImage = !isPdf && isImageDocumentFile(currentAsset.fileName, currentAsset.mime);
  return (
    <>
      {uploadError && (
        <div className="ktp-upload-error" role="alert">
          <AlertCircle size={15} />
          <span>{uploadError}</span>
        </div>
      )}
      {currentAsset.url ? (
        <div className="ktp-viewer-card">
          <div className="ktp-viewer-controls">
            <span className="ktp-viewer-filename">{currentAsset.fileName || `${docType} File`}</span>
            <div style={{display: 'flex', alignItems: 'center', gap: '4px'}}>
              <button
                type="button"
                className="ktp-ctrl-btn"
                onClick={() => setZoom(z => Math.max(0.75, z - 0.25))}
                title="Zoom Out"
              >
                <ZoomOut size={13} />
              </button>
              <span style={{fontSize: '10px', color: '#475569', minWidth: '28px', textAlign: 'center'}}>
                {Math.round(zoom * 100)}%
              </span>
              <button
                type="button"
                className="ktp-ctrl-btn"
                onClick={() => setZoom(z => Math.min(2.5, z + 0.25))}
                title="Zoom In"
              >
                <ZoomIn size={13} />
              </button>
              <button
                type="button"
                className="ktp-ctrl-btn"
                onClick={() => setRotation(r => (r + 90) % 360)}
                title="Putar 90°"
              >
                <RotateCw size={13} />
              </button>
              {(zoom !== 1 || rotation !== 0) && (
                <button
                  type="button"
                  className="ktp-ctrl-btn reset"
                  onClick={() => {
                    setZoom(1);
                    setRotation(0);
                  }}
                  title="Reset View"
                >
                  Reset
                </button>
              )}
            </div>
          </div>

          <div className="ktp-img-stage">
            {isPdf ? (
              <iframe title={`${docType} PDF`} src={currentAsset.url} className="ktp-preview-iframe" />
            ) : isImage ? (
              <div className="ktp-img-viewport">
                <img
                  src={currentAsset.url}
                  alt={`${docType} Preview`}
                  className="ktp-preview-img-interactive"
                  style={{
                    transform: `scale(${zoom}) rotate(${rotation}deg)`,
                    transition: 'transform 0.2s cubic-bezier(0.16, 1, 0.3, 1)',
                  }}
                />
              </div>
            ) : (
              <div style={{textAlign: 'center', color: '#475569', padding: 24}}>
                <FileText size={28} style={{margin: '0 auto 8px', color: '#64748b'}} />
                <div style={{fontWeight: 600, fontSize: 13}}>{currentAsset.fileName || `${docType} file`}</div>
                <div style={{fontSize: 12, marginTop: 4}}>Preview is not available for this file format.</div>
              </div>
            )}
          </div>
        </div>
      ) : (
        <label className="ktp-upload-box-enhanced">
          <div className="ktp-upload-icon-circle">
            <Upload size={28} />
          </div>
          <div style={{textAlign: 'center'}}>
            <b style={{fontSize: '14.5px', color: '#0f172a', display: 'block'}}>
              Upload {docTitles[docType]}
            </b>
            <span style={{fontSize: '12px', color: '#64748b', display: 'block', marginTop: '4px'}}>
              Accepted formats: {currentAcceptLabel}
            </span>
          </div>
          <div className="ktp-upload-tip">
            <Sparkles size={14} style={{color: '#002060', flexShrink: 0}} />
            <span>
              Identity data on the document will be automatically scanned in a structured format according to
              the {docType} format to facilitate verification.
            </span>
          </div>
          <input
            type="file"
            accept={currentAcceptAttr}
            style={{display: 'none'}}
            disabled={editorLocked}
            onChange={e => handleUploadDoc(e, docType)}
          />
        </label>
      )}
    </>
  );
}
