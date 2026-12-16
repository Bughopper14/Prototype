/** Upload area shown while no QA document is attached. */
import {Upload} from 'lucide-react';
import {UploadError} from '@/shared/ui/UploadError';
import {useQaFilePick} from './useQaFilePick';

export function QaUploadDropzone() {
  const {accept, typesText, pick, error} = useQaFilePick();
  return (
    <>
      <label
        data-edit-only
        style={{
          display: 'flex',
          flexDirection: 'column',
          alignItems: 'center',
          justifyContent: 'center',
          padding: '16px 12px',
          border: '1.5px dashed #94a3b8',
          borderRadius: '6px',
          background: '#f8fafc',
          cursor: 'pointer',
          transition: 'all 0.15s ease',
        }}
        onDragOver={e => {
          e.preventDefault();
        }}
        onDrop={e => {
          e.preventDefault();
          const file = e.dataTransfer.files?.[0];
          pick(file);
        }}
      >
        <Upload size={22} style={{color: '#0284c7', marginBottom: '6px'}} />
        <span style={{fontSize: '0.78rem', fontWeight: 700, color: '#0f294a', marginBottom: '2px'}}>
          Click or drag QA document here to upload
        </span>
        <span style={{fontSize: '0.68rem', color: '#64748b'}}>Supports {typesText}</span>
        <input
          type="file"
          id="input-upload-qa-doc"
          accept={accept}
          style={{display: 'none'}}
          onChange={e => {
            const file = e.target.files?.[0];
            pick(file);
            e.target.value = '';
          }}
        />
      </label>
      <UploadError message={error} />
    </>
  );
}
