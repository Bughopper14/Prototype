/**
 * The signed Pre-analysis document as the OCR read it (the counterpart of the OCR sheet in the FAP side by side): the same document layout as the system
 * data, with the text each field was read as. A field that differs is outlined. The layout is rendered once, copied, and the copy is filled with what the
 * OCR read, so the live document is never touched.
 */
import {useLayoutEffect, useRef, useState} from 'react';
import {PreAnalysisStaticDocument} from '@/modules/crm/preanalysis/components/preview/PreAnalysisStaticDocument';
import {usePaStudio} from '@/modules/crm/preanalysis/comparison/hooks/PaComparisonContext';
import {findPreviewCell} from '@/modules/crm/preanalysis/lib/preview-cells';

export function PaOcrDocument({zoom, focusKey}: {zoom: number; /** The field of the focus view: outlined harder and brought to the middle of the pane. */ focusKey?: string}) {
  const {rows, systemForm, systemNames} = usePaStudio();
  const sourceRef = useRef<HTMLDivElement>(null);
  const [html, setHtml] = useState('');
  const shownRef = useRef<HTMLDivElement>(null);

  useLayoutEffect(() => {
    const src = sourceRef.current;
    if (!src) return;
    const copy = src.cloneNode(true) as HTMLElement;
    for (const row of rows) {
      const el = findPreviewCell(copy, row.field);
      if (!el) continue;
      const canWrite = !el.querySelector('img, svg, canvas');
      if (canWrite && row.status !== 'match') el.textContent = row.ocrValue || (row.detail === 'NOT_READ' ? 'Not read' : '');
      if (row.status !== 'match') {
        el.style.outline = `${Math.max(3, Math.round(3 / Math.max(zoom, 0.1)))}px solid #f59e0b`;
        el.style.outlineOffset = '2px';
        el.style.background = 'rgba(245, 158, 11, 0.14)';
        el.style.borderRadius = '4px';
      }
    }
    if (focusKey) {
      const el = findPreviewCell(copy, focusKey);
      if (el) {
        el.setAttribute('data-pa-focus', '1');
        el.style.outline = `${Math.max(4, Math.round(4 / Math.max(zoom, 0.1)))}px solid #d97706`;
        el.style.outlineOffset = '2px';
        el.style.background = 'rgba(245, 158, 11, 0.22)';
        el.style.borderRadius = '4px';
      }
    }
    setHtml(copy.innerHTML);
  }, [rows, systemForm, systemNames, zoom, focusKey]);

  // the focused field is brought to the middle of the pane that scrolls the document
  useLayoutEffect(() => {
    const el = shownRef.current?.querySelector<HTMLElement>('[data-pa-focus]');
    const pane = shownRef.current?.closest<HTMLElement>('[data-pa-scroll]');
    if (!el || !pane) return;
    const r = el.getBoundingClientRect();
    const c = pane.getBoundingClientRect();
    pane.scrollTo({top: Math.max(0, pane.scrollTop + (r.top - c.top) - pane.clientHeight / 2 + r.height / 2)});
  }, [html, focusKey]);

  return (
    <>
      <div ref={sourceRef} aria-hidden style={{position: 'absolute', left: -100000, top: 0, visibility: 'hidden', pointerEvents: 'none'}}>
        <PreAnalysisStaticDocument data={systemForm} names={systemNames} zoom={zoom} tone="signed" scroll={false} />
      </div>
      <div ref={shownRef} dangerouslySetInnerHTML={{__html: html}} />
    </>
  );
}
