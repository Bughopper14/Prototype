import {Modal} from '@/shared/ui/Modal';
import {ArchiveSnapshotViewer} from '@/modules/crm/fap/components/archive/ArchiveSnapshotViewer';
import {ArchiveDiscrepancies} from '@/modules/crm/fap/components/archive/ArchiveDiscrepancies';
import {ArchiveRemarks} from '@/modules/crm/fap/components/archive/ArchiveRemarks';
import {ArchiveStorageCard} from '@/modules/crm/fap/components/archive/ArchiveStorageCard';
import {ArchiveMetadataBanner} from '@/modules/crm/fap/components/archive/ArchiveMetadataBanner';
import {ArchiveVersionSelector} from '@/modules/crm/fap/components/archive/ArchiveVersionSelector';
import {Archive, Loader2, ShieldCheck} from 'lucide-react';
import {useState} from 'react';

export function FapArchiveModal({
  application,
  archives,
  loading,
  selectedIndex,
  onSelectIndex,
  onClose,
  notify,
}: {
  application: any;
  archives: any[];
  loading: boolean;
  selectedIndex: number;
  onSelectIndex: (i: number) => void;
  onClose: () => void;
  notify: (msg: string) => void;
}) {
  const current = archives[selectedIndex] || null;
  const [copied, setCopied] = useState(false);
  const [showSnapshotJson, setShowSnapshotJson] = useState(false);

  const handleCopyPath = (pathText: string) => {
    if (!pathText) return;
    navigator.clipboard.writeText(pathText);
    setCopied(true);
    notify('Storage path copied to clipboard');
    setTimeout(() => setCopied(false), 2000);
  };

  const discrepancies = Array.isArray(current?.discrepancies) ? current.discrepancies : [];

  return (
    <Modal
      title="FAP Stage Submission Archive (Read-only Records)"
      onClose={onClose}
      className="modal-fap-comparison"
    >
      <div className="modal-body" style={{maxHeight: '80vh', overflowY: 'auto'}}>
        <div
          style={{
            display: 'flex',
            justifyContent: 'space-between',
            alignItems: 'center',
            marginBottom: 16,
            background: '#f1f5f9',
            padding: '12px 16px',
            borderRadius: 8,
            border: '1px solid #e2e8f0',
          }}
        >
          <div>
            <div style={{fontWeight: 700, fontSize: 15, color: '#002060'}}>
              {application.customer?.companyName || application.companyName || 'Application'},{' '}
              {application.fapNumber || 'FAP Intake'}
            </div>
            <div style={{fontSize: 12, color: '#64748b', marginTop: 2}}>
              Snapshots saved when a signed FAP is uploaded, when the FAP stage is submitted, and when its approval is decided.
              A snapshot made at upload is removed if the file is replaced before the stage is submitted.
            </div>
          </div>
          <span
            className="subtle-chip"
            style={{
              background: '#ecfdf5',
              color: '#047857',
              borderColor: '#a7f3d0',
              fontWeight: 700,
              display: 'inline-flex',
              alignItems: 'center',
              gap: 4,
            }}
          >
            <ShieldCheck size={14} /> Read-only snapshot
          </span>
        </div>

        {loading ? (
          <div style={{padding: 40, textAlign: 'center', color: '#64748b'}}>
            <Loader2 size={24} className="spin" style={{margin: '0 auto 8px'}} />
            <div>Loading submission archives from database...</div>
          </div>
        ) : archives.length === 0 ? (
          <div
            style={{
              padding: 32,
              textAlign: 'center',
              background: '#fafafa',
              borderRadius: 8,
              border: '1px dashed #cbd5e1',
            }}
          >
            <Archive size={28} style={{color: '#94a3b8', margin: '0 auto 8px'}} />
            <h4 style={{margin: '0 0 4px', color: '#334155'}}>No snapshots yet for this application</h4>
            <p style={{margin: 0, fontSize: 13, color: '#64748b'}}>
              A snapshot of the FAP data, the comparison remarks and the OCR comparison is saved when a signed FAP is
              uploaded, when the FAP stage is submitted, and when its approval is decided.
            </p>
          </div>
        ) : (
          <div style={{display: 'flex', flexDirection: 'column', gap: 16}}>
            {/* Version / snapshot selector if more than 1 */}
            <ArchiveVersionSelector
              archives={archives}
              selectedIndex={selectedIndex}
              onSelectIndex={onSelectIndex}
            />

            {/* Snapshot Metadata Banner */}
            <ArchiveMetadataBanner current={current} />

            {/* Document Storage Location Card */}
            <ArchiveStorageCard current={current} copied={copied} handleCopyPath={handleCopyPath} />

            {/* Document Comparison Remarks */}
            <ArchiveRemarks current={current} />

            {/* OCR Discrepancies / Differences Table */}
            <ArchiveDiscrepancies discrepancies={discrepancies} state={current?.comparisonState} />

            {/* System FAP Snapshot Collapsible Viewer */}
            <ArchiveSnapshotViewer
              current={current}
              showSnapshotJson={showSnapshotJson}
              setShowSnapshotJson={setShowSnapshotJson}
            />
          </div>
        )}
      </div>
      <div className="modal-actions">
        <button type="button" className="button primary" onClick={onClose}>
          Close
        </button>
      </div>
    </Modal>
  );
}
