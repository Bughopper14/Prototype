/** The checklist table with its rows, the document view and pagination. */
import {AlertCircle, ChevronLeft, ChevronRight} from 'lucide-react';
import {useState} from 'react';
import {ChecklistRowItem} from '@/modules/crm/documents/components/checklist/ChecklistRowItem';
import {DocumentInspectModal} from '@/modules/crm/documents/components/checklist/LazyDocumentInspectModal';
import type {ChecklistRow} from '@/modules/crm/documents/lib/checklist/types';

export function ChecklistTable({
  rows,
  application,
  uploadingCode,
  uploadErrors,
  actionError,
  onClearActionError,
  deletingFileId,
  onUpload,
  onDelete,
  onRequestApproval,
  onDownloadAll,
  approvalBusy,
}: {
  rows: ChecklistRow[];
  application?: any;
  uploadingCode: string | null;
  /** Upload refusals by row (chkId, else code). */
  uploadErrors?: Record<string, string>;
  /** Why the last delete, download or approval request failed: also shown inside the open document view, which covers the page. */
  actionError?: string;
  onClearActionError?: () => void;
  deletingFileId: string | null;
  onUpload: (code: string, chkId?: string, replaceFileId?: string) => void;
  onDelete: (fileId: string, code: string) => void;
  onRequestApproval?: (row: ChecklistRow) => void;
  onDownloadAll?: () => void;
  approvalBusy?: string | null;
}) {
  const columns = 4;
  const [inspectingRowKey, setInspectingRowKey] = useState<string | null>(null);
  const [inspectHistory, setInspectHistory] = useState(false);
  const [currentPage, setCurrentPage] = useState(1);
  const [pageSize, setPageSize] = useState<number | 'ALL'>('ALL');

  // mandatory documents first
  const sortedRows = [...rows.filter(r => r.isMandatory), ...rows.filter(r => !r.isMandatory)];

  const totalItems = sortedRows.length;
  const effectivePageSize = pageSize === 'ALL' ? Math.max(1, totalItems) : pageSize;
  const totalPages = Math.max(1, Math.ceil(totalItems / effectivePageSize));
  const page = Math.min(currentPage, totalPages);
  const startIndex = (page - 1) * effectivePageSize;
  const displayedRows = pageSize === 'ALL' ? sortedRows : sortedRows.slice(startIndex, startIndex + effectivePageSize);

  const inspectingRow = inspectingRowKey
    ? rows.find(r => (r.chkId || `${r.stage}_${r.code}`) === inspectingRowKey) || null
    : null;

  const renderRow = (row: ChecklistRow, idx: number) => (
    <ChecklistRowItem
      key={row.chkId || `${row.stage}_${row.code}_${idx}`}
      row={row}
      isUploading={uploadingCode === (row.chkId || row.code)}
      uploadError={uploadErrors?.[row.chkId || row.code]}
      onInspect={(r, options) => {
        onClearActionError?.();
        setInspectHistory(!!options?.history);
        setInspectingRowKey(r.chkId || `${r.stage}_${r.code}`);
      }}
      onUpload={onUpload}
      onRequestApproval={onRequestApproval}
    />
  );

  return (
    <>
      <div className="table-scroll doc-table-wrapper">
        <table className="doc-chk-table">
          <thead>
            <tr>
              <th style={{width: '38%'}}>DOCUMENT</th>
              <th style={{width: '28%'}}>APPROVAL</th>
              <th style={{width: '18%'}}>STATUS</th>
              <th style={{width: '16%', textAlign: 'right'}}></th>
            </tr>
          </thead>
          <tbody>
            {(() => {
              const mandatory = displayedRows.filter(r => r.isMandatory);
              const optional = displayedRows.filter(r => !r.isMandatory);
              return [
                ...mandatory.map((row, idx) => renderRow(row, startIndex + idx)),
                ...(optional.length > 0
                  ? [
                      <tr key="optional-divider" className="doc-chk-optional-divider">
                        <td colSpan={columns}>OPTIONAL</td>
                      </tr>,
                      ...optional.map((row, idx) => renderRow(row, startIndex + mandatory.length + idx)),
                    ]
                  : []),
              ];
            })()}

            {!rows.length && (
              <tr>
                <td colSpan={columns} style={{textAlign: 'center', padding: '40px 20px'}}>
                  <AlertCircle size={28} style={{color: '#94a3b8', margin: '0 auto 8px'}} />
                  <p style={{fontWeight: 700, color: '#475569'}}>
                    No documents in this stage yet
                  </p>
                  <small className="muted">Only documents configured in the workflow for this stage appear here.</small>
                </td>
              </tr>
            )}
          </tbody>
        </table>

        {/* Pagination & Summary Bar */}
        <div
          className="doc-pagination-bar"
          style={{
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            padding: '12px 18px',
            background: '#f8fafc',
            borderTop: '1px solid #e2e8f0',
            fontSize: '12px',
            color: '#64748b',
          }}
        >
          <div style={{display: 'flex', alignItems: 'center', gap: 14}}>
            <span>
              Showing <strong>{totalItems === 0 ? 0 : startIndex + 1}</strong> to{' '}
              <strong>{Math.min(startIndex + effectivePageSize, totalItems)}</strong> of <strong>{totalItems}</strong> documents
            </span>
            <div style={{display: 'inline-flex', alignItems: 'center', gap: 6}}>
              <span style={{color: '#94a3b8'}}>Rows per page:</span>
              <select name="rowsPerPage" aria-label="Rows per page"
                value={pageSize}
                onChange={e => {
                  setPageSize(e.target.value === 'ALL' ? 'ALL' : Number(e.target.value));
                  setCurrentPage(1);
                }}
                style={{
                  padding: '2px 8px',
                  borderRadius: 4,
                  border: '1px solid #cbd5e1',
                  fontSize: '11.5px',
                  background: '#fff',
                  color: '#334155',
                }}
              >
                <option value={5}>5</option>
                <option value={10}>10</option>
                <option value={20}>20</option>
                <option value="ALL">All</option>
              </select>
            </div>
          </div>

          {totalPages > 1 && (
            <div style={{display: 'flex', alignItems: 'center', gap: 4}}>
              <button
                type="button"
                disabled={page <= 1}
                onClick={() => setCurrentPage(p => Math.max(1, p - 1))}
                className="button small"
                style={{padding: '4px 8px', opacity: page <= 1 ? 0.5 : 1}}
              >
                <ChevronLeft size={13} />
              </button>
              {Array.from({length: totalPages}, (_, i) => i + 1).map(p => (
                <button
                  key={p}
                  type="button"
                  onClick={() => setCurrentPage(p)}
                  className={`button small ${p === page ? 'primary' : ''}`}
                  style={{padding: '3px 9px', minWidth: 28, fontSize: '11.5px'}}
                >
                  {p}
                </button>
              ))}
              <button
                type="button"
                disabled={page >= totalPages}
                onClick={() => setCurrentPage(p => Math.min(totalPages, p + 1))}
                className="button small"
                style={{padding: '4px 8px', opacity: page >= totalPages ? 0.5 : 1}}
              >
                <ChevronRight size={13} />
              </button>
            </div>
          )}
        </div>
      </div>

      {inspectingRow && (
        <DocumentInspectModal
          row={inspectingRow}
          openHistory={inspectHistory}
          application={application}
          onClose={() => setInspectingRowKey(null)}
          onUpload={onUpload}
          onDelete={onDelete}
          error={uploadErrors?.[inspectingRow.chkId || inspectingRow.code] || actionError}
          deletingFileId={deletingFileId}
          onRequestApproval={onRequestApproval}
          onDownloadAll={onDownloadAll}
          approvalBusy={approvalBusy}
        />
      )}
    </>
  );
}
