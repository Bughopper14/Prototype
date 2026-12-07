/** Header of the form: title and the numbers (saving is in the footer under the form, like the FAP form). */
import {FileText} from 'lucide-react';
import {usePreAnalysisContext} from '@/modules/crm/preanalysis/components/PreAnalysisContext';

export function FormActionHeader() {
  const {data} = usePreAnalysisContext();
  return (
    <div
      style={{
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'space-between',
        padding: '10px 16px',
        background: '#ffffff',
        borderRadius: '8px',
        border: '1px solid #cbd5e1',
        marginBottom: '14px',
        boxShadow: '0 1px 3px rgba(0,0,0,0.05)',
        gap: '12px',
      }}
    >
      <div style={{minWidth: 0, flex: '1 1 auto'}}>
        <div style={{display: 'flex', alignItems: 'center', gap: '8px', flexWrap: 'nowrap'}}>
          <FileText size={18} color="#1e3a8a" style={{flexShrink: 0}} />
          <h3 style={{margin: 0, fontSize: '0.95rem', fontWeight: 700, color: '#0f172a', whiteSpace: 'nowrap'}}>Pre-Analysis Form</h3>
        </div>
        <p style={{margin: '3px 0 0 0', fontSize: '0.72rem', color: '#64748b', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis'}}>
          Ref:{' '}
          <span style={{fontWeight: 700, color: data.preAnalysisNo ? '#334155' : '#94a3b8', fontStyle: data.preAnalysisNo ? 'normal' : 'italic'}}>
            {data.preAnalysisNo || 'Not generated yet'}
          </span>{' '}
          • FAP No:{' '}
          <span style={{fontWeight: 700, color: data.fapNumber ? '#334155' : '#94a3b8', fontStyle: data.fapNumber ? 'normal' : 'italic'}}>
            {data.fapNumber || 'Not generated yet'}
          </span>
        </p>
      </div>
    </div>
  );
}
