/** The signed Pre-analysis file (PDF or image) in a pane of the focus and side-by-side views. */
import {useState} from 'react';
import {Eye, FileSpreadsheet, Minus, Plus} from 'lucide-react';
import {isPdfFile} from '@liugong/shared';
import {usePaStudio} from '@/modules/crm/preanalysis/comparison/hooks/PaComparisonContext';
import {useFitZoom} from '@/modules/crm/preanalysis/comparison/hooks/useFitZoom';
import {PaOcrDocument} from '@/modules/crm/preanalysis/comparison/studio/PaOcrDocument';

export function PaSignedFilePane({
  pct,
  onZoomIn,
  onZoomOut,
  onFit,
  showPercent = false,
  callout,
  focusKey,
}: {
  /** Zoom in percent; 100 fits the width. */
  pct: number;
  onZoomIn: () => void;
  onZoomOut: () => void;
  /** Back to a zoom that fits the width. */
  onFit?: () => void;
  /** The focus view always shows the percentage (the FAP focus view does); the side by side view shows "Fit width" at 100%. */
  showPercent?: boolean;
  /** The value the signed form shows for the focused field. */
  callout?: {label: string; value: string};
  /** The field of the focus view. */
  focusKey?: string;
}) {
  const {activeFile, fileUrl} = usePaStudio();
  const [fitWidth, setFitWidth] = useState(true);
  // like the FAP: the OCR reading of the signed form, or the original file
  const [mode, setMode] = useState<'ocr' | 'pdf'>('ocr');
  const {ref: ocrRef, fit} = useFitZoom();
  const isPdf = isPdfFile(activeFile?.fileName, activeFile?.mimeType);
  const src = fileUrl ? `${fileUrl.split('#')[0]}#${fitWidth && pct === 100 ? 'view=FitH' : `zoom=${pct}`}` : '';

  return (
    <section className="fap-r2-doc-pane fap-pane-card">
      <div className={`fap-r2-doc-head ${mode === 'pdf' ? 'mode-original' : 'mode-ocr'}`}>
        <div>
          <h4>{mode === 'pdf' ? 'Original uploaded file' : 'Signed form (OCR)'}</h4>
          <p title={activeFile?.fileName || ''}>{activeFile?.fileName || 'Signed Pre-analysis document'}</p>
        </div>
        <div style={{display: 'flex', alignItems: 'center', gap: 8}}>
        <div className="fap-r2-seg compact" role="tablist" aria-label="Right pane mode">
          <button type="button" className={mode === 'ocr' ? 'on mode-ocr' : ''} onClick={() => setMode('ocr')}>
            <FileSpreadsheet size={12} /> OCR
          </button>
          <button type="button" className={mode === 'pdf' ? 'on mode-original' : ''} onClick={() => setMode('pdf')}>
            <Eye size={12} /> Original
          </button>
        </div>
        <div className="fap-r2-zoom-group">
          <button
            type="button"
            onClick={() => {
              setFitWidth(false);
              onZoomOut();
            }}
            aria-label="Zoom out"
          >
            <Minus size={13} />
          </button>
          <button type="button" className="fit-btn" onClick={() => {
              setFitWidth(true);
              onFit?.();
            }}>
            {!showPercent && fitWidth && pct === 100 ? 'Fit width' : `${pct}%`}
          </button>
          <button
            type="button"
            onClick={() => {
              setFitWidth(false);
              onZoomIn();
            }}
            aria-label="Zoom in"
          >
            <Plus size={13} />
          </button>
        </div>
        </div>
      </div>
      <div className="fap-r2-doc-body">
        {callout && mode === 'pdf' && (
          <div style={{borderLeft: '3px solid #f59e0b', background: '#ffffff', borderRadius: 6, padding: '6px 10px', marginBottom: 8, fontSize: 12.5, color: '#0f172a'}}>
            <strong>{callout.label}:</strong> {callout.value}
          </div>
        )}
        <div ref={ocrRef} data-pa-scroll style={{flex: 1, minHeight: 0, overflow: 'auto', background: '#fff', borderRadius: 8, position: 'relative'}}>
          {mode === 'ocr' ? (
            <PaOcrDocument zoom={fit * (pct / 100)} focusKey={focusKey} />
          ) : !src ? (
            <div style={{padding: 24, color: '#64748b', fontSize: 13}}>Loading the signed file…</div>
          ) : isPdf ? (
            <iframe key={src} src={src} title="Signed Pre-analysis document" style={{width: '100%', height: '100%', border: 0, display: 'block', background: '#fff'}} />
          ) : (
            <img src={fileUrl} alt="Signed Pre-analysis document" style={{width: fitWidth && pct === 100 ? '100%' : `${pct}%`, maxWidth: fitWidth && pct === 100 ? '100%' : 'none', height: 'auto'}} />
          )}
        </div>
      </div>
    </section>
  );
}
