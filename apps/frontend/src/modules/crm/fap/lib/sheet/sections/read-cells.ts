/** Document side of a comparison: writes what was read from the signed form into its cells. */
import type {FapSheetPreviewProps} from '@/modules/crm/fap/lib/types';

/** Amounts are shown grouped, like the rest of the sheet; text read from the document is shown as it is. */
const AMOUNT_CELL = /^fap-cell-(fin-(?!audited|bs-yr|is-yr)|ref-\d-(credit|installment)|ref-total|sh-\d-shares)/;

export function applyReadCells({doc, props}: {doc: Document; props: FapSheetPreviewProps}) {
  if (props.diffSide !== 'ocr') return;
  const cells: Record<string, unknown> = props.data?.cellValues || {};
  for (const [id, raw] of Object.entries(cells)) {
    // the signature name is drawn by its own section
    if (id === 'fap-cell-sign-debtor-company') continue;
    const el = doc.getElementById(id);
    if (!el) continue;
    const value = String(raw ?? '');
    if (id === 'fap-cell-prop-curr-choice') {
      // as read from the document: the other currency crossed out, or neither
      const struck = (code: string) => `<span style="text-decoration:line-through;text-decoration-style:double;">${code}</span>`;
      el.innerHTML = `: (${value === 'USD' ? struck('IDR') : 'IDR'} / ${value === 'IDR' ? struck('USD') : 'USD'})`;
      continue;
    }
    el.textContent = AMOUNT_CELL.test(id) && /^\d+$/.test(value) ? Number(value).toLocaleString('id-ID') : value;
    if (value === '✓') {
      el.style.textAlign = 'center';
      el.style.fontWeight = 'bold';
      el.style.fontSize = '48pt';
    }
    if (id === 'fap-cell-prop-notes' || id === 'fap-cell-ref-comments') el.style.whiteSpace = 'pre-wrap';
  }
}
