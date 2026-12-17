/** Empty state of the Pre-analysis Documents tab before the signed document is uploaded (the counterpart of FapEmptyUploadView). */
import {useRef, useState} from 'react';
import {ArrowRight, CheckSquare, Loader2, Upload} from 'lucide-react';
import {usePaStudio} from '@/modules/crm/preanalysis/comparison/hooks/PaComparisonContext';
import {RequiredStar} from '@/shared/ui/RequiredStar';
import {UploadError} from '@/shared/ui/UploadError';

export function PaEmptyUploadView({onOpenChecklist}: {onOpenChecklist?: () => void}) {
  const {busy, canUpload, acceptAttr, acceptLabel, upload, uploadError} = usePaStudio();
  const [dragging, setDragging] = useState(false);
  const inputRef = useRef<HTMLInputElement>(null);

  const pickFile = (file?: File | null) => {
    if (!file || busy || !canUpload) return;
    upload(file);
  };

  return (
    <div className="fap-r2-empty-wrap">
      <section className="fap-r2-card">
        <div className="fap-r2-empty-head">
          <div>
            <h3>
              Signed Pre-analysis document (signed)
              <RequiredStar code="PRE-ANALYSIS-FORM.PA-DOCUMENT-COMPARISON.SIGNED-PRE-ANALYSIS-DOCUMENT" />
            </h3>
            <p>Upload the Pre-analysis document that was signed. OCR reads it and compares every field with the data in the system.</p>
          </div>
          <span className="fap-r2-pill muted">Not uploaded</span>
        </div>

        <div
          className={`fap-r2-dropzone ${dragging ? 'is-dragging' : ''} ${!canUpload ? 'is-disabled' : ''}`}
          onDragOver={e => {
            if (!canUpload || busy) return;
            e.preventDefault();
            setDragging(true);
          }}
          onDragLeave={() => setDragging(false)}
          onDrop={e => {
            e.preventDefault();
            setDragging(false);
            pickFile(e.dataTransfer.files?.[0]);
          }}
          onClick={() => {
            if (canUpload && !busy) inputRef.current?.click();
          }}
        >
          <div className="fap-r2-drop-icon">{busy ? <Loader2 size={22} className="spin" /> : <Upload size={22} />}</div>
          <div className="fap-r2-drop-title">{busy ? 'Uploading and reading the document with OCR…' : 'Drop the signed Pre-analysis document here, or browse'}</div>
          <div className="fap-r2-drop-hint">{acceptLabel}</div>
          {canUpload && (
            <button
              type="button"
              className="fap-r2-btn-navy"
              disabled={busy}
              onClick={e => {
                e.stopPropagation();
                inputRef.current?.click();
              }}
            >
              {busy ? 'Uploading…' : 'Browse file'}
            </button>
          )}
          <input
            ref={inputRef}
            type="file"
            accept={acceptAttr}
            style={{display: 'none'}}
            disabled={busy || !canUpload}
            onChange={e => {
              pickFile(e.target.files?.[0]);
              e.target.value = '';
            }}
          />
        </div>
        <UploadError message={uploadError} style={{marginTop: 10}} />
      </section>

      <div className="fap-r2-checklist-bar">
        <div className="fap-r2-checklist-bar-left">
          <CheckSquare size={16} color="#475569" />
          <span>This is the only document needed for Pre-analysis. It also appears in Document Checklist.</span>
        </div>
        {onOpenChecklist && (
          <button type="button" className="fap-r2-checklist-link" onClick={onOpenChecklist}>
            Open Document Checklist <ArrowRight size={14} />
          </button>
        )}
      </div>
    </div>
  );
}
