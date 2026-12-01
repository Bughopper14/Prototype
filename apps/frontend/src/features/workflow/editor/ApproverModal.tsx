/** Modal (A5) to choose a Master Approval for a step, stage, form section, or document. */
import {Search} from 'lucide-react';
import {useMemo, useState} from 'react';
import type {Catalog} from '../api';
import {levelsOf} from '../model';
import {Dialog} from '../ui';

export function ApproverModal({
  title,
  subtitle,
  catalog,
  currentCode,
  onSave,
  onClose,
}: {
  title: string;
  subtitle: string;
  catalog: Catalog;
  currentCode: string | null;
  onSave: (approvalCode: string | null) => void;
  onClose: () => void;
}) {
  const [selected, setSelected] = useState<string | null>(currentCode);
  const [search, setSearch] = useState('');

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return catalog.approvals;
    return catalog.approvals.filter(a => {
      if (a.name.toLowerCase().includes(q) || a.code.toLowerCase().includes(q)) return true;
      return a.levels.some(l => (l.isPicMarketing ? 'pic marketing' : l.authorityName.toLowerCase()).includes(q));
    });
  }, [catalog.approvals, search]);

  return (
    <Dialog
      title={title}
      subtitle={subtitle}
      wide
      onClose={onClose}
      actions={
        <>
          {currentCode && (
            <button type="button" className="wfm-btn ghost danger" onClick={() => onSave(null)}>
              Remove approval
            </button>
          )}
          <div className="wfm-spacer" />
          <button type="button" className="wfm-btn secondary" onClick={onClose}>
            Cancel
          </button>
          <button type="button" className="wfm-btn primary" onClick={() => onSave(selected)}>
            Save approvers
          </button>
        </>
      }
    >
      <label className="wfm-search full">
        <Search size={15} aria-hidden />
        <input value={search} onChange={e => setSearch(e.target.value)} placeholder="Search Master Approval or role" autoFocus />
      </label>

      {filtered.length === 0 ? (
        <p className="wfm-muted wfm-pad-y">No Master Approval matches “{search}”.</p>
      ) : (
        <div className="wfm-ap-list" role="radiogroup" aria-label="Master approvals">
          {filtered.map(ap => {
            const levels = levelsOf(ap);
            const checked = selected === ap.code;
            return (
              <label key={ap.code} className={`wfm-ap-option ${checked ? 'on' : ''}`}>
                <input type="radio" name="master-approval" checked={checked} onChange={() => setSelected(ap.code)} />
                <div className="wfm-ap-body">
                  <strong>{ap.name}</strong>
                  <div className="wfm-ap-levels">
                    {levels.map((lv, idx) => (
                      <div key={lv.levelNo} className="wfm-ap-level">
                        {idx > 0 && <span className="wfm-ap-then">then</span>}
                        <span className="wfm-ap-num">{idx + 1}</span>
                        <span className="wfm-ap-roles">{lv.authorities.join(' & ')}</span>
                      </div>
                    ))}
                  </div>
                </div>
              </label>
            );
          })}
        </div>
      )}
    </Dialog>
  );
}
