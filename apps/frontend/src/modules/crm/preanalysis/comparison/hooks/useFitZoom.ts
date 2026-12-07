/** The zoom that fits the 840 px wide Pre-analysis document to the width of the element that holds it (an element that scrolls the document). */
import {useCallback, useEffect, useRef, useState} from 'react';

const DOC_WIDTH = 840;

export function useFitZoom() {
  const ref = useRef<HTMLDivElement>(null);
  const [fit, setFit] = useState(0.4);
  const measure = useCallback(() => {
    const w = ref.current?.clientWidth || 0;
    if (w > 120) setFit(Math.max(0.15, Math.min(1.5, Number(((w - 24) / DOC_WIDTH).toFixed(3)))));
  }, []);
  useEffect(() => {
    measure();
    const el = ref.current;
    if (!el || typeof ResizeObserver === 'undefined') return;
    const ro = new ResizeObserver(measure);
    ro.observe(el);
    return () => ro.disconnect();
  }, [measure]);
  return {ref, fit};
}
