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
import {PickFilter} from './PickFilter';
import {ScopeFilter, sectionPasses, type ScopeMarks} from './ScopeFilter';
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
  valueTypes: RuleValueType[];
  kind: FieldKind;
  ruleCodes: string[];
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
  // form and section filter: ticked and crossed sections (see ScopeFilter)
  const [scope, setScope] = useState<ScopeMarks>({});
  const [kinds, setKinds] = useState<FieldKind[]>([]);
  const [onlyWithRules, setOnlyWithRules] = useState(false);
  const [editing, setEditing] = useState<RuleField | null>(null);

  const load = useCallback(async () => {
    try {
      const [f, r] = await Promise.all([
        api('/master-data/form-field-rules'),
        api('/master-data/business-rules'),
      ]);
      // fields that cannot take business rules (system-filled, ticks, lists, notes) are not listed here
      setFields(f.filter((x: RuleField) => !FIELD_KINDS[x.kind].noRule));
      setRules(r);
      setError('');
    } catch (e: any) {
      setError(e?.message || 'The form fields could not be loaded.');
    }
  }, []);
  useEffect(() => void load(), [load]);

  const ruleByCode = useMemo(() => new Map(rules.map(r => [r.code, r])), [rules]);
  // the forms in screen order, each with its sections; only the sections that have a field of the ticked input kinds
  const forms = useMemo(() => {
    const byForm = new Map<string, {code: string; name: string; sections: Map<string, string>}>();
    for (const f of fields || []) {
      if (kinds.length && !kinds.includes(f.kind)) continue;
      const form = byForm.get(f.formCode) ?? {code: f.formCode, name: f.formName, sections: new Map()};
      form.sections.set(f.sectionCode, f.sectionName);
      byForm.set(f.formCode, form);
    }
    return [...byForm.values()].map(f => ({
      ...f,
      sections: [...f.sections].map(([code, name]) => ({code, name})),
    }));
  }, [fields, kinds]);

  // a mark on a section that is not listed now (no field of the ticked kinds) is not counted: the filter shows only what the list shows
  const shownScope = useMemo(() => {
    const listed = new Set(forms.flatMap(f => f.sections.map(x => x.code)));
    return Object.fromEntries(Object.entries(scope).filter(([code]) => listed.has(code))) as ScopeMarks;
  }, [scope, forms]);
  const inScope = useMemo(() => (fields || []).filter(f => sectionPasses(shownScope, f.sectionCode)), [fields, shownScope]);
  const kindCounts = useMemo(() => {
    const counts = new Map<FieldKind, number>();
    for (const f of inScope) counts.set(f.kind, (counts.get(f.kind) || 0) + 1);
    return counts;
  }, [inScope]);
  const ofKind = useMemo(() => inScope.filter(f => !kinds.length || kinds.includes(f.kind)), [inScope, kinds]);
  const withRulesCount = ofKind.filter(f => f.ruleCodes.length).length;
  const rows = useMemo(() => {
    const q = search.trim().toLowerCase();
    return ofKind.filter(f => {
      if (onlyWithRules && !f.ruleCodes.length) return false;
      if (!q) return true;
      const ruleText = f.ruleCodes.join(' ');
      return [f.label, f.code, f.sectionName, f.formName, FIELD_KINDS[f.kind].label, ruleText]
        .join(' ')
        .toLowerCase()
        .includes(q);
    });
  }, [ofKind, onlyWithRules, search]);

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
          <ScopeFilter forms={forms} marks={shownScope} onChange={m => setScope(prev => ({...Object.fromEntries(Object.entries(prev).filter(([c]) => !forms.some(f => f.sections.some(x => x.code === c)))), ...m}))} />
          <PickFilter
            label="Input kind"
            allLabel="All input kinds"
            values={kinds}
            onChange={v => setKinds(v as FieldKind[])}
            options={KIND_ORDER.filter(k => kindCounts.get(k)).map(k => ({value: k, label: `${FIELD_KINDS[k].label} (${kindCounts.get(k)})`}))}
          />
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
                const attached = f.ruleCodes
                  .map(code => ruleByCode.get(code))
                  .filter((r): r is BusinessRuleRow => !!r);
                return (
                  <tr key={f.code}>
                    <td className="master-cell-name">
                      <span>{f.label}</span>
                    </td>
                    <td className="master-cell-muted">{f.formName}</td>
                    <td>{f.sectionName}</td>
                    <td>
                      <span className={`master-kind-badge${noRule ? ' is-none' : ''}`}>
                        {FIELD_KINDS[f.kind].label}
                      </span>
                    </td>
                    <td>
                      {noRule ? (
                        <span className="master-rules-none">{noRule}</span>
                      ) : attached.length ? (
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
  const [picked, setPicked] = useState<Set<string>>(() => new Set(field.ruleCodes));
  const [busy, setBusy] = useState(false);
  const [submitError, setSubmitError] = useState('');
  // rules of the field's value type: the active ones, and a switched-off one the field still has (so it can be taken off)
  const options = rules.filter(
    r => field.valueTypes.includes(r.valueType) && (r.isActive || field.ruleCodes.includes(r.code)),
  );
  const type = field.valueTypes.map(valueWord).join(' or ');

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
        await api(`/master-data/form-field-rules/${encodeURIComponent(field.code)}`, 'PUT', {
          ruleCodes: [...picked],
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
              Only {type} rules can be added to this field. Tick every rule this field must
              pass; a value has to pass all of them.
            </p>
            {options.length ? (
              <div className="master-rule-options" role="group" aria-label={`${type} rules`}>
                {options.map(r => (
                  <label key={r.code} className={`master-rule-option${picked.has(r.code) ? ' is-picked' : ''}`}>
                    <input name={`rule-${r.code}`} type="checkbox" checked={picked.has(r.code)} onChange={() => toggle(r.code)} />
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
