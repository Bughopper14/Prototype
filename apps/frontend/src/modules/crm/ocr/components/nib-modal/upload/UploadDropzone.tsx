/** Drop area shown until a NIB file is verified by OCR. */
import {Loader2, Upload} from 'lucide-react';
import {useNibOcrModalContext} from '@/modules/crm/ocr/components/nib-modal/NibOcrModalContext';

export function UploadDropzone() {
  const {fileInputRef, isDragging, setIsDragging, handleDrop, nibAcceptLabel, ocrLoading} = useNibOcrModalContext();
  return (
    <div
      onDragOver={e => {
        e.preventDefault();
        e.stopPropagation();
        if (!ocrLoading) setIsDragging(true);
      }}
      onDragEnter={e => {
        e.preventDefault();
        e.stopPropagation();
        if (!ocrLoading) setIsDragging(true);
      }}
      onDragLeave={e => {
        e.preventDefault();
        e.stopPropagation();
        setIsDragging(false);
      }}
      onDrop={e => {
        if (ocrLoading) {
          e.preventDefault();
          e.stopPropagation();
          return;
        }
        handleDrop(e);
      }}
      onClick={() => {
        if (!ocrLoading) fileInputRef.current?.click();
      }}
      style={{
        border: isDragging ? '2px dashed #2563eb' : '2px dashed #94a3b8',
        borderRadius: 12,
        padding: '40px 24px',
        textAlign: 'center',
        background: isDragging ? '#eff6ff' : '#f8fafc',
        cursor: ocrLoading ? 'wait' : 'pointer',
        position: 'relative',
        transition: 'all 0.2s ease',
        flex: '1 1 0',
        minHeight: '380px',
        display: 'flex',
        flexDirection: 'column',
        alignItems: 'center',
        justifyContent: 'center',
        gap: 16,
      }}
    >
      <div
        style={{
          width: 64,
          height: 64,
          borderRadius: '50%',
          background: isDragging ? '#dbeafe' : '#e0f2fe',
          color: '#2563eb',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
          boxShadow: '0 4px 12px rgba(37, 99, 235, 0.12)',
        }}
      >
        {ocrLoading ? <Loader2 size={32} className="spin" /> : <Upload size={32} />}
      </div>
      <div>
        <b style={{fontSize: '1.05rem', color: '#0f172a', display: 'block', marginBottom: 4}}>
          {ocrLoading ? 'Scanning NIB Document...' : isDragging ? 'Drop NIB Document Here' : 'Click or Drag NIB File Here'}
        </b>
        <span style={{fontSize: '0.84rem', color: '#64748b'}}>
          {ocrLoading ? 'Validating and reading document via OCR Engine' : `Supported formats: ${nibAcceptLabel}`}
        </span>
      </div>
      {!ocrLoading && (
        <button
          type="button"
          className="button primary small"
          onClick={e => {
            e.stopPropagation();
            fileInputRef.current?.click();
          }}
          style={{marginTop: 8}}
        >
          <Upload size={14} style={{marginRight: 6}} /> Browse File
        </button>
      )}
    </div>
  );
}
