/** Focused 3-column view: the differences of the section, the system document with the field outlined, and the signed file (the counterpart of FapFocusDocumentView). */
import {useState} from 'react';
import {ArrowLeft, ChevronLeft, ChevronRight, Minus, Plus} from 'lucide-react';
import {PreAnalysisStaticDocument} from '@/modules/crm/preanalysis/components/preview/PreAnalysisStaticDocument';
import {usePaStudio} from '@/modules/crm/preanalysis/comparison/hooks/PaComparisonContext';
import {useFitZoom} from '@/modules/crm/preanalysis/comparison/hooks/useFitZoom';
import {PA_SECTIONS, type PaRow} from '@/modules/crm/preanalysis/comparison/lib/pa-comparison-rows';
import {PaStatusPill} from '@/modules/crm/preanalysis/comparison/studio/PaStatusPill';
import {PaSignedFilePane} from '@/modules/crm/preanalysis/comparison/studio/PaSignedFilePane';

export function PaFocusDocumentView({
  rows,
  focusedField,
  onSelectField,
  onBack,
}: {
  rows: PaRow[];
  focusedField: string;
  onSelectField: (field: string) => void;
  onBack: () => void;
}) {
  const {a, systemForm, systemNames} = usePaStudio();
  const [pct, setPct] = useState(100);
  const {ref, fit} = useFitZoom();

  const currentIdx = Math.max(0, rows.findIndex(r => r.field === focusedField));
  const current = rows[currentIdx];
  if (!current) return null;

  const sectionRows = rows.filter(r => r.sectionId === current.sectionId);
  const sectionsWithRows = PA_SECTIONS.filter(s => rows.some(r => r.sectionId === s.id));
  const curSecIdx = sectionsWithRows.findIndex(s => s.id === current.sectionId);
  const nextSection = sectionsWithRows.length > 1 ? sectionsWithRows[(curSecIdx + 1) % sectionsWithRows.length] : null;
  const nextSectionRows = nextSection ? rows.filter(r => r.sectionId === nextSection.id) : [];
  const zoomOut = () => setPct(p => Math.max(50, p - 10));
  const zoomIn = () => setPct(p => Math.min(250, p + 10));

  return (
    <div className="fap-r2-section">
      <div className="fap-r2-focus-bar">
        <div className="fap-r2-focus-bar-left">
          <button type="button" className="fap-r2-btn-outline" onClick={onBack}>
            <ArrowLeft size={14} />
            <span>Back to comparison</span>
          </button>
          <span className="fap-r2-focus-sep" />
          <span className="fap-r2-focus-counter">
            {current.status === 'match' ? 'Field' : 'Difference'} {currentIdx + 1} of {rows.length}
          </span>
          <strong className="fap-r2-focus-title">{current.label}</strong>
          <span className="fap-r2-focus-sec-pill">{current.sectionLabel}</span>
        </div>

        <div className="fap-r2-focus-bar-right">
          <PaStatusPill row={current} />
          <button type="button" className="fap-r2-btn-outline compact" disabled={currentIdx <= 0} onClick={() => rows[currentIdx - 1] && onSelectField(rows[currentIdx - 1].field)}>
            <ChevronLeft size={14} /> Previous
          </button>
          <button type="button" className="fap-r2-btn-outline compact" disabled={currentIdx >= rows.length - 1} onClick={() => rows[currentIdx + 1] && onSelectField(rows[currentIdx + 1].field)}>
            Next <ChevronRight size={14} />
          </button>
        </div>
      </div>

      <div className="fap-r2-focus-grid">
        <aside className="fap-r2-focus-sidebar">
          <div className="fap-r2-focus-side-head">
            <span>DIFFERENCES — {current.sectionLabel.toUpperCase()}</span>
            <em>
              {sectionRows.length} of {rows.length}
            </em>
          </div>

          <div className="fap-r2-focus-side-list">
            {sectionRows.map(item => (
              <button key={item.field} type="button" className={`fap-r2-focus-item ${item.field === current.field ? 'active' : ''}`} onClick={() => onSelectField(item.field)}>
                <div className="fap-r2-focus-item-label">{item.label}</div>
                <div className="fap-r2-focus-item-vals">
                  <span>{item.systemValue || 'Empty'}</span>
                  <span className="fap-r2-arrow">→</span>
                  <span className={item.status === 'match' ? '' : 'is-diff'}>{item.ocrValue || (item.detail === 'NOT_READ' ? 'Not read' : 'Not on document')}</span>
                </div>
              </button>
            ))}
          </div>

          {nextSection && nextSectionRows.length > 0 && (
            <button type="button" className="fap-r2-focus-next-sec" onClick={() => onSelectField(nextSectionRows[0].field)}>
              Next section: {nextSection.shortLabel} ({nextSectionRows.length})
            </button>
          )}
        </aside>

        {/* System document pane */}
        <section className="fap-r2-doc-pane fap-pane-card">
          <div className="fap-r2-doc-head">
            <div>
              <h4>System data</h4>
              <p>Frozen at upload ({systemForm?.preAnalysisNo || a.preAnalysisNumber || '-'})</p>
            </div>
            <div className="fap-r2-zoom-group">
              <button type="button" onClick={zoomOut} aria-label="Zoom out">
                <Minus size={13} />
              </button>
              <span>{pct}%</span>
              <button type="button" onClick={zoomIn} aria-label="Zoom in">
                <Plus size={13} />
              </button>
            </div>
          </div>
          <div className="fap-r2-doc-body">
            {current.noSystemField ? (
              <div style={{borderLeft: '3px solid #f59e0b', background: '#fffbeb', borderRadius: 6, padding: '8px 10px', marginBottom: 8, fontSize: 12.5, color: '#92400e'}}>
                <strong>This text is on the signed document but has no field in the system form.</strong>
                <div style={{marginTop: 2, color: '#475569'}}>Nothing is outlined on the system data.</div>
              </div>
            ) : (
              <div style={{borderLeft: '3px solid #2563eb', background: '#ffffff', borderRadius: 6, padding: '6px 10px', marginBottom: 8, fontSize: 12.5, color: '#0f172a'}}>
                <strong>{current.label}:</strong> {current.systemValue || 'Empty'}
              </div>
            )}
            <div ref={ref} data-pa-scroll style={{flex: 1, minHeight: 0, overflow: 'auto'}}>
              <PreAnalysisStaticDocument data={systemForm} names={systemNames} highlightKeys={current.noSystemField ? [] : [current.field]} zoom={fit * (pct / 100)} tone="system" />
            </div>
          </div>
        </section>

        {/* Signed file pane */}
        <PaSignedFilePane pct={pct} onZoomIn={zoomIn} onZoomOut={zoomOut} onFit={() => setPct(100)} focusKey={current.field} callout={{label: current.label, value: current.ocrValue || (current.detail === 'NOT_READ' ? 'Not read' : 'Not on document')}} />
      </div>
    </div>
  );
}
