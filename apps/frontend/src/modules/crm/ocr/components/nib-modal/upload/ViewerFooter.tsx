/** Footer of the NIB preview: zoom level and remove. */
import {useNibOcrModalContext} from '@/modules/crm/ocr/components/nib-modal/NibOcrModalContext';
import {EMPTY_NIB_FORM} from '@/modules/crm/ocr/lib/nib/scan-to-form';

export function ViewerFooter() {
  const {fileInputRef, setFileUrl, setFileName, fileType, setFileType, zoom, setRawText, setFormData, setFileError, setTempKey} =
    useNibOcrModalContext();
  return (
    <div
      style={{
        display: 'flex',
        justifyContent: 'space-between',
        alignItems: 'center',
        padding: '8px 14px',
        background: '#1e293b',
        borderTop: '1px solid #334155',
        flexShrink: 0,
      }}
    >
      <span style={{fontSize: '0.75rem', color: '#94a3b8'}}>
        Previewing {fileType?.toUpperCase()}, Zoom: {Math.round(zoom * 100)}%
      </span>
      <button
        type="button"
        onClick={() => {
          // Removing the file clears what was read from it too
          setFileUrl(null);
          setFileName('');
          setFileType(null);
          setRawText('');
          setFormData(EMPTY_NIB_FORM);
          setFileError('');
          setTempKey(null); // a removed scan is not filed in the checklist
          if (fileInputRef.current) fileInputRef.current.value = '';
        }}
        style={{
          background: 'none',
          border: 'none',
          color: '#f87171',
          fontSize: '0.75rem',
          cursor: 'pointer',
          fontWeight: 700,
        }}
      >
        Remove Document
      </button>
    </div>
  );
}
