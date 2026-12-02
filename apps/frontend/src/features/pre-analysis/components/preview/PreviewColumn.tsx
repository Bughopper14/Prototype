/** Right half of the screen: toolbar and the live document. */
import {PreviewToolbar} from '@/features/pre-analysis/components/preview/PreviewToolbar';
import {PreviewCanvas} from '@/features/pre-analysis/components/preview/PreviewCanvas';

/** `alone`: it fills its place, and offers no "Original PDF" view (the uploaded file stands beside it). */
export function PreviewColumn({alone}: {alone?: boolean}) {
  return (
    <div
      // the split-screen class holds it at half width
      className={alone ? undefined : 'fap-detail-preview-col'}
      style={{
        flex: alone ? '1 1 100%' : '1 1 50%',
        width: alone ? '100%' : '50%',
        minWidth: 0,
        height: '100%',
        maxHeight: '100%',
        display: 'flex',
        flexDirection: 'column',
        background: '#f8fafc',
        borderRadius: alone ? 0 : '8px',
        border: alone ? 'none' : '1px solid #cbd5e1',
        boxShadow: alone ? 'none' : '0 1px 3px rgba(0,0,0,0.05)',
        overflow: 'hidden',
      }}
    >
      {/* Ribbon Toolbar */}
      <PreviewToolbar viewModes={!alone} />

      {/* Viewport Canvas */}
      <PreviewCanvas />
    </div>
  );
}
