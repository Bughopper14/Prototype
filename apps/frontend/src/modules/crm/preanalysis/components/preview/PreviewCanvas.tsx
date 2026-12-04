/** Scrolling area that holds the document. */
import {DigitalTwinDocument} from '@/modules/crm/preanalysis/components/preview/DigitalTwinDocument';

export function PreviewCanvas() {
  return (
    <div
      className="pre-analysis-canvas"
      style={{
        flex: 1,
        minHeight: 0,
        overflowY: 'auto',
        overflowX: 'auto',
        background: '#f1f5f9',
        padding: '16px',
        boxSizing: 'border-box',
      }}
    >
      <DigitalTwinDocument />
    </div>
  );
}
