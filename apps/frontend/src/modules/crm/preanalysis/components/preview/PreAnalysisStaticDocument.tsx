/**
 * The Pre-analysis document of a saved (frozen) form, to look at only: the real DigitalTwinDocument inside a read-only context. A click does nothing;
 * `highlightKeys` (field keys of the comparison) are outlined on the document and the first one is scrolled to the middle of the nearest ancestor marked `data-pa-scroll`.
 */
import {useLayoutEffect, useMemo, useRef} from 'react';
import {PreAnalysisContext} from '@/modules/crm/preanalysis/components/PreAnalysisContext';
import {DigitalTwinDocument} from '@/modules/crm/preanalysis/components/preview/DigitalTwinDocument';
import {usePreAnalysisDerived} from '@/modules/crm/preanalysis/hooks/usePreAnalysisDerived';
import {useSignatories} from '@/modules/crm/preanalysis/hooks/useSignatories';
import {useSlikReviews} from '@/modules/crm/preanalysis/hooks/useSlikReviews';
import type {PreAnalysisState} from '@/modules/crm/preanalysis/hooks/usePreAnalysisState';
import {defaultInitialData} from '@/modules/crm/preanalysis/lib/defaults';
import {findPreviewCell} from '@/modules/crm/preanalysis/lib/preview-cells';
import type {PreAnalysisData} from '@/modules/crm/preanalysis/lib/types';

const noop = () => {};
const EMPTY: Partial<PreAnalysisData> = {};

/** The names frozen with a form (`systemForm.names` of the comparison). */
export type DocNames = {projectStatus?: string; recommendation?: string; investmentOptions?: Record<string, string>};

function useStaticState(form: Partial<PreAnalysisData>, zoom: number, names?: DocNames): PreAnalysisState {
  const data = useMemo(() => ({...defaultInitialData, ...form}) as PreAnalysisData, [form]);
  const dataState = {data, setData: noop, updateField: noop, todayDateStr: ''} as any;
  const derived = usePreAnalysisDerived(dataState);
  const slik = useSlikReviews(dataState, {autoSyncPreview: noop} as any);
  const signatories = useSignatories({setOpenSections: noop} as any, {highlightElement: noop, scrollToPreviewElement: noop} as any, dataState);
  // the names of the project status and the recommendation as they were when the form was frozen
  const frozen = {
    projectStatusName: names?.projectStatus || derived.projectStatusName,
    recommendationName: names?.recommendation || derived.recommendationName,
    hasSelectedRecommendation: !!names?.recommendation || derived.hasSelectedRecommendation,
  };
  return {data, zoomLevel: zoom, handlePreviewCellClick: noop, ...derived, ...frozen, ...slik, ...signatories} as unknown as PreAnalysisState;
}

export function PreAnalysisStaticDocument({
  data,
  names,
  highlightKeys = [],
  zoom = 1,
  tone = 'system',
  scroll = true,
}: {
  data: Partial<PreAnalysisData> | null | undefined;
  /** Names of the codes in the form (project status, recommendation) as frozen with it. */
  names?: DocNames;
  highlightKeys?: string[];
  zoom?: number;
  tone?: 'system' | 'signed';
  /** Bring the first highlighted field to the middle of the pane. */
  scroll?: boolean;
}) {
  const state = useStaticState(data || EMPTY, zoom, names);
  const rootRef = useRef<HTMLDivElement>(null);
  const keysId = highlightKeys.join('|');

  useLayoutEffect(() => {
    const root = rootRef.current;
    if (!root) return;
    const color = tone === 'system' ? '#2563eb' : '#f59e0b';
    const fill = tone === 'system' ? 'rgba(37, 99, 235, 0.10)' : 'rgba(245, 158, 11, 0.14)';
    const marked: {el: HTMLElement; outline: string; offset: string; background: string; radius: string}[] = [];
    let first: HTMLElement | null = null;
    for (const key of highlightKeys) {
      const el = findPreviewCell(root, key);
      if (!el) continue;
      marked.push({el, outline: el.style.outline, offset: el.style.outlineOffset, background: el.style.background, radius: el.style.borderRadius});
      el.style.outline = `${Math.max(3, Math.round(3 / Math.max(zoom, 0.1)))}px solid ${color}`;
      el.style.outlineOffset = '2px';
      el.style.background = fill;
      el.style.borderRadius = '4px';
      first = first || el;
    }
    // the first field is brought into the middle of the pane that scrolls the document (not the page)
    const pane = root.closest<HTMLElement>('[data-pa-scroll]');
    if (scroll && first && pane) {
      const r = first.getBoundingClientRect();
      const c = pane.getBoundingClientRect();
      pane.scrollTo({
        top: Math.max(0, pane.scrollTop + (r.top - c.top) - pane.clientHeight / 2 + r.height / 2),
        left: Math.max(0, pane.scrollLeft + (r.left - c.left) - pane.clientWidth / 2 + r.width / 2),
      });
    }
    return () => {
      for (const m of marked) {
        m.el.style.outline = m.outline;
        m.el.style.outlineOffset = m.offset;
        m.el.style.background = m.background;
        m.el.style.borderRadius = m.radius;
      }
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [keysId, tone, zoom, scroll, state.data]);

  return (
    <PreAnalysisContext.Provider value={state}>
      <div ref={rootRef} style={{pointerEvents: 'none'}}>
        <DigitalTwinDocument />
      </div>
    </PreAnalysisContext.Provider>
  );
}
