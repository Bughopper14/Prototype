/**
 * Master Data > Business Rules: the rules (value type + operator + value) that form fields can get. Adding, editing, switching off and
 * deleting a rule no field uses. A rule checks input only: editing it never makes values saved before invalid.
 */
import {useCrm} from '@/modules/crm/shell/components/CrmProvider';
import {useCanManageMasterData} from '@/modules/crm/master-data/hooks/useCanManageMasterData';
import {api} from '@/shared/lib/api';
import {refreshAttachedRules} from '@/shared/master-data';
import {useConfirm} from '@/shared/ui/ConfirmDialog';
import {DateInput} from '@/shared/ui/DateInput';
import {NumberInput} from '@/shared/ui/NumberInput';
import {
  businessRuleError,
  describeRule,
  documentFileTypeLabel,
  KNOWN_DOCUMENT_FILE_TYPES,
  parseDocumentFileTypes,
  normalizeRuleValue,
  operatorsFor,
  RULE_VALUE_TYPES,
  type BusinessRule,
  type NumberField,
  type RuleValueType,
} from '@liugong/shared';
import {Pencil, Search, Trash2, X} from 'lucide-react';
import {useCallback, useEffect, useMemo, useRef, useState} from 'react';
import {createPortal} from 'react-dom';

export type BusinessRuleRow = BusinessRule & {usedBy: number};

/** A rule value may be negative and have decimals. */
const RULE_NUMBER: NumberField = {kind: 'DECIMAL', signed: true};
const typeLabel = (t: RuleValueType) => RULE_VALUE_TYPES.find(x => x.code === t)?.label || t;

