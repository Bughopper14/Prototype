/** Remarks / reason shown when the entity has no SLIK records. */
import {PreAnalysisRichEditor} from '@/modules/crm/preanalysis/components/PreAnalysisRichEditor';
import {usePreAnalysisContext} from '@/modules/crm/preanalysis/components/PreAnalysisContext';
import type {EntitySlikReview} from '@/modules/crm/preanalysis/lib/types';

export function SlikNoRecordRemarks({idx, review}: {idx: number; review: EntitySlikReview}) {
  const {updateEntityReview, scrollToPreviewElement, reqMark} = usePreAnalysisContext();
  return (
    /* NO: Show Remarks column with TinyMCE */
    <div>
      <label
        style={{
          fontSize: '0.75rem',
          fontWeight: 700,
          color: '#475569',
          marginBottom: '4px',
          display: 'block',
        }}
      >
        Remarks / Reason for No SLIK Records{reqMark('PRE-ANALYSIS-FORM.CROSS-CHECK-WITH-DEALER-LMI.APPLICANT-PEFINDO-CHECK') ?? reqMark('PRE-ANALYSIS-FORM.CROSS-CHECK-WITH-DEALER-LMI.SLIK-NO-RECORD-REMARKS')}
      </label>
      <div data-field="PRE-ANALYSIS-FORM.CROSS-CHECK-WITH-DEALER-LMI.SLIK-NO-RECORD-REMARKS">
      <PreAnalysisRichEditor
        value={review.noRecordRemarks || ''}
        onChange={val => updateEntityReview(idx, {noRecordRemarks: val})}
        onFocus={() => scrollToPreviewElement(`preana-preview-cell-slik-${idx}`)}
        dataField={`slik-${idx}-noRecordRemarks`}
        height={140}
      />
      </div>
    </div>
  );
}
