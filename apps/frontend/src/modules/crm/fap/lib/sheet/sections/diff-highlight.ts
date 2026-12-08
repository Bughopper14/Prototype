/** Marks the cells that differ in a comparison. */
import type {MasterCatalog} from '@liugong/shared';
import type {FapSheetPreviewProps} from '@/modules/crm/fap/lib/types';
import {resolveFieldCellIds} from '@/modules/crm/fap/lib/field-cells';

export function highlightDiffCells({
  doc,
  props,
  master,
}: {
  doc: Document;
  props: FapSheetPreviewProps;
  master?: MasterCatalog;
}) {
  // Highlight cells that have differences
  doc.querySelectorAll('.fap-diff-warning-cell').forEach(c => {
    c.classList.remove('fap-diff-warning-cell');
    (c as HTMLElement).style.backgroundColor = '';
    (c as HTMLElement).style.outline = '';
    (c as HTMLElement).style.boxShadow = '';
  });

  if (props.diffs && props.diffs.length > 0) {
    const methodFromDiff = props.diffs.find((d: any) => d.field === 'financingMethod');
    const detectedMethod =
      props.data?.financingMethod ||
      props.data?.facilityProposed?.financingMethod ||
      methodFromDiff?.newValue ||
      methodFromDiff?.oldValue;

    const extraData = {
      ...props.data,
      financingMethod: detectedMethod || props.data?.financingMethod,
    };

    props.diffs.forEach((item: any) => {
      const cids = resolveFieldCellIds(item.field, item.section, extraData, master);
      for (const cid of cids) {
        const el = doc.getElementById(cid);
        if (el) {
          el.classList.add('fap-diff-warning-cell');
          const isOcr = props.diffSide === 'ocr';
          // signed form red, system orange (user, 2026-12-08)
          const bg = isOcr ? '#fef2f2' : '#fff7ed';
          const border = isOcr ? '#ef4444' : '#f97316';
          (el as HTMLElement).style.backgroundColor = bg;
          (el as HTMLElement).style.outline = `2px solid ${border}`;
          (el as HTMLElement).style.outlineOffset = '-2px';
          (el as HTMLElement).style.boxShadow = `inset 0 0 0 2px ${border}`;
        }
      }
    });
  }
}
