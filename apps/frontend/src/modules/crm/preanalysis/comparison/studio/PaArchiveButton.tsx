/** The "Pre-analysis Stage Archive" button of the Pre Analysis Form tab (the counterpart of the button in the FAP Form tab) and its modal. */
import {useState} from 'react';
import {Archive} from 'lucide-react';
import {api} from '@/shared/lib/api';
import {PaArchiveModal} from '@/modules/crm/preanalysis/comparison/studio/PaArchiveModal';

export function PaArchiveButton({a, notify}: {a: any; notify: (msg: string, tone?: 'info' | 'error') => void}) {
  const [open, setOpen] = useState(false);
  const [archives, setArchives] = useState<any[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [idx, setIdx] = useState(0);

  const openArchive = async () => {
    setOpen(true);
    setLoading(true);
    setError('');
    try {
      const res = await api(`/applications/${a.id}/pre-analysis-archive`);
      setArchives(Array.isArray(res?.archives) ? res.archives : Array.isArray(res) ? res : []);
      setIdx(0);
    } catch (e: any) {
      setError('Failed to load the Pre-analysis archive: ' + (e?.message || ''));
    } finally {
      setLoading(false);
    }
  };

  return (
    <>
      <button
        type="button"
        className="button small"
        style={{background: '#f8fafc', color: '#002c5f', borderColor: '#cbd5e1', display: 'inline-flex', alignItems: 'center', gap: 6}}
        onClick={openArchive}
        title="View the read-only snapshots of the Pre-analysis stage: the Pre-analysis data, the OCR differences, the remarks and the storage path of the signed document"
      >
        <Archive size={14} />
        <span>Pre-analysis Stage Archive</span>
      </button>
      {open && (
        <PaArchiveModal application={a} archives={archives} loading={loading} error={error} selectedIndex={idx} onSelectIndex={setIdx} onClose={() => setOpen(false)} notify={notify} />
      )}
    </>
  );
}
