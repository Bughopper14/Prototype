/** The status pill of a comparison row. Missing, Extra and Not read keep the amber of Different but carry an icon and their own border style, so they differ without colour. */
import {CircleMinus, CirclePlus, EyeOff} from 'lucide-react';
import {paStatusText, type PaRow} from '@/modules/crm/preanalysis/comparison/lib/pa-comparison-rows';

export function PaStatusPill({row}: {row: Pick<PaRow, 'status' | 'detail'>}) {
  const detail = row.status === 'different' && row.detail ? row.detail.toLowerCase().replace('_', '-') : '';
  const icon = detail === 'missing' ? <CircleMinus size={12} /> : detail === 'extra' ? <CirclePlus size={12} /> : detail === 'not-read' ? <EyeOff size={12} /> : null;
  return (
    <span className={`fap-r2-status-pill ${row.status} ${detail ? `detail-${detail}` : ''}`.trim()}>
      {icon}
      {paStatusText(row)}
    </span>
  );
}
