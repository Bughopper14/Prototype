/** The deed document card inside View / Review drawer: compact file card with Open / Open side by side trigger. */
import {DocumentPreviewPanel} from '@/modules/crm/fap/legal/components/legal-editor/DocumentPreviewPanel';
import {deedApprovalStatus, documentFileBadgeInfo} from '@liugong/shared';
import {useState} from 'react';

function fmtSize(bytes?: number | null): string {
  if (!bytes || bytes <= 0) return '';
  if (bytes >= 1024 * 1024) return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
  return `${Math.max(1, Math.round(bytes / 1024))} KB`;
}

export function DeedApprovalDocument({
  deed,
  canDecide = false,
  documentId,
  files,
  onOpenSideBySide,
}: {
  application?: any;
  deed?: any;
  canSubmit?: boolean;
  canDecide?: boolean;
  busy?: boolean;
  documentId: string;
  setDocumentId?: (v: string) => void;
  files: any[];
  setError?: (v: string) => void;
  setBusy?: (v: boolean) => void;
  checklist?: any;
  onOpenSideBySide: () => void;
  onUpdated?: (a: any) => void;
}) {
  const [previewOpen, setPreviewOpen] = useState(false);
  if (!documentId) return null;
  const fileObj = files.find((f: any) => f.id === documentId) || null;
  const badge = documentFileBadgeInfo(fileObj?.fileName, fileObj?.mimeType);
  const sizeText = fmtSize(fileObj?.fileSize);

  return (
    <section className="deed-drawer-section">
      <div className="deed-drawer-doc-card">
        <div className="deed-drawer-doc-left">
          <span className={`r1-file-badge ${badge.kind}`}>{badge.label}</span>
          <div className="deed-drawer-doc-info">
            <strong className="deed-drawer-doc-name">{fileObj?.fileName || 'Deed document'}</strong>
            <span className="deed-drawer-doc-meta">{sizeText || 'Deed file'}</span>
          </div>
        </div>
        {/* the reviewer checks the deed against the file side by side; everyone else just looks at the file */}
        <button
          type="button"
          className="deed-drawer-doc-open"
          onClick={canDecide ? onOpenSideBySide : () => setPreviewOpen(v => !v)}
        >
          {canDecide
            ? 'Open side by side'
            : previewOpen
              ? 'Hide preview'
              : deedApprovalStatus(deed) === 'APPROVED'
                ? 'Open'
                : 'Preview'}
        </button>
      </div>
      {previewOpen && !canDecide && (
        <DocumentPreviewPanel
          title="Deed preview"
          fileName={fileObj?.fileName || 'Deed document'}
          mime={fileObj?.mimeType}
          fileId={documentId}
          onClose={() => setPreviewOpen(false)}
        />
      )}
    </section>
  );
}
