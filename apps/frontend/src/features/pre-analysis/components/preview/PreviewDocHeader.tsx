/** Title block of the document: the title and its subtitle on one line (bold), then the number, as in the original PDF. */
import {usePreAnalysisContext} from '@/features/pre-analysis/components/PreAnalysisContext';

export function PreviewDocHeader() {
  const {data, handlePreviewCellClick} = usePreAnalysisContext();
  // a div, not an h1: the app styles every h1 with a large size and a negative letter spacing
  return (
    <div style={{marginBottom: '4px'}}>
      <div style={{margin: 0, fontSize: '11pt', fontWeight: 700, color: '#1b365d', letterSpacing: 0, lineHeight: 1.25}}>
        PRE-ANALYSIS — EXPERT JUDGEMENT <span style={{fontWeight: 700}}>(Quick Screening, Interview Base)</span>
      </div>
      <div
        id="preana-preview-cell-preAnalysisNo"
        onClick={() => handlePreviewCellClick('preAnalysisNo', 'sec1')}
        title="Click to go to the number in the form"
        style={{
          fontSize: '8.5pt',
          fontWeight: 700,
          cursor: 'pointer',
          color: data.preAnalysisNo?.includes('Auto') ? '#64748b' : '#000000',
          fontStyle: data.preAnalysisNo?.includes('Auto') ? 'italic' : 'normal',
          marginTop: '2px',
        }}
      >
        No. : {data.preAnalysisNo || 'Not generated yet'}
      </div>
    </div>
  );
}
