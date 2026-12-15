/** Pre-analysis comparison: verification remarks editor (the counterpart of FapVerificationRemarks). */
import {CheckCircle, FileText, Loader2} from 'lucide-react';
import {FapRemarksTinyMCE} from '@/modules/crm/fap/components/FapRemarksTinyMCE';
import {usePaStudio} from '@/modules/crm/preanalysis/comparison/hooks/PaComparisonContext';

export function PaVerificationRemarks() {
  const {a, busy, comparison, remarks, setRemarks, remarksStatus, setRemarksStatus, reviewLocked} = usePaStudio();
  return (
    <div className="fap-diff-remarks-card">
      <div className="fap-diff-remarks-head">
        <div className="fap-diff-remarks-title">
          <div className="fap-diff-remarks-title-icon">
            <FileText size={16} />
          </div>
          <div className="fap-diff-remarks-title-text">
            <h4>Pre-analysis Document Verification Notes & Remarks</h4>
            <p>Use this section to add verification notes (e.g. clarifying OCR discrepancies, documenting approved changes or addendums, or other verification justifications).</p>
          </div>
        </div>
        <div className="fap-diff-remarks-actions">
          {remarksStatus === 'saved' && (
            <span style={{fontSize: '11.5px', color: '#059669', display: 'inline-flex', alignItems: 'center', gap: '4px', fontWeight: 500}}>
              <CheckCircle size={13} /> Saved
            </span>
          )}
          {remarksStatus === 'saving' && (
            <span style={{fontSize: '11.5px', color: '#2563eb', display: 'inline-flex', alignItems: 'center', gap: '4px'}}>
              <Loader2 size={13} className="spin" /> Saving...
            </span>
          )}
        </div>
      </div>

      <FapRemarksTinyMCE
        key={`${a.id}-${comparison?.fileId || comparison?.signedFile?.id || 'pa'}-${reviewLocked ? 'ro' : 'rw'}`}
        initialContent={remarks}
        disabled={busy || reviewLocked}
        onChange={content => {
          setRemarks(content);
          setRemarksStatus('unsaved');
        }}
      />
    </div>
  );
}
