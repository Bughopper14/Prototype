/** Makes the FAP number of an application on request (an application is created without one). */
import {api} from '@/shared/lib/api';
import {Hash} from 'lucide-react';
import {useState} from 'react';

export function GenerateFapNumberButton({
  applicationId,
  onGenerated,
  notify: _notify,
}: {
  applicationId: string;
  /** Called with the updated application, so the screen shows the new number. */
  onGenerated: (application: any) => void;
  notify?: (message: string, tone?: 'info' | 'error') => void;
}) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  async function generate() {
    setBusy(true);
    setError('');
    try {
      const updated = await api(`/applications/${applicationId}/fap-number`, 'POST', {});
      onGenerated(updated);
    } catch (e: any) {
      setError(e.message || 'Could not generate the FAP number');
    } finally {
      setBusy(false);
    }
  }
  return (
    <span style={{display: 'inline-flex', flexDirection: 'column', alignItems: 'flex-start'}}>
      <button type="button" className="button small" disabled={busy} onClick={generate} title="The FAP number is made only when it is needed">
        <Hash size={13} /> {busy ? 'Generating…' : 'Generate FAP number'}
      </button>
      {error && (
        <small className="input-validation-error" role="alert" style={{marginTop: 4}}>
          {error}
        </small>
      )}
    </span>
  );
}
