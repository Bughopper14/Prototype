/** The Pre-Analysis data being edited, and how one field is updated. */
import {useState} from 'react';
import {getTodaySignatureDate, defaultInitialData} from '@/features/pre-analysis/lib/defaults';
import type {
  PreAnalysisData,
  GroupStructureData,
  PreAnalysisFormProps,
} from '@/features/pre-analysis/lib/types';
import {syncCustomerAndPicIntoPreAnalysis} from '@/features/pre-analysis/lib/sync-customer';
import {
  EMPTY_GROUP_STRUCTURE,
  formatGroupStructureAsNarrative,
} from '@/features/pre-analysis/lib/group-structure';
import type {PreviewSyncState} from '@/features/pre-analysis/hooks/usePreviewSync';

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
      if (key === 'holdingGroup' && val) {
        const gs = prev.groupStructure || EMPTY_GROUP_STRUCTURE;
        if (gs.holding) {
          const updatedGs: GroupStructureData = {
            ...gs,
            holding: {...gs.holding, name: val},
          };
          next.groupStructure = updatedGs;
          next.uboInformation = formatGroupStructureAsNarrative(updatedGs);
        }
      }
      return next;
    });
  };

  return {data, updateField, todayDateStr, setData};
}

export type PreAnalysisDataState = ReturnType<typeof usePreAnalysisData>;
