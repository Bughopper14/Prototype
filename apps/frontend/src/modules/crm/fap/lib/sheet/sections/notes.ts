/** Proposal notes. */
import {safeHtml} from '@/shared/lib/sanitize-html';
import type {SheetValues} from '@/modules/crm/fap/lib/sheet/sheet-values';

export function applyNotes({doc, d}: {doc: Document; d: SheetValues}) {
  const prop = d.financingProposal || {};
  // Notes
  const notesCell = doc.getElementById('fap-cell-prop-notes');

  if (notesCell) {
    notesCell.innerHTML = safeHtml(prop.notes);
  }
}
