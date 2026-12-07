/** Shares the Pre-analysis comparison state with its views. */
import {createContext, useContext} from 'react';
import type {PaStudio} from '@/modules/crm/preanalysis/comparison/hooks/usePaComparison';

export const PaComparisonContext = createContext<PaStudio | null>(null);

export function usePaStudio(): PaStudio {
  const value = useContext(PaComparisonContext);
  if (!value) throw new Error('usePaStudio must be used inside the Pre-analysis comparison');
  return value;
}
