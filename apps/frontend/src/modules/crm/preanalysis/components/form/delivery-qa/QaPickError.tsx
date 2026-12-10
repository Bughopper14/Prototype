/** The reason a QA file was not attached, in red right under the upload. */
import {AlertCircle} from 'lucide-react';

export function QaPickError({message}: {message: string}) {
  if (!message) return null;
  return (
    <div
      role="alert"
      style={{
        fontSize: '0.7rem',
        color: '#b91c1c',
        fontWeight: 600,
        display: 'flex',
        alignItems: 'center',
        gap: '4px',
        marginTop: '6px',
      }}
    >
      <AlertCircle size={12} /> {message}
    </div>
  );
}
