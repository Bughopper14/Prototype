/** Title block of the document. */
import {usePreAnalysisContext} from '@/modules/crm/preanalysis/components/PreAnalysisContext';

export function PreviewDocHeader() {
  const {data, handlePreviewCellClick} = usePreAnalysisContext();
  return (
    <div style={{marginBottom: '16px'}}>
      <h1
        style={{
          margin: 0,
          fontSize: '18pt',
          fontWeight: 800,
          color: '#1b365d',
          letterSpacing: '-0.2px',
        }}
      >
        PRE-ANALYSIS — EXPERT JUDGEMENT
      </h1>
      <div style={{fontSize: '11pt', fontWeight: 700, color: '#1b365d', marginTop: '2px'}}>
        (Quick Screening, Interview Base)
      </div>
      <div
        id="preana-preview-cell-preAnalysisNo"
        onClick={() => handlePreviewCellClick('preAnalysisNo', 'sec1')}
        title="Click to go to the number in the form"
        style={{
          fontSize: '10pt',
          cursor: 'pointer',
          marginTop: '4px',
        }}
      >
        No. : {data.preAnalysisNo || ''}
      </div>
    </div>
  );
}
