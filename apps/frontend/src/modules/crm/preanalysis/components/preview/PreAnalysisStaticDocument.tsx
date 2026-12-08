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
import {leafCells, sectionAnchor, spotlight, tintCell} from '@/modules/crm/preanalysis/lib/spotlight';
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
  focus,
}: {
  data: Partial<PreAnalysisData> | null | undefined;
  /** Names of the codes in the form (project status, recommendation) as frozen with it. */
  names?: DocNames;
  highlightKeys?: string[];
  zoom?: number;
  tone?: 'system' | 'signed';
  /** Bring the first highlighted field to the middle of the pane. */
  scroll?: boolean;
  /** The field of the focus view: spotlight with a pill of its value (the FAP focus view does the same). */
  focus?: {key: string; /** The fields of a list shown as one row: all outlined together. */ keys?: string[]; pill: string; /** A text with no field of its own: the title of this section is outlined instead. */ section?: string; /** The field the text follows: outlined in preference to the section title. */ anchor?: string | null};
}) {
  const state = useStaticState(data || EMPTY, zoom, names);
  const rootRef = useRef<HTMLDivElement>(null);
  const keysId = highlightKeys.join('|');

  useLayoutEffect(() => {
    const root = rootRef.current;
    if (!root) return;
    const side = tone === 'system' ? 'system' : 'ocr';
    // every field that differs is tinted like the FAP sheet; the focused one gets the spotlight
    const undo = leafCells(root, highlightKeys).map(el => tintCell(el, side));
    let clean: (() => void) | null = null;
    if (focus) {
      const list = focus.keys?.map(k => findPreviewCell(root, k)).filter((e): e is HTMLElement => !!e);
      const el = focus.section ? (focus.anchor ? findPreviewCell(root, focus.anchor) : null) || sectionAnchor(root, focus.section) : list?.length ? list : findPreviewCell(root, focus.key);
      if (el) clean = spotlight(root, el, focus.pill, side, scroll);
    }
    return () => {
      undo.forEach(f => f());
      clean?.();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [keysId, tone, zoom, scroll, state.data, focus?.key, focus?.keys?.join('|'), focus?.pill]);

  return (
    <PreAnalysisContext.Provider value={state}>
      <div ref={rootRef} style={{pointerEvents: 'none'}}>
        <DigitalTwinDocument />
      </div>
    </PreAnalysisContext.Provider>
  );
}
