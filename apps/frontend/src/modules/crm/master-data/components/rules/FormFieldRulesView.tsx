/**
 * Master Data > Form Field Rules: every form field, how it is filled in (FIELD_KINDS) and its business rules. Edit opens a drawer with the
 * rules of the field's value type to tick; a field can have several and a value must pass all of them. Kinds without a single value
 * (ticks, lists, notes, system values) show why they take no rules. File fields take file type rules, checked when a file is picked.
 * The rules check what users type or change; values saved before stay as they are.
 */
import {useCrm} from '@/modules/crm/shell/components/CrmProvider';
import {useCanManageMasterData} from '@/modules/crm/master-data/hooks/useCanManageMasterData';
import {api} from '@/shared/lib/api';
import {refreshAttachedRules} from '@/shared/master-data';
import {describeRule, FIELD_KINDS, type FieldKind, type RuleValueType} from '@liugong/shared';
import {Pencil, Search, X} from 'lucide-react';
import {useCallback, useEffect, useMemo, useState} from 'react';
import {createPortal} from 'react-dom';
import type {BusinessRuleRow} from './BusinessRulesView';

type RuleField = {
  code: string;
  formCode: string;
  formName: string;
  sectionCode: string;
  sectionName: string;
  label: string;
  valueType: RuleValueType;
  kind: FieldKind;
  ruleIds: string[];
};

const KIND_ORDER = Object.keys(FIELD_KINDS) as FieldKind[];
const valueWord = (t: RuleValueType) => t.toLowerCase();

