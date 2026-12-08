/** The status pill of a comparison row: Match, Different or Noted, like the FAP comparison (no separate Missing, Extra or Not read pill). */
import {paStatusText, type PaRow} from '@/modules/crm/preanalysis/comparison/lib/pa-comparison-rows';

export function PaStatusPill({row}: {row: Pick<PaRow, 'status' | 'detail'>}) {
  return <span className={`fap-r2-status-pill ${row.status}`}>{paStatusText(row)}</span>;
}
