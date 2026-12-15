/**
 * Master Data > Document Rules: every document type (plus OTHER for custom typed documents) and its FILE business rules.
 * Edit opens a drawer with the FILE business rules to tick; a document type can have several and an upload must pass all of them.
 * Without an attached rule, uploads of that document type fall back to the default file types.
 */
import {useCrm} from '@/modules/crm/shell/components/CrmProvider';
import {useCanManageMasterData} from '@/modules/crm/master-data/hooks/useCanManageMasterData';
import {api} from '@/shared/lib/api';
import {refreshAttachedDocumentRules, refreshMasterData} from '@/shared/master-data';
import {Modal} from '@/shared/ui/Modal';
import {describeRule} from '@liugong/shared';
import {Pencil, Search, X} from 'lucide-react';
import {useCallback, useEffect, useMemo, useState} from 'react';
import {createPortal} from 'react-dom';
import type {BusinessRuleRow} from './BusinessRulesView';

export type RuleDocument = {
  code: string;
  name: string;
  title: string;
  defaultSection: string | null;
  description: string | null;
  isOther: boolean;
  ruleCodes: string[];
};

export function DocumentRulesView({onChanged}: {onChanged?: () => void}) {
  const {notify} = useCrm();
  const canManage = useCanManageMasterData();
  const [docs, setDocs] = useState<RuleDocument[] | null>(null);
  const [rules, setRules] = useState<BusinessRuleRow[]>([]);
  const [error, setError] = useState('');
  const [search, setSearch] = useState('');
  const [onlyWithRules, setOnlyWithRules] = useState(false);
  const [editing, setEditing] = useState<RuleDocument | null>(null);

  const load = useCallback(async () => {
    try {
      const [d, r] = await Promise.all([
        api('/master-data/document-rules'),
        api('/master-data/business-rules'),
      ]);
      setDocs(d);
      setRules(r);
      setError('');
    } catch (e: any) {
      setError(e?.message || 'The document rules could not be loaded.');
    }
  }, []);

  useEffect(() => void load(), [load]);

  const ruleByCode = useMemo(() => new Map(rules.map(r => [r.code, r])), [rules]);
  const allDocs = docs || [];
  const withRulesCount = allDocs.filter(d => d.ruleCodes.length > 0).length;

  const rows = useMemo(() => {
    const q = search.trim().toLowerCase();
    return allDocs.filter(d => {
      if (onlyWithRules && !d.ruleCodes.length) return false;
      if (!q) return true;
      const ruleText = d.ruleCodes
        .map(c => {
          const r = ruleByCode.get(c);
          return r ? `${r.code} ${r.name || ''} ${describeRule(r)}` : c;
        })
        .join(' ');
      return [d.name, d.code, d.title, d.defaultSection || '', d.description || '', ruleText]
        .join(' ')
        .toLowerCase()
        .includes(q);
    });
  }, [allDocs, onlyWithRules, ruleByCode, search]);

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
            <Search size={15} />
            <input
              name="searchDocumentRules"
              type="search"
              value={search}
              onChange={e => setSearch(e.target.value)}
              placeholder="Search document type, code or rule"
              aria-label="Search document rules"
            />
          </div>
          <div className="master-status-segmented" role="tablist" aria-label="Filter by rules">
            <button
              type="button"
              role="tab"
              aria-selected={!onlyWithRules}
              className={`master-status-pill ${!onlyWithRules ? 'active' : ''}`}
              onClick={() => setOnlyWithRules(false)}
            >
              All <span className="master-status-count">{allDocs.length}</span>
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={onlyWithRules}
              className={`master-status-pill ${onlyWithRules ? 'active' : ''}`}
              onClick={() => setOnlyWithRules(true)}
            >
              With rules <span className="master-status-count">{withRulesCount}</span>
            </button>
          </div>
        </div>
      </div>

      <div className="master-table-card">
        <div className="master-table-scroll">
          <table className="master-modern-table">
            <thead>
              <tr>
                <th>DOCUMENT TYPE</th>
                <th>CODE</th>
                <th>SECTION</th>
                <th>BUSINESS RULES (FILE TYPES)</th>
                {canManage && <th className="master-col-menu" aria-label="Actions" />}
              </tr>
            </thead>
            <tbody>
              {rows.map(d => {
                const attached = d.ruleCodes
                  .map(code => ruleByCode.get(code))
                  .filter((r): r is BusinessRuleRow => !!r);
                return (
                  <tr key={d.code}>
                    <td className="master-cell-name">
                      <span>{d.name}</span>
                      {d.isOther && (
                        <span className="master-inline-meta" title="Applies to any custom document added by typing a new name on an application checklist">
                          All custom typed documents
                        </span>
                      )}
                    </td>
                    <td>
                      <code className="master-code-pill">{d.code}</code>
                    </td>
                    <td className="master-cell-muted">{d.defaultSection || '—'}</td>
                    <td>
                      {attached.length ? (
                        <div className="master-rules-chips">
                          {attached.map(r => (
                            <span
                              key={r.code}
                              className={`master-rule-chip${r.isActive ? '' : ' is-off'}`}
                              title={r.name ? `${r.name} (${r.code})` : r.code}
                            >
                              {describeRule(r)}
                              {!r.isActive && <em>off</em>}
                            </span>
                          ))}
                        </div>
                      ) : (
                        <span className="master-cell-muted">No rules</span>
                      )}
                    </td>
                    {canManage && (
                      <td className="master-col-menu">
                        <div className="master-row-actions">
                          <button
                            type="button"
                            className="master-row-action-btn"
                            aria-label={`Edit the rules of ${d.name}`}
                            onClick={() => setEditing(d)}
                          >
                            <Pencil size={13} />
                            <span>Edit</span>
                          </button>
                        </div>
                      </td>
                    )}
                  </tr>
                );
              })}
              {docs && !rows.length && (
                <tr>
                  <td colSpan={canManage ? 5 : 4} className="master-table-empty">
                    {onlyWithRules && !search
                      ? 'No document type has a file-type business rule yet.'
                      : 'No matching document types found.'}
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </div>

      {editing && (
        <DocumentRulesDrawer
          key={editing.code}
          doc={editing}
          rules={rules}
          onClose={() => setEditing(null)}
          onSaved={saved => {
            setDocs(list => (list || []).map(d => (d.code === saved.code ? saved : d)));
            setEditing(null);
            notify(`Rules of ${saved.name} saved`);
            void refreshAttachedDocumentRules();
            void refreshMasterData(true, true).catch(() => {});
            onChanged?.();
          }}
        />
      )}
    </div>
  );
}

function DocumentRulesDrawer({
  doc,
  rules,
  onClose,
  onSaved,
}: {
  doc: RuleDocument;
  rules: BusinessRuleRow[];
  onClose: () => void;
  onSaved: (d: RuleDocument) => void;
}) {
  const [picked, setPicked] = useState<Set<string>>(() => new Set(doc.ruleCodes));
  const [busy, setBusy] = useState(false);
  const [submitError, setSubmitError] = useState('');

  const options = rules.filter(
    r => r.valueType === 'FILE' && (r.isActive || doc.ruleCodes.includes(r.code)),
  );

  function toggle(code: string) {
    setPicked(prev => {
      const next = new Set(prev);
      if (next.has(code)) next.delete(code);
      else next.add(code);
      return next;
    });
  }

  async function save() {
    setBusy(true);
    setSubmitError('');
    try {
      onSaved(
        await api(`/master-data/document-rules/${encodeURIComponent(doc.code)}`, 'PUT', {
          ruleCodes: [...picked],
        }),
      );
    } catch (e: any) {
      setSubmitError(e?.message || 'The rules of this document type could not be saved.');
    } finally {
      setBusy(false);
    }
  }

  return createPortal(
    <Modal
      title={`Business rules of ${doc.name}`}
      onClose={onClose}
      busy={busy}
      hideHeader
      variant="drawer"
      backdropClassName="master-drawer-scrim"
      className="master-item-drawer"
    >
      <div className="master-drawer-head">
        <div>
          <h2>File-type rules</h2>
          <p className="master-drawer-sub">
            {doc.name} ({doc.code})
          </p>
        </div>
        <button
          type="button"
          className="master-drawer-close"
          disabled={busy}
          onClick={onClose}
          aria-label="Close"
        >
          <X size={18} />
        </button>
      </div>
      <form
        className="master-drawer-form"
        onSubmit={e => {
          e.preventDefault();
          void save();
        }}
      >
        <div className="master-drawer-body">
          <p className="master-field-hint">
            {doc.isOther
              ? 'Applies to every custom document added by typing a new name ("Others") on an application checklist. Without a ticked rule, uploads are refused until a rule is set.'
              : 'Tick every file-type rule uploads of this document must pass. Without a ticked rule, uploads are refused until a rule is set.'}
          </p>
          {options.length ? (
            <div className="master-rule-options" role="group" aria-label="File-type rules">
              {options.map(r => (
                <label key={r.code} className={`master-rule-option${picked.has(r.code) ? ' is-picked' : ''}`}>
                  <input
                    name={`doc-rule-${r.code}`}
                    type="checkbox"
                    checked={picked.has(r.code)}
                    onChange={() => toggle(r.code)}
                  />
                  <span className="master-rule-option-text">
                    <strong>{r.name || describeRule(r)}</strong>
                    <span className="master-rule-option-cond">{describeRule(r)}</span>
                  </span>
                  {!r.isActive && <em className="master-rule-option-off">off</em>}
                </label>
              ))}
            </div>
          ) : (
            <p className="master-rules-none">
              No file-type rules yet. Add a File type rule in Master Data, Business Rules.
            </p>
          )}
          {submitError && (
            <div className="error" role="alert">
              {submitError}
            </div>
          )}
        </div>
        <div className="master-drawer-footer">
          <div className="master-drawer-footer-status">
            <span>
              {picked.size} {picked.size === 1 ? 'rule' : 'rules'} ticked
            </span>
          </div>
          <div className="master-drawer-footer-actions">
            <button type="button" className="master-drawer-btn-secondary" disabled={busy} onClick={onClose}>
              Cancel
            </button>
            <button type="submit" className="master-add-primary-btn" disabled={busy}>
              {busy ? 'Saving…' : 'Save rules'}
            </button>
          </div>
        </div>
      </form>
    </Modal>,
    document.body,
  );
}
