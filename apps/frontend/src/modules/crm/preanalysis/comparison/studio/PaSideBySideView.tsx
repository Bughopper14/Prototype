/** Side by side: the system document and the signed file, with the section pills (the counterpart of FapSideBySideView). */
import {useEffect, useState} from 'react';
import {Minus, Plus} from 'lucide-react';
import {PreAnalysisStaticDocument} from '@/modules/crm/preanalysis/components/preview/PreAnalysisStaticDocument';
import {usePaStudio} from '@/modules/crm/preanalysis/comparison/hooks/PaComparisonContext';
import {useFitZoom} from '@/modules/crm/preanalysis/comparison/hooks/useFitZoom';
import {PA_SECTIONS, type PaRow} from '@/modules/crm/preanalysis/comparison/lib/pa-comparison-rows';
import {PaSignedFilePane} from '@/modules/crm/preanalysis/comparison/studio/PaSignedFilePane';

export function PaSideBySideView({
  rows,
  viewMode,
  setViewMode,
}: {
  rows: PaRow[];
  viewMode: 'comparison' | 'side-by-side';
  setViewMode: (v: 'comparison' | 'side-by-side') => void;
}) {
  const {a, systemForm, systemNames} = usePaStudio();
  const [pct, setPct] = useState(100);
  const [section, setSection] = useState<string>('all');
  const {ref, fit} = useFitZoom();
  const zoomOut = () => setPct(p => Math.max(50, p - 10));
  const zoomIn = () => setPct(p => Math.min(250, p + 10));
  const diffKeys = rows.filter(r => r.status !== 'match').map(r => r.field);

  // a section pill takes the system document to that section
  useEffect(() => {
    const pane = ref.current;
    if (!pane) return;
    if (section === 'all') return void pane.scrollTo({top: 0});
    const el = pane.querySelector<HTMLElement>(`[id="preana-preview-sec-${section}"]`);
    if (el) pane.scrollTo({top: Math.max(0, pane.scrollTop + el.getBoundingClientRect().top - pane.getBoundingClientRect().top - 8)});
    // scrolls only when the section changes
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [section]);

  return (
    <div className="fap-r2-section">
      <div className="fap-r2-toolbar side-by-side">
        <div className="fap-r2-seg" role="tablist" aria-label="Document view mode">
          <button type="button" role="tab" aria-selected={viewMode === 'comparison'} className={viewMode === 'comparison' ? 'on' : ''} onClick={() => setViewMode('comparison')}>
            Data comparison
          </button>
          <button type="button" role="tab" aria-selected={viewMode === 'side-by-side'} className={viewMode === 'side-by-side' ? 'on' : ''} onClick={() => setViewMode('side-by-side')}>
            Side by side
          </button>
        </div>

        <div className="fap-r2-sec-pills" role="tablist" aria-label="Pre-analysis sections">
          <button type="button" className={`fap-r2-sec-pill ${section === 'all' ? 'active' : ''}`} onClick={() => setSection('all')}>
            All
          </button>
          {PA_SECTIONS.map(sec => (
            <button key={sec.id} type="button" className={`fap-r2-sec-pill ${section === sec.id ? 'active' : ''}`} onClick={() => setSection(sec.id)}>
              {sec.pillLabel}
            </button>
          ))}
        </div>
      </div>

      <div className="fap-r2-sbs-grid">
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
              <button type="button" className="fit-btn" onClick={() => setPct(100)}>
                {pct === 100 ? 'Fit width' : `${pct}%`}
              </button>
              <button type="button" onClick={zoomIn} aria-label="Zoom in">
                <Plus size={13} />
              </button>
            </div>
          </div>
          <div className="fap-r2-doc-body">
            <div ref={ref} data-pa-scroll style={{flex: 1, minHeight: 0, overflow: 'auto'}}>
              <PreAnalysisStaticDocument data={systemForm} names={systemNames} highlightKeys={diffKeys} zoom={fit * (pct / 100)} tone="system" scroll={false} />
            </div>
          </div>
        </section>

        <PaSignedFilePane pct={pct} onZoomIn={zoomIn} onZoomOut={zoomOut} onFit={() => setPct(100)} />
      </div>
    </div>
  );
}
