/** Pop-up with every file of the Pre-analysis document: the one on screen can be switched, opened or downloaded. */
import {documentFileBadgeInfo} from '@liugong/shared';
import {Download, ExternalLink, Eye, FileText} from 'lucide-react';
import {Modal} from '@/shared/ui/Modal';
import {api} from '@/shared/lib/api';
import {formatBytes, formatDateTime} from '@/shared/lib/format';
import {usePaStudio} from '@/modules/crm/preanalysis/comparison/hooks/PaComparisonContext';
import {downloadFile} from '@/modules/crm/documents/lib/download-file';

export function PaUploadHistoryModal() {
  const {a, allFiles, activeFile, fileUrl, historyOpen, setHistoryOpen, setActiveFile, setError} = usePaStudio();
  if (!historyOpen) return null;

  async function openOriginal(f: any) {
    try {
      const url = activeFile?.id === f.id && fileUrl ? fileUrl : (await api(`/files/${f.id}/url`)).url;
      if (url) window.open(url, '_blank', 'noopener,noreferrer');
    } catch (e: any) {
      setError(e?.message || 'Failed to open file.');
    }
  }

  return (
    <Modal title="Upload History — Pre-analysis document" onClose={() => setHistoryOpen(false)}>
      <div className="modal-body" style={{maxHeight: '70vh', overflowY: 'auto'}}>
        <p className="muted" style={{marginBottom: '14px'}}>
          Debtor: <strong>{a.customer?.companyName || 'Debtor'}</strong> | Total <strong>{allFiles.length} files</strong>
        </p>
        {allFiles.length === 0 ? (
          <div style={{textAlign: 'center', padding: '32px 16px', color: '#94a3b8'}}>
            <FileText size={36} style={{margin: '0 auto 10px auto', display: 'block'}} />
            <p>No files uploaded yet.</p>
          </div>
        ) : (
          <div style={{display: 'flex', flexDirection: 'column', gap: '10px'}}>
            {allFiles.map((f: any) => {
              const shown = activeFile?.id === f.id;
              const badge = documentFileBadgeInfo(f.fileName, f.mimeType);
              const date = formatDateTime(f.createdAt);
              return (
                <div
                  key={f.id}
                  style={{
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'space-between',
                    padding: '12px 16px',
                    border: shown ? '1.5px solid #2563eb' : '1px solid #e2e8f0',
                    background: shown ? '#eff6ff' : '#ffffff',
                    borderRadius: '8px',
                    gap: '12px',
                  }}
                >
                  <div style={{display: 'flex', alignItems: 'center', gap: '12px', minWidth: 0, flex: 1}}>
                    <div className={`evidence-file-icon-box ${badge.kind}`} style={{flexShrink: 0}}>
                      <FileText size={18} />
                      <span className="evidence-file-format-tag">{badge.label}</span>
                    </div>
                    <div style={{minWidth: 0, flex: 1}}>
                      <div style={{fontWeight: 700, fontSize: '13px', color: '#0f172a', wordBreak: 'break-all'}} title={f.fileName}>
                        {f.fileName}
                      </div>
                      <div style={{fontSize: '11.5px', color: '#64748b', marginTop: '2px', display: 'flex', gap: '8px', flexWrap: 'wrap'}}>
                        <span>{formatBytes(f.fileSize, {style: 'b', placeholder: '0 B'})}</span>
                        {date && <span>{date}</span>}
                        {f.uploadedBy && <span>Uploaded by: {f.uploadedBy}</span>}
                        <span style={{fontWeight: 700, color: f.isCurrent ? '#059669' : '#94a3b8'}}>{f.isCurrent ? 'Current file' : 'Earlier file'}</span>
                      </div>
                    </div>
                  </div>
                  <div style={{display: 'flex', alignItems: 'center', gap: '6px', flexShrink: 0}}>
                    <button
                      type="button"
                      className={`button small ${shown ? 'primary' : ''}`}
                      onClick={() => {
                        if (shown) openOriginal(f);
                        else {
                          setActiveFile(f);
                          setHistoryOpen(false);
                        }
                      }}
                      title={shown ? 'Open the file shown now in a new tab' : 'Show this file and its own comparison (read-only for an earlier file)'}
                    >
                      {shown ? <ExternalLink size={13} /> : <Eye size={13} />} {shown ? 'Shown now' : 'Show'}
                    </button>
                    <button
                      type="button"
                      className="button small"
                      title="Download file"
                      aria-label="Download file"
                      style={{display: 'inline-flex', alignItems: 'center'}}
                      onClick={() => downloadFile(f.id).catch((e: any) => setError(e?.message || 'Unable to download the document.'))}
                    >
                      <Download size={13} />
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>
      <div className="modal-actions">
        <button className="button" onClick={() => setHistoryOpen(false)}>
          Close
        </button>
      </div>
    </Modal>
  );
}