export function FormFieldRulesView({onChanged}: {onChanged?: () => void}) {
  const {notify} = useCrm();
  const canManage = useCanManageMasterData();
  const [fields, setFields] = useState<RuleField[] | null>(null);
  const [rules, setRules] = useState<BusinessRuleRow[]>([]);
  const [error, setError] = useState('');
  const [search, setSearch] = useState('');
  // one filter for form and section: '' (everything), 'form:<form code>' or 'section:<section code>'
  const [scope, setScope] = useState('');
  const [kind, setKind] = useState<FieldKind | ''>('');
  const [onlyWithRules, setOnlyWithRules] = useState(false);
  const [editing, setEditing] = useState<RuleField | null>(null);

  const load = useCallback(async () => {
    try {
      const [f, r] = await Promise.all([
        api('/master-data/form-field-rules'),
        api('/master-data/business-rules'),
      ]);
      setFields(f);
      setRules(r);
      setError('');
    } catch (e: any) {
      setError(e?.message || 'The form fields could not be loaded.');
    }
  }, []);
  useEffect(() => void load(), [load]);

  const ruleById = useMemo(() => new Map(rules.map(r => [r.id, r])), [rules]);
  // the forms in screen order, each with its sections
  const forms = useMemo(() => {
    const byForm = new Map<string, {code: string; name: string; sections: Map<string, string>}>();
    for (const f of fields || []) {
      const form = byForm.get(f.formCode) ?? {code: f.formCode, name: f.formName, sections: new Map()};
      form.sections.set(f.sectionCode, f.sectionName);
      byForm.set(f.formCode, form);
    }
    return [...byForm.values()].map(f => ({
      ...f,
      sections: [...f.sections].map(([code, name]) => ({code, name})),
    }));
  }, [fields]);

  const inScope = useMemo(
    () =>
      (fields || []).filter(f =>
        !scope
          ? true
          : scope.startsWith('form:')
            ? f.formCode === scope.slice(5)
            : f.sectionCode === scope.slice(8),
      ),
    [fields, scope],
  );
  const kindCounts = useMemo(() => {
    const counts = new Map<FieldKind, number>();
    for (const f of inScope) counts.set(f.kind, (counts.get(f.kind) || 0) + 1);
    return counts;
  }, [inScope]);
  const ofKind = useMemo(() => inScope.filter(f => !kind || f.kind === kind), [inScope, kind]);
  const withRulesCount = ofKind.filter(f => f.ruleIds.length).length;
  const rows = useMemo(() => {
    const q = search.trim().toLowerCase();
    return ofKind.filter(f => {
      if (onlyWithRules && !f.ruleIds.length) return false;
      if (!q) return true;
      const ruleText = f.ruleIds.map(id => ruleById.get(id)?.code || '').join(' ');
      return [f.label, f.code, f.sectionName, f.formName, FIELD_KINDS[f.kind].label, ruleText]
        .join(' ')
        .toLowerCase()
        .includes(q);
    });
  }, [ofKind, onlyWithRules, search, ruleById]);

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
            <input name="searchFormFields"
              type="search"
              value={search}
              onChange={e => setSearch(e.target.value)}
              placeholder="Search field, section or rule"
              aria-label="Search form fields"
            />
          </div>
          <select name="formScope"
            className="master-rules-filter master-rules-scope"
            aria-label="Form and section"
            value={scope}
            onChange={e => setScope(e.target.value)}
          >
            <option value="">All forms and sections</option>
            {forms.map(f => (
              <optgroup key={f.code} label={f.name}>
                <option value={`form:${f.code}`}>All of {f.name}</option>
                {f.sections.map(sec => (
                  <option key={sec.code} value={`section:${sec.code}`}>
                    {sec.name}
                  </option>
                ))}
              </optgroup>
            ))}
          </select>
          <select name="inputKind"
            className="master-rules-filter"
            aria-label="Input kind"
            value={kind}
            onChange={e => setKind(e.target.value as FieldKind | '')}
          >
            <option value="">All input kinds</option>
            {KIND_ORDER.filter(k => kindCounts.get(k)).map(k => (
              <option key={k} value={k}>
                {FIELD_KINDS[k].label} ({kindCounts.get(k)})
              </option>
            ))}
          </select>
          <div className="master-status-segmented" role="tablist" aria-label="Filter by rules">
            <button
              type="button"
              role="tab"
              aria-selected={!onlyWithRules}
              className={`master-status-pill ${!onlyWithRules ? 'active' : ''}`}
              onClick={() => setOnlyWithRules(false)}
            >
              All <span className="master-status-count">{ofKind.length}</span>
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
                <th>FIELD</th>
                <th>FORM</th>
                <th>SECTION</th>
                <th>INPUT</th>
                <th>BUSINESS RULES</th>
                {canManage && <th className="master-col-menu" aria-label="Actions" />}
              </tr>
            </thead>
            <tbody>
              {rows.map(f => {
                const noRule = FIELD_KINDS[f.kind].noRule;
                const attached = f.ruleIds
                  .map(id => ruleById.get(id))
                  .filter((r): r is BusinessRuleRow => !!r);
                return (
                  <tr key={f.code}>
                    <td className="master-cell-name">
                      <span>{f.label}</span>
                      <code className="master-code-pill master-rules-key">{f.code}</code>
                    </td>
                    <td className="master-cell-muted">{f.formName}</td>
                    <td>{f.sectionName}</td>
                    <td>
                      <span className={`master-kind-badge${noRule ? ' is-none' : ''}`}>
                        {FIELD_KINDS[f.kind].label}
                      </span>
                      {!noRule && (
                        <span className="master-cell-muted master-rules-form">
                          Takes {valueWord(f.valueType)} rules
                        </span>
                      )}
                    </td>
                    <td>
                      {noRule ? (
                        <span className="master-rules-none">{noRule}</span>
                      ) : attached.length ? (
                        <div className="master-rules-chips">
                          {attached.map(r => (
                            <span
                              key={r.id}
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
                        {!noRule && (
                          <div className="master-row-actions">
                            <button
                              type="button"
                              className="master-row-action-btn"
                              aria-label={`Edit the rules of ${f.label}`}
                              onClick={() => setEditing(f)}
                            >
                              <Pencil size={13} />
                              <span>Edit</span>
                            </button>
                          </div>
                        )}
                      </td>
                    )}
                  </tr>
                );
              })}
              {fields && !rows.length && (
                <tr>
                  <td colSpan={canManage ? 6 : 5} className="master-table-empty">
                    {onlyWithRules && !search
                      ? 'No field here has a business rule yet.'
                      : 'No matching fields found.'}
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </div>
      {editing && (
        <FieldRulesDrawer
          key={editing.code}
          field={editing}
          rules={rules}
          onClose={() => setEditing(null)}
          onSaved={saved => {
            setFields(list => (list || []).map(f => (f.code === saved.code ? saved : f)));
            setEditing(null);
            notify(`Rules of ${saved.label} saved`);
            void refreshAttachedRules();
            onChanged?.();
          }}
        />
      )}
    </div>
  );
}

function FieldRulesDrawer({
  field,
  rules,
  onClose,
  onSaved,
}: {
  field: RuleField;
  rules: BusinessRuleRow[];
  onClose: () => void;
  onSaved: (f: RuleField) => void;
}) {
  const [picked, setPicked] = useState<Set<string>>(() => new Set(field.ruleIds));
  const [busy, setBusy] = useState(false);
  const [submitError, setSubmitError] = useState('');
  // rules of the field's value type: the active ones, and a switched-off one the field still has (so it can be taken off)
  const options = rules.filter(
    r => r.valueType === field.valueType && (r.isActive || field.ruleIds.includes(r.id)),
  );
  const type = valueWord(field.valueType);

  function toggle(id: string) {
    setPicked(prev => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  }

  async function save() {
    setBusy(true);
    setSubmitError('');
    try {
      onSaved(
        await api(`/master-data/form-field-rules/${encodeURIComponent(field.code)}`, 'PUT', {
          ruleIds: [...picked],
        }),
      );
    } catch (e: any) {
      setSubmitError(e?.message || 'The rules of this field could not be saved.');
    } finally {
      setBusy(false);
    }
  }

  return createPortal(
    <div
      className="modal-scrim master-drawer-scrim"
      onClick={e => e.target === e.currentTarget && !busy && onClose()}
    >
      <aside
        className="master-item-drawer"
        role="dialog"
        aria-modal="true"
        aria-label={`Business rules of ${field.label}`}
      >
        <div className="master-drawer-head">
          <div>
            <h2>Business rules</h2>
            <p className="master-drawer-sub">
              {field.label} ({field.sectionName})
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
              {FIELD_KINDS[field.kind].label}: only {type} rules can be added. Tick every rule this field must
              pass; a value has to pass all of them.
            </p>
            {options.length ? (
              <div className="master-rule-options" role="group" aria-label={`${type} rules`}>
                {options.map(r => (
                  <label key={r.id} className={`master-rule-option${picked.has(r.id) ? ' is-picked' : ''}`}>
                    <input name={`rule-${r.id}`} type="checkbox" checked={picked.has(r.id)} onChange={() => toggle(r.id)} />
                    <span className="master-rule-option-text">
                      <strong>{describeRule(r)}</strong>
                      {r.name && <span>{r.name}</span>}
                    </span>
                    {!r.isActive && <em className="master-rule-option-off">off</em>}
                    <code className="master-code-pill">{r.code}</code>
                  </label>
                ))}
              </div>
            ) : (
              <p className="master-rules-none">
                No {type} rules yet. Add one in Master Data, Business Rules.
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
              <button type="submit" className="master-add-primary-btn" disabled={busy || !options.length}>
                {busy ? 'Saving…' : 'Save rules'}
              </button>
            </div>
          </div>
        </form>
      </aside>
    </div>,
    document.body,
  );
}
