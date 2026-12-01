/** The deed document card: compact file card with Open link + picker/upload when editable. */
import {Upload} from 'lucide-react';
import {api} from '@/shared/lib/api';

function fmtSize(bytes?: number | null): string {
  if (!bytes || bytes <= 0) return '';
  if (bytes >= 1024 * 1024) return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
  return `${Math.max(1, Math.round(bytes / 1024))} KB`;
}

export function DeedApprovalDocument({
  application,
  canSubmit,
  busy,
  documentId,
  setDocumentId,
  url,
  files,
  setError,
  setBusy,
  checklist,
  onUpdated,
}: {
  application: any;
  canSubmit: boolean;
  busy: boolean;
  documentId: string;
  setDocumentId: (v: string) => void;
  url: string;
  files: any[];
  setError: (v: string) => void;
  setBusy: (v: boolean) => void;
  checklist: any;
  onUpdated: (a: any) => void;
}) {
  const fileObj = documentId ? files.find((f: any) => f.id === documentId) : null;
  const isPdf = (fileObj?.mimeType || '').includes('pdf') || String(fileObj?.fileName || '').toLowerCase().endsWith('.pdf');
  const sizeText = fmtSize(fileObj?.fileSize);

  if (!canSubmit && !documentId) return null;

  return (
    <section className="deed-drawer-section">
      {canSubmit && (
        <div className="deed-approval-document-picker">
          <label>
            Deed document (optional)
            <select
              aria-label="Deed document"
              value={documentId}
              disabled={busy}
              onChange={e => {
                setError('');
                setDocumentId(e.target.value);
              }}
            >
              <option value="">No attachment</option>
              {files.map((f: any) => (
                <option key={f.id} value={f.id}>
                  {f.fileName}
                </option>
              ))}
            </select>
          </label>
          <label className={`button small upload-label${busy ? ' disabled' : ''}`}>
            <Upload size={14} />
            {busy ? 'Uploading...' : 'Upload'}
            <input
              type="file"
              accept="application/pdf,image/png,image/jpeg"
              disabled={busy}
              onChange={async e => {
                const f = e.target.files?.[0];
                if (!f) return;
                setBusy(true);
                setError('');
                try {
                  const data = new FormData();
                  if (checklist?.id) data.append('checklistId', checklist.id);
                  else data.append('documentCode', 'DEED');
                  data.append('file', f);
                  const saved = await api(`/applications/${application.id}/deed-document/upload`, 'POST', data);
                  onUpdated(await api(`/applications/${application.id}`));
                  setDocumentId(saved.id);
                } catch (e: any) {
                  setError(e.message);
                } finally {
                  setBusy(false);
                  e.target.value = '';
                }
              }}
            />
          </label>
        </div>
      )}
      {documentId && (
        <div className="deed-drawer-doc-card">
          <div className="deed-drawer-doc-left">
            <span className={`r1-file-badge ${isPdf ? 'pdf' : 'img'}`}>
              {isPdf ? 'PDF' : 'IMG'}
            </span>
            <div className="deed-drawer-doc-info">
              <strong className="deed-drawer-doc-name">{fileObj?.fileName || 'Deed document'}</strong>
              <span className="deed-drawer-doc-meta">{sizeText || 'Deed file'}</span>
            </div>
          </div>
          {url && (
            <a className="deed-drawer-doc-open" href={url} target="_blank" rel="noreferrer">
              Open
            </a>
          )}
        </div>
      )}
    </section>
  );
}
