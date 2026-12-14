/** Remarks written during the document comparison. */
import {FileText} from 'lucide-react';
import {renderRichHtml} from '@/modules/crm/preanalysis/components/RichHtml';

export function ArchiveRemarks({current}: {current: any}) {
  return (
    <div style={{background: '#fefce8', padding: 14, borderRadius: 8, border: '1px solid #fef08a'}}>
      <div
        style={{
          fontWeight: 700,
          fontSize: 13,
          color: '#854d0e',
          marginBottom: 6,
          display: 'flex',
          alignItems: 'center',
          gap: 6,
        }}
      >
        <FileText size={16} />
        <span>Verification remarks of the document comparison</span>
      </div>
      <div
        style={{
          fontSize: 13,
          color: '#713f12',
          background: '#ffffff',
          padding: '10px 12px',
          borderRadius: 6,
          border: '1px solid #fef08a',
          minHeight: 40,
        }}
      >
        {/* the remarks are rich text from the editor: shown as formatted text, the same way as in the Pre-analysis archive */}
        {renderRichHtml(current.comparisonRemarks) || <em>No remarks were written for this snapshot.</em>}
      </div>
    </div>
  );
}
