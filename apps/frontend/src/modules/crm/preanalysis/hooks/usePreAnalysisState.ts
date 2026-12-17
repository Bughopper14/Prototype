import {usePreAnalysisView} from '@/modules/crm/preanalysis/hooks/usePreAnalysisView';
import {usePreviewSync} from '@/modules/crm/preanalysis/hooks/usePreviewSync';
import {useRequiredMark} from '@/modules/crm/preanalysis/hooks/useRequiredMark';
import {usePreAnalysisData} from '@/modules/crm/preanalysis/hooks/usePreAnalysisData';
import {usePreAnalysisDerived} from '@/modules/crm/preanalysis/hooks/usePreAnalysisDerived';
import {usePreAnalysisPersistence} from '@/modules/crm/preanalysis/hooks/usePreAnalysisPersistence';
import {useSignatories} from '@/modules/crm/preanalysis/hooks/useSignatories';
import {useSlikReviews} from '@/modules/crm/preanalysis/hooks/useSlikReviews';
import {usePreviewActions} from '@/modules/crm/preanalysis/hooks/usePreviewActions';
import {usePreAnalysisPrint} from '@/modules/crm/preanalysis/hooks/usePreAnalysisPrint';
import type {PreAnalysisFormProps} from '@/modules/crm/preanalysis/lib/types';

/** Composes every Pre-Analysis hook into the one state object the screen shares through context. */
export function usePreAnalysisState(props: PreAnalysisFormProps) {
  const view = usePreAnalysisView();
  const sync = usePreviewSync(view);
  const required = useRequiredMark();
  const form = usePreAnalysisData(props, sync);
  const derived = usePreAnalysisDerived(form);
  const persistence = usePreAnalysisPersistence(props, form);
  const signatories = useSignatories(view, sync, form);
  const slik = useSlikReviews(form, sync);
  const actions = usePreviewActions(signatories, view, sync);
  const print = usePreAnalysisPrint(props, form, persistence);

  return {
    props,
    ...view,
    ...sync,
    ...required,
    ...form,
    ...derived,
    ...persistence,
    ...signatories,
    ...slik,
    ...actions,
    ...print,
  };
}

export type PreAnalysisState = ReturnType<typeof usePreAnalysisState>;
