/** The Pre-Analysis data being edited, and how one field is updated. */
import {useState} from 'react';
import {getTodaySignatureDate, defaultInitialData} from '@/modules/crm/preanalysis/lib/defaults';
import type {PreAnalysisData, PreAnalysisFormProps} from '@/modules/crm/preanalysis/lib/types';
import {syncCustomerAndPicIntoPreAnalysis} from '@/modules/crm/preanalysis/lib/sync-customer';
import type {PreviewSyncState} from '@/modules/crm/preanalysis/hooks/usePreviewSync';

export function usePreAnalysisData(
  props: PreAnalysisFormProps,
  {autoSyncPreview}: PreviewSyncState,
) {
  const todayDateStr = getTodaySignatureDate();

  const [data, setData] = useState<PreAnalysisData>(() => {
    const initial = syncCustomerAndPicIntoPreAnalysis(defaultInitialData, props);
    initial.signatureDate = todayDateStr;
    return initial;
  });

  const updateField = (key: keyof PreAnalysisData, val: any) => {
    autoSyncPreview(key);
    setData(prev => {
      const next: PreAnalysisData = {...prev, [key]: val};
      return next;
    });
  };

  return {data, updateField, todayDateStr, setData};
}

export type PreAnalysisDataState = ReturnType<typeof usePreAnalysisData>;
