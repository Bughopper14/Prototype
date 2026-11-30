import {api} from '@/shared/lib/api';
import {Badge} from '@/shared/ui/Badge';
import {label} from '@liugong/shared';
import {ChevronRight, FolderCheck, Search} from 'lucide-react';
import {useEffect, useState} from 'react';

export function DocumentDesk({
  rows,
  open,
}: {
  rows: any[];
  open: (id: string, tab?: number) => void;
}) {
  const [items, setItems] = useState<any[]>([]),
    [search, setSearch] = useState(''),
    [department, setDepartment] = useState('ALL'),
    [status, setStatus] = useState('OPEN'),
    [error, setError] = useState('');
  useEffect(() => {
    api('/document-desk')
      .then(setItems)
      .catch(e => setError(e.message));
  }, [rows]);
  const isApproved = (d: any) => d.approvalStatus === 'APPROVED';
  const badgeStatus = (d: any) =>
    d.approvalStatus && d.approvalStatus !== 'NOT_STARTED' ? d.approvalStatus : d.status;
  const visible = items.filter(
    d =>
      (status === 'ALL' || (status === 'OPEN' ? !isApproved(d) : isApproved(d))) &&
      (department === 'ALL' || d.assigned_role === department) &&
      (d.company_name + ' ' + (d.application_number || d.application_id) + ' ' + d.document_name)
        .toLowerCase()
        .includes(search.toLowerCase()),
  );
  const openCount = items.filter(d => !isApproved(d)).length;
  return (
    <>
      <div className="stats-grid">
        <div className="stat-card">
          <div className="stat-top">Documents to review</div>
          <strong>{openCount}</strong>
          <small>Checklist items awaiting completion or verification</small>
        </div>
        <div className="stat-card">
          <div className="stat-top">Verified documents</div>
          <strong>{items.length - openCount}</strong>
          <small>Checklist items marked verified</small>
        </div>
        <div className="stat-card">
          <div className="stat-top">Applications</div>
          <strong>{new Set(items.map(d => d.application_id)).size}</strong>
          <small>Applications with document checklists</small>
        </div>
      </div>
      <section className="panel applications-panel">
        <div className="panel-head">
          <h2>
            Document checklist queue <span>{visible.length}</span>
          </h2>
          <span className="subtle-chip">Open an item to review its documents</span>
        </div>
        <div className="table-toolbar">
          <div className="search">
            <Search size={17} />
            <input
              aria-label="Search documents"
              placeholder="Search company, FAP, or document..."
              value={search}
              onChange={e => setSearch(e.target.value)}
            />
          </div>
          <div className="filters">
            <select
              aria-label="Filter document status"
              value={status}
              onChange={e => setStatus(e.target.value)}
            >
              <option value="OPEN">Needs action</option>
              <option value="APPROVED">Verified</option>
              <option value="ALL">All documents</option>
            </select>
            <select
              aria-label="Filter assigned department"
              value={department}
              onChange={e => setDepartment(e.target.value)}
            >
              <option value="ALL">All departments</option>
              {[...new Set(items.map(d => d.assigned_role).filter(Boolean))].sort().map((r: any) => (
                <option value={r} key={r}>
                  {label(r)}
                </option>
              ))}
            </select>
          </div>
        </div>
        {error && <div className="error">{error}</div>}
        <div className="table-scroll">
          <table className="data-table">
            <thead>
              <tr>
                <th>DOCUMENT</th>
                <th>COMPANY / FAP</th>
                <th>OWNER</th>
                <th>REQUIRED</th>
                <th>FILES</th>
                <th>STATUS</th>
                <th />
              </tr>
            </thead>
            <tbody>
              {visible.map(d => (
                <tr
                  key={d.checklist_id}
                  onClick={() => open(d.application_number || d.application_id, 6)}
                  tabIndex={0}
                  onKeyDown={e => {
                    if (e.key === 'Enter' || e.key === ' ') open(d.application_number || d.application_id, 6);
                  }}
                >
                  <td>
                    <b>{d.document_name}</b>
                    <small>{d.document_code}</small>
                  </td>
                  <td>
                    <div className="company-cell">
                      <div>
                        <b>{d.company_name}</b>
                        <small>{d.application_number || d.application_id}</small>
                      </div>
                    </div>
                  </td>
                  <td>
                    <span className="branch">{label(d.assigned_role)}</span>
                  </td>
                  <td>{d.is_mandatory ? 'Yes' : 'No'}</td>
                  <td>{d.file_count || 0}</td>
                  <td>
                    {d.approvalStatus === 'WAITING_COMPARISON' ? (
                      <span className="badge in_approval">
                        <i />
                        Waiting for Document Comparison
                      </span>
                    ) : (
                      <Badge status={badgeStatus(d)} />
                    )}
                  </td>
                  <td>
                    <ChevronRight size={16} />
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
          {!visible.length && (
            <div className="empty">
              <FolderCheck size={26} />
              <h3>No checklist items found</h3>
              <p>Try another filter or search.</p>
            </div>
          )}
        </div>
      </section>
    </>
  );
}
