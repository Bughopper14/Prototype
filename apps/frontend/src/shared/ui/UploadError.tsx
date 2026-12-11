/** Why a file was not uploaded (wrong type, too large, or the server refused it), in red right under the upload box. */
import {AlertCircle} from 'lucide-react';
import type {CSSProperties} from 'react';

export function UploadError({message, style}: {message?: string | null; style?: CSSProperties}) {
  if (!message) return null;
  return (
    <div
      role="alert"
      className="upload-error"
      style={{
        fontSize: '0.75rem',
        color: '#b91c1c',
        fontWeight: 600,
        display: 'flex',
        alignItems: 'flex-start',
        gap: '4px',
        marginTop: '6px',
        textAlign: 'left',
        ...style,
      }}
    >
      <AlertCircle size={13} style={{flexShrink: 0, marginTop: 1}} /> <span>{message}</span>
    </div>
  );
}