export function BusinessRulesView({
  externalAddTrigger = 0,
  onChanged,
}: {
  externalAddTrigger?: number;
  onChanged?: () => void;
}) {
  const {notify} = useCrm();
  const canManage = useCanManageMasterData();
  const [confirm, confirmElement] = useConfirm();
  const [rules, setRules] = useState<BusinessRuleRow[] | null>(null);
  const [error, setError] = useState('');
  const [search, setSearch] = useState('');
  const [editing, setEditing] = useState<BusinessRuleRow | null | undefined>(undefined);
  const [busyId, setBusyId] = useState<string | null>(null);
  const prevTrigger = useRef(externalAddTrigger);

  const load = useCallback(async () => {
    try {
      setRules(await api('/master-data/business-rules'));
      setError('');
    } catch (e: any) {
      setError(e?.message || 'The business rules could not be loaded.');
    }
  }, []);
  useEffect(() => void load(), [load]);
  useEffect(() => {
    if (externalAddTrigger !== prevTrigger.current) {
      prevTrigger.current = externalAddTrigger;
      setEditing(null);
    }
  }, [externalAddTrigger]);

  const rows = useMemo(() => {
    const q = search.trim().toLowerCase();
    return (rules || []).filter(
      r =>
        !q ||
        [r.code, r.name || '', describeRule(r), typeLabel(r.valueType)].join(' ').toLowerCase().includes(q),
    );
  }, [rules, search]);

  async function toggleActive(r: BusinessRuleRow) {
    setBusyId(r.id);
    try {
      await api(`/master-data/business-rules/${r.id}`, 'PATCH', {isActive: !r.isActive});
      notify(`${r.code} ${r.isActive ? 'switched off' : 'switched on'}`);
      await load();
      void refreshAttachedRules();
    } catch (e: any) {
      notify(e?.message || 'The rule could not be changed.', 'error');
    } finally {
      setBusyId(null);
    }
  }

  async function remove(r: BusinessRuleRow) {
    const ok = await confirm({
      title: 'Delete business rule',
      message: `Delete ${r.code}? This cannot be undone.`,
      confirmLabel: 'Delete',
      tone: 'danger',
    });
    if (!ok) return;
    setBusyId(r.id);
    try {
      await api(`/master-data/business-rules/${r.id}`, 'DELETE');
      notify(`${r.code} deleted`);
      await load();
      onChanged?.();
    } catch (e: any) {
      notify(e?.message || 'The rule could not be deleted.', 'error');
    } finally {
      setBusyId(null);
    }
  }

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
            <input name="searchBusinessRules"
              type="search"
              value={search}
              onChange={e => setSearch(e.target.value)}
              placeholder="Search code, name or rule"
              aria-label="Search business rules"
            />
          </div>
        </div>
      </div>
      <div className="master-table-card">
        <div className="master-table-scroll">
          <table className="master-modern-table">
            <thead>
              <tr>
                <th>CODE</th>
                <th>NAME</th>
                <th>VALUE TYPE</th>
                <th>RULE</th>
                <th>USED BY</th>
                <th>ACTIVE</th>
                {canManage && <th className="master-col-menu" aria-label="Actions" />}
              </tr>
            </thead>
            <tbody>
              {rows.map(r => (
                <tr key={r.id} className={r.isActive ? undefined : 'is-inactive'}>
                  <td>
                    <code className="master-code-pill">{r.code}</code>
                  </td>
                  <td className="master-cell-name">
                    <span>{r.name || '—'}</span>
                  </td>
                  <td className="master-cell-muted">{typeLabel(r.valueType)}</td>
                  <td>
                    {describeRule(r)}
                    {r.isUploadDefault && (
                      <span className="master-default-badge" title="Used by every upload whose form field has no file type rule of its own">
                        Default for all uploads
                      </span>
                    )}
                  </td>
                  <td className={r.usedBy > 0 ? 'master-cell-used' : 'master-cell-muted'}>
                    {r.usedBy} {r.usedBy === 1 ? 'field' : 'fields'}
                  </td>
                  <td>
                    <button
                      type="button"
                      role="switch"
                      aria-checked={r.isActive}
                      aria-label={`${r.code} active`}
                      disabled={!canManage || busyId === r.id}
                      className={`master-toggle-switch ${r.isActive ? 'on' : 'off'}`}
                      onClick={() => void toggleActive(r)}
                    >
                      <span className="master-toggle-thumb" />
                    </button>
                  </td>
                  {canManage && (
                    <td className="master-col-menu">
                      <div className="master-row-actions">
                        <button
                          type="button"
                          className="master-row-action-btn"
                          aria-label={`Edit ${r.code}`}
                          onClick={() => setEditing(r)}
                        >
                          <Pencil size={13} />
                          <span>Edit</span>
                        </button>
                        <button
                          type="button"
                          className="master-row-action-btn"
                          aria-label={`Delete ${r.code}`}
                          disabled={r.usedBy > 0 || busyId === r.id}
                          title={
                            r.usedBy > 0
                              ? 'Used by fields: remove it from those fields first, or switch it off'
                              : undefined
                          }
                          onClick={() => void remove(r)}
                        >
                          <Trash2 size={13} />
                          <span>Delete</span>
                        </button>
                      </div>
                    </td>
                  )}
                </tr>
              ))}
              {rules && !rows.length && (
                <tr>
                  <td colSpan={canManage ? 7 : 6} className="master-table-empty">
                    {search ? 'No matching rules found.' : 'No business rules yet.'}
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </div>
      {editing !== undefined && (
        <BusinessRuleDrawer
          key={editing?.id || 'new'}
          rule={editing || undefined}
          onClose={() => setEditing(undefined)}
          onSaved={saved => {
            setEditing(undefined);
            notify(`${saved.code} saved`);
            void load();
            void refreshAttachedRules();
            onChanged?.();
          }}
        />
      )}
      {confirmElement}
    </div>
  );
}

function BusinessRuleDrawer({
  rule,
  onClose,
  onSaved,
}: {
  rule?: BusinessRuleRow;
  onClose: () => void;
  onSaved: (r: BusinessRuleRow) => void;
}) {
  const [valueType, setValueType] = useState<RuleValueType>(rule?.valueType || 'NUMBER');
  const [operatorCode, setOperatorCode] = useState(rule?.operatorCode || '');
  const [value, setValue] = useState(rule?.value || '');
  const [name, setName] = useState(rule?.name || '');
  const [uploadDefault, setUploadDefault] = useState(!!rule?.isUploadDefault);
  const fileTypes = valueType === 'FILE' ? parseDocumentFileTypes(value) : [];
  const toggleFileType = (key: string) =>
    setValue((fileTypes.includes(key) ? fileTypes.filter(k => k !== key) : [...fileTypes, key]).join(','));
  const [busy, setBusy] = useState(false);
  const [submitError, setSubmitError] = useState('');
  const [touched, setTouched] = useState(false);
  const operators = operatorsFor(valueType);
  const typeLocked = !!rule && rule.usedBy > 0;
  const validation = businessRuleError(valueType, operatorCode, value);

  function changeType(t: RuleValueType) {
    setValueType(t);
    const fits = operatorsFor(t);
    // a file type rule has one operator (Is one of): it is chosen at once
    if (fits.length === 1) setOperatorCode(fits[0].code);
    else if (!fits.some(o => o.code === operatorCode)) setOperatorCode('');
    if (t !== 'FILE') setUploadDefault(false);
    setValue('');
  }

  async function save() {
    setTouched(true);
    if (validation) return;
    setBusy(true);
    setSubmitError('');
    try {
      const body = {valueType, operatorCode, value, name, isUploadDefault: valueType === 'FILE' && uploadDefault};
      const saved = rule
        ? await api(`/master-data/business-rules/${rule.id}`, 'PATCH', body)
        : await api('/master-data/business-rules', 'POST', body);
      onSaved(saved);
    } catch (e: any) {
      setSubmitError(e?.message || 'The rule could not be saved.');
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
        aria-label={rule ? 'Edit business rule' : 'Add business rule'}
      >
        <div className="master-drawer-head">
          <div>
            <h2>{rule ? 'Edit business rule' : 'Add business rule'}</h2>
            <p className="master-drawer-sub">{rule ? rule.code : 'Value type, operator and value'}</p>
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
            <div className="master-drawer-field">
              <label htmlFor="rule-type">Value type</label>
              <select name="ruleValueType"
                id="rule-type"
                value={valueType}
                disabled={typeLocked}
                onChange={e => changeType(e.target.value as RuleValueType)}
              >
                {RULE_VALUE_TYPES.map(t => (
                  <option key={t.code} value={t.code}>
                    {t.label}
                  </option>
                ))}
              </select>
              <span className="master-field-hint">
                {typeLocked
                  ? `Used by ${rule!.usedBy} field(s), so the value type cannot change.`
                  : 'A rule can only be added to fields of the same type.'}
              </span>
            </div>
            <div className="master-drawer-field">
              <label htmlFor="rule-operator">Operator</label>
              <select name="ruleOperator"
                id="rule-operator"
                value={operatorCode}
                onChange={e => setOperatorCode(e.target.value)}
                className={touched && !operatorCode ? 'is-invalid' : undefined}
              >
                <option value="" hidden>
                  Choose an operator
                </option>
                {operators.map(o => (
                  <option key={o.code} value={o.code}>
                    {o.code === 'LIKE' ? 'Contains' : o.code === 'IN' ? o.label : `${o.symbol}  ${o.label}`}
                  </option>
                ))}
              </select>
            </div>
            <div className="master-drawer-field">
              <label htmlFor="rule-value">{valueType === 'FILE' ? 'File types' : 'Value'}</label>
              {valueType === 'FILE' ? (
                <div id="rule-value" className="master-file-type-grid" role="group" aria-label="File types">
                  {KNOWN_DOCUMENT_FILE_TYPES.map(t => (
                    <label key={t.key} className={`master-rule-option ${fileTypes.includes(t.key) ? 'is-picked' : ''}`}>
                      <input name={`fileType-${t.key}`} type="checkbox" checked={fileTypes.includes(t.key)} onChange={() => toggleFileType(t.key)} />
                      <span>{documentFileTypeLabel(t.key)}</span>
                    </label>
                  ))}
                </div>
              ) : valueType === 'NUMBER' ? (
                <NumberInput
                  id="rule-value"
                  field={RULE_NUMBER}
                  value={value}
                  onValueChange={setValue}
                  placeholder="e.g. 100000000"
                />
              ) : valueType === 'DATE' ? (
                <DateInput id="rule-value" value={value} onValueChange={setValue} />
              ) : (
                <input name="ruleValue"
                  id="rule-value"
                  maxLength={255}
                  value={value}
                  onChange={e => setValue(e.target.value)}
                  placeholder="e.g. PT"
                />
              )}
              <span className="master-field-hint">
                {valueType === 'TEXT'
                  ? 'Compared without case. Quotes around the text are not needed; % is a plain character.'
                  : valueType === 'NUMBER'
                    ? 'Type digits only: a dot or comma starts the decimals.'
                    : valueType === 'FILE'
                      ? 'Tick the file types the upload takes. Programs, scripts and web pages are never allowed.'
                      : 'A calendar date.'}
              </span>
              {!validation && (
                <span className="master-field-hint">
                  Rule:{' '}
                  <strong>
                    {describeRule({valueType, operatorCode, value: normalizeRuleValue(valueType, value)})}
                  </strong>
                </span>
              )}
              {touched && validation && <span className="master-field-error">{validation}</span>}
            </div>
            {valueType === 'FILE' && (
              <div className="master-drawer-field">
                <label className="master-rule-option">
                  <input name="ruleUploadDefault" type="checkbox" checked={uploadDefault} onChange={e => setUploadDefault(e.target.checked)} />
                  <span>Default for all uploads</span>
                </label>
                <span className="master-field-hint">
                  Used by every upload whose form field has no file type rule of its own (document checklist, deeds, inbox, OCR). Only one
                  rule can be the default: switching it on here switches it off on the other rule. With no active default, uploads take
                  PDF, PNG or JPG/JPEG.
                </span>
              </div>
            )}
            <div className="master-drawer-field">
              <label htmlFor="rule-name">Name (optional)</label>
              <input name="ruleName"
                id="rule-name"
                maxLength={150}
                value={name}
                onChange={e => setName(e.target.value)}
                placeholder="e.g. Minimum financing value"
              />
            </div>
            {rule && (
              <p className="master-field-hint">
                Values saved before keep their value: a rule checks what is typed or changed from now on.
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
              {touched && validation ? <span>Fix the rule to continue</span> : null}
            </div>
            <div className="master-drawer-footer-actions">
              <button type="button" className="master-drawer-btn-secondary" disabled={busy} onClick={onClose}>
                Cancel
              </button>
              <button type="submit" className="master-add-primary-btn" disabled={busy}>
                {busy ? 'Saving…' : rule ? 'Save changes' : 'Add business rule'}
              </button>
            </div>
          </div>
        </form>
      </aside>
    </div>,
    document.body,
  );
}
