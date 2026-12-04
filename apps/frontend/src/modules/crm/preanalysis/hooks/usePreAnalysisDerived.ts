/** Values worked out from the data: recommendation flags, investment plan options, signature date and total units. */
import {useMasterData} from '@/shared/master-data';
import {useMemo} from 'react';
import type {PreAnalysisDataState} from '@/modules/crm/preanalysis/hooks/usePreAnalysisData';

export function usePreAnalysisDerived({data, todayDateStr}: PreAnalysisDataState) {
  const signatureDateToDisplay = data.signatureDate || todayDateStr;

  const masterCatalog = useMasterData();

  // The recommendation and the project status are master codes; the screens show the names and the colour follows the master flag.
  const recommendationItems = masterCatalog.preanRecommendations || [];
  const recommendation = recommendationItems.find(x => x.value === data.recommendation);
  const recommendationName = recommendation?.name ?? '';
  const isNotRecommended = !!recommendation?.negative;
  const isRecommended = !!recommendation && !recommendation.negative;
  const recommendationOptions = recommendationItems.filter(x => x.active || x.value === data.recommendation);

  const projectStatusItems = masterCatalog.preanProjectStatuses || [];
  const projectStatus = projectStatusItems.find(x => x.value === data.projectStatus);
  const projectStatusName = projectStatus?.name ?? '';
  const projectStatusNeedsRemarks = !!projectStatus?.requiresRemarks;
  const projectStatusOptions = projectStatusItems.filter(x => x.active || x.value === data.projectStatus);

  const selectedPlanSet = new Set(data.investmentPlanSelected || []);
  const investmentPlanMasterItems = (masterCatalog.preanInvestmentPlanOptions || []).filter(
    x => x.active || selectedPlanSet.has(x.value),
  );

  const hasSelectedRecommendation = !!recommendation;

  const totalUnits = useMemo(() => {
    return (data.unitComposition || []).reduce((acc, u) => acc + (Number(u.qty) || 0), 0);
  }, [data.unitComposition]);

  return {
    investmentPlanMasterItems,
    totalUnits,
    isNotRecommended,
    isRecommended,
    recommendationName,
    recommendationOptions,
    projectStatusName,
    projectStatusNeedsRemarks,
    projectStatusOptions,
    signatureDateToDisplay,
    hasSelectedRecommendation,
  };
}

