/**
 * Master Data > Document Mapping (read only): which form or section each document type follows (crm_master_mapping_documents). A document without an
 * approval of its own in the workflow follows the approval of what it is mapped to, and is uploaded only there. The mapping is part of how the app works
 * (the Document Comparison reads the signed FAP, the Legal tab uploads into the deed document), so it is shown and not edited here.
 */
import {api} from '@/shared/lib/api';
import {Search} from 'lucide-react';
import {useEffect, useMemo, useState} from 'react';

type MappingRow = {
  documentCode: string;
  documentName: string;
  targetType: 'FORM' | 'SECTION';
  targetCode: string;
  targetName: string;
  formName: string | null;
  inheritApproval: boolean;
  blockManualUpload: boolean;
};

export function DocumentMappingView() {
  const [rows, setRows] = useState<MappingRow[] | null>(null);
  const [error, setError] = useState('');
  const [search, setSearch] = useState('');

  useEffect(() => {
    api('/master-data/document-mappings')
      .then(setRows)
      .catch((e: any) => setError(e?.message || 'Could not load the document mapping.'));
  }, []);

  const shown = useMemo(() => {
    const q = search.trim().toLowerCase();
    return (rows || []).filter(r => !q || `${r.documentName} ${r.documentCode} ${r.targetName} ${r.formName || ''}`.toLowerCase().includes(q));
  }, [rows, search]);

  return (
    <div className="master-detail-content">
      {error && (
        <div className="error" role="alert" style={{marginBottom: 12}}>
          {error}
        </div>
      )}
      <div className="master-table-toolbar">
        <div className="master-table-filters">
          <div className="master-search-box master-table-search">
            <Search size={15} aria-hidden="true" />
            <input name="documentMappingSearch" value={search} onChange={e => setSearch(e.target.value)} placeholder="Search document or form" aria-label="Search document or form" />
          </div>
        </div>
      </div>
      <p className="master-cell-muted" style={{margin: '0 0 12px', fontSize: 12.5}}>
        A document with an approval of its own in the workflow follows that approval instead. Read only: the mapping is part of how the app works.
      </p>
      <div className="master-table-card">
        <div className="master-table-scroll">
          <table className="master-modern-table">
            <thead>
              <tr>
                <th>DOCUMENT TYPE</th>
                <th>CODE</th>
                <th>FOLLOWS</th>
                <th>APPROVAL</th>
                <th>UPLOADED</th>
              </tr>
            </thead>
            <tbody>
              {rows === null && !error ? (
                <tr>
                  <td colSpan={5} className="master-cell-muted">
                    Loading...
                  </td>
                </tr>
              ) : shown.length === 0 ? (
                <tr>
                  <td colSpan={5} className="master-cell-muted">
                    {search ? 'No document matches the search.' : 'No document is mapped.'}
                  </td>
                </tr>
              ) : (
                shown.map(r => (
                  <tr key={r.documentCode}>
                    <td className="master-cell-name">
                      <span>{r.documentName}</span>
                    </td>
                    <td>
                      <span className="master-code-pill">{r.documentCode}</span>
                    </td>
                    <td>
                      <div>{r.targetName}</div>
                      <div className="master-cell-muted" style={{fontSize: 12}}>
                        {r.targetType === 'FORM' ? 'Form' : r.formName ? `Section of the ${r.formName}` : 'Section'}
                      </div>
                    </td>
                    <td>{r.inheritApproval ? `Follows ${r.targetName}` : 'None'}</td>
                    <td>{r.blockManualUpload ? `Only through ${r.targetName}` : 'Document Checklist'}</td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
