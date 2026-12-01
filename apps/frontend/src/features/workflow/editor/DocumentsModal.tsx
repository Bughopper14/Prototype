/** Modal (A7) to pick which documents belong to a stage. */
import {Search} from 'lucide-react';
import {useMemo, useState} from 'react';
import type {Catalog} from '../api';
import {formName, plural} from '../model';
import {Dialog} from '../ui';

export function DocumentsModal({
  stageName,
  catalog,
  initialCodes,
  onSave,
  onClose,
}: {
  stageName: string;
  catalog: Catalog;
  initialCodes: string[];
  onSave: (codes: string[]) => void;
  onClose: () => void;
}) {
  const [picked, setPicked] = useState<Set<string>>(() => new Set(initialCodes));
  const [search, setSearch] = useState('');

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return catalog.documents;
    return catalog.documents.filter(d => d.name.toLowerCase().includes(q) || d.code.toLowerCase().includes(q));
  }, [catalog.documents, search]);

  const toggle = (code: string) => {
    setPicked(prev => {
      const next = new Set(prev);
      if (next.has(code)) next.delete(code);
      else next.add(code);
      return next;
    });
  };

  const fromLabel = (from: Catalog['documents'][number]['from']) => {
    if (!from) return null;
    if (from.targetType === 'FORM') return `From the ${formName(catalog, from.targetCode)}`;
    const sec = catalog.sections.find(s => s.code === from.targetCode);
    if (sec) return `From the ${formName(catalog, sec.formCode)}`;
    return null;
  };

  return (
    <Dialog
      title={`Choose documents for ${stageName}`}
      wide
      onClose={onClose}
      actions={
        <>
          <button type="button" className="wfm-btn secondary" onClick={onClose}>
            Cancel
          </button>
          <button type="button" className="wfm-btn primary" onClick={() => onSave([...picked])}>
            {initialCodes.length === 0 ? `Add ${plural(picked.size, 'document')}` : `Save ${plural(picked.size, 'document')}`}
          </button>
        </>
      }
    >
      <label className="wfm-search full">
        <Search size={15} aria-hidden />
        <input value={search} onChange={e => setSearch(e.target.value)} placeholder="Search documents" autoFocus />
      </label>

      <div className="wfm-doc-pick-list">
        {filtered.map(d => {
          const checked = picked.has(d.code);
          const hint = fromLabel(d.from);
          return (
            <label key={d.code} className={`wfm-doc-pick-row ${checked ? 'on' : ''}`}>
              <input type="checkbox" checked={checked} onChange={() => toggle(d.code)} />
              <span className="wfm-doc-pick-name">{d.name}</span>
              {hint && <span className="wfm-doc-pick-from">{hint}</span>}
            </label>
          );
        })}
        {filtered.length === 0 && <p className="wfm-muted wfm-pad-y">No documents match “{search}”.</p>}
      </div>

      <p className="wfm-doc-pick-note">
        {picked.size} selected. Next you can choose who approves each one and whether it is required.
      </p>
    </Dialog>
  );
}
