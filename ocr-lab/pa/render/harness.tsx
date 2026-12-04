/** Renders the real DigitalTwinDocument (the components of the app) from a form JSON to HTML, no browser and no login: node render.mjs data.json out.html */
import React from 'react';
import {renderToStaticMarkup} from 'react-dom/server';
import {PreAnalysisContext} from '@/features/pre-analysis/components/PreAnalysisContext';
import {DigitalTwinDocument} from '@/features/pre-analysis/components/preview/DigitalTwinDocument';
import {usePreAnalysisDerived} from '@/features/pre-analysis/hooks/usePreAnalysisDerived';
import {useSignatories} from '@/features/pre-analysis/hooks/useSignatories';
import {useSlikReviews} from '@/features/pre-analysis/hooks/useSlikReviews';
import {setMasterData} from '@/shared/master-data/catalog/store';

export function render(data: any, masters: any, todayDateStr: string): string {
  setMasterData({catalog: masters, revision: 1} as any);
  function Doc() {
    const form: any = {data, setData: () => {}};
    const noop = () => {};
    const view: any = {setOpenSections: noop};
    const sync: any = {highlightElement: noop, scrollToPreviewElement: noop, autoSyncPreview: noop};
    const derived = usePreAnalysisDerived({...form, todayDateStr});
    const signatories = useSignatories(view, sync, form);
    const slik = useSlikReviews(form, sync);
    const value: any = {zoomLevel: 1, handlePreviewCellClick: noop, data, ...derived, ...signatories, ...slik};
    return (
      <PreAnalysisContext.Provider value={value}>
        <DigitalTwinDocument />
      </PreAnalysisContext.Provider>
    );
  }
  return renderToStaticMarkup(<Doc />);
}
