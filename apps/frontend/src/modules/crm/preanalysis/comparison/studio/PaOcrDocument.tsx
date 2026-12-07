/**
 * The signed Pre-analysis document as the OCR read it (the counterpart of the OCR sheet in the FAP side by side): the same document layout as the system
 * data, with the text each field was read as. A field that differs is outlined. The layout is rendered once, copied, and the copy is filled with what the
 * OCR read, so the live document is never touched.
 */
import {useLayoutEffect, useRef, useState} from 'react';
import {PreAnalysisStaticDocument} from '@/modules/crm/preanalysis/components/preview/PreAnalysisStaticDocument';
import {usePaStudio} from '@/modules/crm/preanalysis/comparison/hooks/PaComparisonContext';
import {findPreviewCell} from '@/modules/crm/preanalysis/lib/preview-cells';
import {leafCells, spotlight, tintCell} from '@/modules/crm/preanalysis/lib/spotlight';

export function PaOcrDocument({zoom, focusKey}: {zoom: number; /** The field of the focus view: outlined harder and brought to the middle of the pane. */ focusKey?: string}) {
  const {rows, systemForm, systemNames} = usePaStudio();
  const sourceRef = useRef<HTMLDivElement>(null);
  const [html, setHtml] = useState('');
  const shownRef = useRef<HTMLDivElement>(null);

  useLayoutEffect(() => {
    const src = sourceRef.current;
    if (!src) return;
    const copy = src.cloneNode(true) as HTMLElement;
    const diff = rows.filter(r => r.status !== 'match');
    for (const row of diff) {
      const el = findPreviewCell(copy, row.field);
      // a cell that prints a label before the value ("No. : ...") keeps it
      if (el && !el.querySelector('img, svg, canvas')) {
        const prefix = /^No\.\s*:\s*/.exec(el.textContent || '')?.[0] || '';
        // an empty cell keeps the height of the system cell, so its box stays visible
        const h = findPreviewCell(src, row.field)?.getBoundingClientRect().height || 0;
        if (h) el.style.minHeight = `${Math.round(h)}px`;
        el.textContent = prefix + (row.ocrValue || (row.detail === 'NOT_READ' ? 'Not read' : ''));
      }
    }
    setHtml(copy.innerHTML);
  }, [rows, systemForm, systemNames, zoom]);

  // after the copy is on the screen: the differing fields are tinted, the focused one gets the spotlight
  useLayoutEffect(() => {
    const shown = shownRef.current;
    if (!shown) return;
    const diff = rows.filter(r => r.status !== 'match');
    const undo = leafCells(shown, diff.map(r => r.field)).map(el => tintCell(el, 'ocr'));
    let clean: (() => void) | null = null;
    if (focusKey) {
      const el = findPreviewCell(shown, focusKey);
      const row = rows.find(r => r.field === focusKey);
      if (el) clean = spotlight(shown, el, row?.ocrValue || (row?.detail === 'NOT_READ' ? 'Not read' : 'Not on document'), 'ocr');
    }
    return () => {
      undo.forEach(f => f());
      clean?.();
    };
  }, [html, rows, focusKey]);

  return (
    <>
      <div ref={sourceRef} aria-hidden style={{position: 'absolute', left: -100000, top: 0, visibility: 'hidden', pointerEvents: 'none'}}>
        <PreAnalysisStaticDocument data={systemForm} names={systemNames} zoom={zoom} tone="signed" scroll={false} />
      </div>
      <div ref={shownRef} dangerouslySetInnerHTML={{__html: html}} />
    </>
  );
}
