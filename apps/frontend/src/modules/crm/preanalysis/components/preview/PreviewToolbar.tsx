/** Ribbon above the document, the same as the FAP sheet: file badge, zoom, print and the section quick-jump chips. */
import {useEffect, useRef, useState} from 'react';
import {FileSpreadsheet, ZoomIn, ZoomOut, RotateCcw, Printer, ChevronLeft, ChevronRight} from 'lucide-react';
import {usePreAnalysisContext} from '@/modules/crm/preanalysis/components/PreAnalysisContext';

const SECTION_CHIPS = [
  {n: 1, label: '1. General Info'},
  {n: 2, label: '2. Project'},
  {n: 3, label: '3. Customer & Group'},
  {n: 4, label: '4. Equipment'},
  {n: 5, label: '5. Delivery & QA'},
  {n: 6, label: '6. Dealer Check'},
  {n: 7, label: '7. Assessment'},
];

export function PreviewToolbar() {
  const {data, zoomLevel, setZoomLevel, handlePrint} = usePreAnalysisContext();
  const chipsRef = useRef<HTMLDivElement>(null);
  const [active, setActive] = useState<number>(1);
  // after a click on a chip the scroll of the document is not followed for a moment, or until the reader scrolls by hand (a section near the end cannot reach the top of the document)
  const pickedUntil = useRef(0);

  const scrollChips = (dir: 'left' | 'right') => chipsRef.current?.scrollBy({left: dir === 'left' ? -180 : 180, behavior: 'smooth'});

  const jump = (n: number) => {
    pickedUntil.current = Date.now() + 1500;
    setActive(n);
    document.getElementById(`preana-preview-sec-${n}`)?.scrollIntoView({behavior: 'smooth', block: 'start'});
  };

  // the chip of the section that is at the top of the document follows the scroll
  useEffect(() => {
    const canvas = document.querySelector<HTMLElement>('.pre-analysis-canvas');
    if (!canvas) return;
    const onScroll = () => {
      if (Date.now() < pickedUntil.current) return;
      // the last section that has reached the top of the visible document; at the very end the last section, which can never get that high
      const line = canvas.getBoundingClientRect().top + 48;
      const atEnd = canvas.scrollTop + canvas.clientHeight >= canvas.scrollHeight - 4;
      let current = 1;
      for (const chip of SECTION_CHIPS) {
        const el = document.getElementById(`preana-preview-sec-${chip.n}`);
        if (el && el.getBoundingClientRect().top <= line) current = chip.n;
      }
      setActive(atEnd ? SECTION_CHIPS[SECTION_CHIPS.length - 1].n : current);
    };
    const byHand = () => {
      pickedUntil.current = 0;
    };
    canvas.addEventListener('scroll', onScroll, {passive: true});
    for (const ev of ['wheel', 'touchmove', 'mousedown', 'keydown']) canvas.addEventListener(ev, byHand, {passive: true});
    return () => {
      canvas.removeEventListener('scroll', onScroll);
      for (const ev of ['wheel', 'touchmove', 'mousedown', 'keydown']) canvas.removeEventListener(ev, byHand);
    };
  }, []);

  useEffect(() => {
    chipsRef.current?.querySelector<HTMLElement>('.excel-chip-btn.active')?.scrollIntoView({behavior: 'smooth', block: 'nearest', inline: 'center'});
  }, [active]);

  return (
    <div className="excel-fap-ribbon">
      <div className="excel-ribbon-top-tier">
        <div className="excel-ribbon-left">
          <FileSpreadsheet size={16} className="excel-brand-icon" />
          <div className="excel-file-badge">
            <span className="excel-file-name">Pre-Analysis {data.preAnalysisNo || ''}</span>
            <span className="excel-tab-badge">Expert Judgement (Quick Screening, Interview Base)</span>
          </div>
          <span className="excel-live-tag">
            <i className="excel-live-dot" />
            LIVE AUTOFILLED
          </span>
        </div>

        <div className="excel-ribbon-right">
          <div className="excel-zoom-controls">
            <button aria-label="Zoom Out" type="button" onClick={() => setZoomLevel(prev => Math.max(0.35, Number((prev - 0.05).toFixed(2))))} title="Zoom Out">
              <ZoomOut size={13} />
            </button>
            <span className="excel-zoom-btn-label">{Math.round(zoomLevel * 100)}%</span>
            <button aria-label="Zoom In" type="button" onClick={() => setZoomLevel(prev => Math.min(1.6, Number((prev + 0.05).toFixed(2))))} title="Zoom In">
              <ZoomIn size={13} />
            </button>
            <button aria-label="Reset Zoom" type="button" onClick={() => setZoomLevel(0.75)} title="Reset Zoom">
              <RotateCcw size={13} />
            </button>
          </div>
          <button type="button" className="excel-print-btn" onClick={handlePrint} title="Print Document">
            <Printer size={13} />
            <span>Print</span>
          </button>
        </div>
      </div>

      <div className="excel-ribbon-sub-tier">
        <button aria-label="Slide Left (View Earlier Sections)" type="button" className="excel-chips-scroll-btn left" onClick={() => scrollChips('left')} title="Slide Left (View Earlier Sections)">
          <ChevronLeft size={14} />
        </button>
        <div
          className="excel-section-chips"
          ref={chipsRef}
          onWheel={e => {
            if (chipsRef.current && Math.abs(e.deltaY) > Math.abs(e.deltaX)) chipsRef.current.scrollLeft += e.deltaY;
          }}
        >
          {SECTION_CHIPS.map(chip => (
            <button
              key={chip.n}
              type="button"
              className={`excel-chip-btn ${active === chip.n ? 'active' : ''}`}
              onClick={() => jump(chip.n)}
              title={`Jump to ${chip.label}`}
            >
              {chip.label}
            </button>
          ))}
        </div>
        <button aria-label="Slide Right (View Further Sections)" type="button" className="excel-chips-scroll-btn right" onClick={() => scrollChips('right')} title="Slide Right (View Further Sections)">
          <ChevronRight size={14} />
        </button>
      </div>
    </div>
  );
}
