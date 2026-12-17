/**
 * Master Data > Business Rules: the rules (value type + operator + value) that form fields can get. Adding, editing, switching off and
 * deleting a rule no field uses. A rule checks input only: editing it never makes values saved before invalid.
 */
import {useCrm} from '@/modules/crm/shell/components/CrmProvider';
import {useCanManageMasterData} from '@/modules/crm/master-data/hooks/useCanManageMasterData';
import {api} from '@/shared/lib/api';
import {refreshAttachedRules} from '@/shared/master-data';
import {DateInput} from '@/shared/ui/DateInput';
import {Modal} from '@/shared/ui/Modal';
import {Select} from '@/shared/ui/Select';
import {NumberInput} from '@/shared/ui/NumberInput';
import {
  businessRuleError,
  describeRule,
  FIELD_COMPARE_OPERATORS,
  isLengthOperator,
  isRawOperator,
  isSpecialOperator,
  isLetterOperator,
  shortRule,
  blocksTyping,
  ruleMessage,
  isFormatOperator,
  isAnyOfOperator,
  formatPartsOf,
  readFormatValue,
  readListValue,
  isTotalOperator,
  isRowsOperator,
  COMPARE_SCOPES,
  FORM_SECTION,
  isSumOfOperator,
  hasNoValue,
  conditionOptionsOf,
  hasCharList,
  documentFileTypeLabel,
  KNOWN_DOCUMENT_FILE_TYPES,
  parseDocumentFileTypes,
  normalizeRuleValue,
  operatorsFor,
  RULE_VALUE_TYPES,
  toCode,
  type BusinessRule,
  type NumberField,
  type RuleValueType,
  isTodayValue,
  TODAY,
} from '@liugong/shared';
import {Pencil, Search, X} from 'lucide-react';
import {Fragment, useCallback, useEffect, useMemo, useRef, useState} from 'react';
import {RuleListValues} from './RuleListValues';
import {createPortal} from 'react-dom';

export type BusinessRuleRow = BusinessRule & {usedBy: number};

/** A rule value may be negative and have decimals. */
const RULE_NUMBER: NumberField = {kind: 'DECIMAL'};
type RuleField = {code: string; label: string; valueType: RuleValueType; formName: string; sectionName: string};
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
  const [rules, setRules] = useState<BusinessRuleRow[] | null>(null);
  const [error, setError] = useState('');
  const [search, setSearch] = useState('');
  const [editing, setEditing] = useState<BusinessRuleRow | null | undefined>(undefined);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [usedBy, setUsedBy] = useState<BusinessRuleRow | null>(null);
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
              placeholder="Search name, code or rule"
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
                <th>NAME</th>
                <th>CODE</th>
                <th>TYPE</th>
                <th>RULE</th>
                <th>USED BY</th>
                <th>ACTIVE</th>
                {canManage && <th className="master-col-menu" aria-label="Actions" />}
              </tr>
            </thead>
            <tbody>
              {rows.map(r => (
                <tr key={r.id} className={r.isActive ? undefined : 'is-inactive'}>
                  <td className="master-cell-name">
                    <span>{r.name || '—'}</span>
                  </td>
                  <td>
                    <code className="master-code-pill">{r.code}</code>
                  </td>
                  <td className="master-cell-muted">{typeLabel(r.valueType)}</td>
                  <td>
                    <span title={shortRule(r) === describeRule(r) ? undefined : describeRule(r)}>{shortRule(r)}</span>
                  </td>
                  <td className={r.usedBy > 0 ? 'master-cell-used' : 'master-cell-muted'}>
                    {r.usedBy > 0 ? (
                      <button type="button" className="master-rule-used-btn" onClick={() => setUsedBy(r)} aria-label={`Fields that use ${r.name || r.code}`}>
                        {r.usedBy} {r.usedBy === 1 ? 'field' : 'fields'}
                      </button>
                    ) : (
                      '0 fields'
                    )}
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
      {usedBy && <UsedByDrawer rule={usedBy} onClose={() => setUsedBy(null)} />}
    </div>
  );
}

/** The form fields that have this rule. */
function UsedByDrawer({rule, onClose}: {rule: BusinessRuleRow; onClose: () => void}) {
  const [fields, setFields] = useState<(RuleField & {ruleCodes: string[]})[] | null>(null);
  const [error, setError] = useState('');
  useEffect(() => {
    api('/master-data/form-field-rules')
      .then((all: (RuleField & {ruleCodes: string[]})[]) => setFields(all.filter(f => f.ruleCodes.includes(rule.code))))
      .catch((e: any) => setError(e?.message || 'The fields could not be loaded.'));
  }, [rule.code]);
  return createPortal(
    <Modal
      title={`Fields that use ${rule.name || rule.code}`}
      onClose={onClose}
      hideHeader
      variant="drawer"
      backdropClassName="master-drawer-scrim"
      className="master-item-drawer"
    >
        <div className="master-drawer-head">
          <div>
            <h2>Fields using this rule</h2>
            <p className="master-drawer-sub">{rule.name || rule.code}</p>
          </div>
          <button type="button" className="master-drawer-close" onClick={onClose} aria-label="Close">
            <X size={18} />
          </button>
        </div>
        <div className="master-drawer-body">
          {error ? (
            <div className="error" role="alert">
              {error}
            </div>
          ) : !fields ? (
            <p className="master-rules-none">Loading...</p>
          ) : (
            <ul className="master-rule-used-list">
              {fields.map(f => (
                <li key={f.code}>
                  <strong>{f.label}</strong>
                  <span>
                    {f.formName} &gt; {f.sectionName}
                  </span>
                </li>
              ))}
            </ul>
          )}
        </div>
    </Modal>,
    document.body,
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
  // a number or date rule can compare with another field instead of a fixed value
  const [against, setAgainst] = useState(!!rule?.compareFieldCode);
  const [compareFieldCode, setCompareFieldCode] = useState(rule?.compareFieldCode || '');
  // where the compared field is read: '' = the same row or form, else another deed (COMPARE_SCOPES)
  const [compareScope, setCompareScope] = useState(rule?.compareScope || '');
  // "applies only when": the rule is checked only while another field of the row has a value (ID Type is KTP - NPWP)
  const [conditionFieldCode, setConditionFieldCode] = useState(rule?.conditionFieldCode || '');
  const [conditionValue, setConditionValue] = useState(rule?.conditionValue || '');
  const [conditioned, setConditioned] = useState(!!rule?.conditionFieldCode);
  // a rule that adds up other fields of the row
  const [sumFieldCodes, setSumFieldCodes] = useState<string[]>(rule?.sumFieldCodes || []);
  const [formFields, setFormFields] = useState<RuleField[]>([]);
  const needFields = against || conditioned || isSumOfOperator(operatorCode);
  useEffect(() => {
    if (!needFields || formFields.length) return;
    void api('/master-data/form-field-rules').then(f => setFormFields(f)).catch(() => undefined);
  }, [needFields, formFields.length]);
  const canCompare = valueType === 'NUMBER' || valueType === 'DATE';
  // a field of the Legal deeds can be read in another deed (the amendment deed date against the establishment deed date)
  const scopeable = against && canCompare && compareFieldCode.split('.')[1] === FORM_SECTION.FAP_DEEDS;
  const scopeUsed = scopeable ? compareScope : '';
  const lengthRule = isLengthOperator(operatorCode);
  const specialRule = hasCharList(operatorCode);
  const noValue = hasNoValue(operatorCode);
  // a format rule (Valid website) is made of parts that can be ticked off or on; a list rule (Contains one of) holds several values
  const formatRule = isFormatOperator(operatorCode);
  const anyOfRule = isAnyOfOperator(operatorCode);
  const formatValue = readFormatValue(operatorCode, value, true);
  const setFormatValue = (parts: string[], list: string[]) => setValue(JSON.stringify({parts, list}));
  const togglePart = (code: string) =>
    setFormatValue(formatValue.parts.includes(code) ? formatValue.parts.filter(p => p !== code) : [...formatValue.parts, code], formatValue.list);
  const sumRule = isSumOfOperator(operatorCode);
  const rowsCount = operatorCode === 'ROWS_LTE' || operatorCode === 'ROWS_GTE';
  // a condition fits a rule on one value, and "at least this many rows" (only the rows or deeds that meet it count)
  const conditionAllowed = valueType !== 'FILE' && (!isRowsOperator(operatorCode) || operatorCode === 'ROWS_GTE' || operatorCode === 'ROWS_LTE') && !isSumOfOperator(operatorCode);
  const conditionUsed = conditionAllowed && conditioned;
  const fileTypes = valueType === 'FILE' ? parseDocumentFileTypes(value) : [];
  const toggleFileType = (key: string) =>
    setValue((fileTypes.includes(key) ? fileTypes.filter(k => k !== key) : [...fileTypes, key]).join(','));
  const [busy, setBusy] = useState(false);
  const [submitError, setSubmitError] = useState('');
  const [touched, setTouched] = useState(false);
  const operators = operatorsFor(valueType).filter(o => !(canCompare && against) || FIELD_COMPARE_OPERATORS.has(o.code));
  const typeLocked = !!rule && rule.usedBy > 0;
  const validation =
    businessRuleError(valueType, operatorCode, value, against && canCompare ? compareFieldCode || '?' : '', sumFieldCodes.length, scopeUsed || null) ||
    (conditionUsed && (!conditionFieldCode || !conditionValue) ? 'Choose the field and the value of the condition' : '') ||
    (against && canCompare && !compareFieldCode ? 'Choose the field to compare with' : '');
  // a number is compared with a number field or with the year of a date field; a date with a date field
  const comparable = formFields.filter(f => (valueType === 'DATE' ? f.valueType === 'DATE' : f.valueType === 'NUMBER' || f.valueType === 'DATE'));
  const compareLabel = formFields.find(f => f.code === compareFieldCode)?.label || rule?.compareLabel || compareFieldCode;
  const conditionLabel = formFields.find(f => f.code === conditionFieldCode)?.label || rule?.conditionLabel || conditionFieldCode;

  function changeType(t: RuleValueType) {
    setValueType(t);
    const fits = operatorsFor(t);
    // a file type rule has one operator (Is one of): it is chosen at once
    if (fits.length === 1) setOperatorCode(fits[0].code);
    else if (!fits.some(o => o.code === operatorCode)) setOperatorCode('');
    setValue('');
    setAgainst(false);
    setCompareFieldCode('');
    setSumFieldCodes([]);
  }

  async function save() {
    setTouched(true);
    if (validation || !name.trim()) return;
    setBusy(true);
    setSubmitError('');
    try {
      const body = {
        valueType,
        operatorCode,
        value: against && canCompare ? '' : value,
        name,
        compareFieldCode: against && canCompare ? compareFieldCode : null,
        compareScope: scopeUsed || null,
        conditionFieldCode: conditionUsed ? conditionFieldCode : null,
        conditionValue: conditionUsed ? conditionValue : null,
        sumFieldCodes: sumRule ? sumFieldCodes : [],
      };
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
    <Modal
      title={rule ? 'Edit business rule' : 'Add business rule'}
      onClose={onClose}
      busy={busy}
      hideHeader
      variant="drawer"
      backdropClassName="master-drawer-scrim"
      className="master-item-drawer"
    >
        <div className="master-drawer-head">
          <div>
            <h2>{rule ? 'Edit business rule' : 'Add business rule'}</h2>
            <p className="master-drawer-sub">{rule ? rule.code : 'Type, operator and value'}</p>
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
              <label htmlFor="rule-name" className="is-required">
                Name
              </label>
              <input name="ruleName"
                id="rule-name"
                aria-required="true"
                maxLength={150}
                value={name}
                readOnly={!!rule}
                className={touched && !name.trim() ? 'is-invalid' : undefined}
                onChange={e => setName(e.target.value)}
                placeholder="e.g. Minimum financing value"
              />
              {touched && !name.trim() && <span className="master-field-error">Name is required.</span>}
              <span className="master-field-hint">
                {rule ? 'The name cannot be changed: the code is made from it.' : `Code: ${toCode(name) || 'made from the name'}`}
              </span>
            </div>
            <div className="master-drawer-field">
              <label htmlFor="rule-type">Type</label>
              <Select
                name="ruleValueType"
                id="rule-type"
                value={valueType}
                disabled={typeLocked}
                onChange={v => changeType(v as RuleValueType)}
                options={RULE_VALUE_TYPES.map(t => ({value: t.code, label: t.label}))}
              />
              <span className="master-field-hint">
                {typeLocked
                  ? `Used by ${rule!.usedBy} field(s), so the type cannot change.`
                  : 'A rule can only be added to fields of the same type.'}
              </span>
            </div>
            {canCompare && !isSumOfOperator(operatorCode) && !isRowsOperator(operatorCode) && !isTotalOperator(operatorCode) && operatorCode !== 'UNIQUE' && (
              <div className="master-drawer-field">
                <label htmlFor="rule-against">Compare with</label>
                <Select
                  name="ruleAgainst"
                  id="rule-against"
                  value={against ? 'field' : 'value'}
                  onChange={v => {
                    setAgainst(v === 'field');
                    setOperatorCode('');
                    setValue('');
                  }}
                  options={[
                    {value: 'value', label: 'A fixed value'},
                    {value: 'field', label: 'Another form field'},
                  ]}
                />
                <span className="master-field-hint">
                  {against
                    ? valueType === 'DATE'
                      ? 'The field the rule is on must be compared with a date field, for example not before the deed date.'
                      : 'A number is compared with another number field, or with the year of a date field.'
                    : 'The same value for every field the rule is added to.'}
                </span>
              </div>
            )}
            <div className="master-drawer-field">
              <label htmlFor="rule-operator">Operator</label>
              <Select
                name="ruleOperator"
                id="rule-operator"
                value={operatorCode}
                onChange={code => {
                  // the value of one operator does not fit another (a list of parts, a list of texts, a number)
                  if (code !== operatorCode) setValue('');
                  setOperatorCode(code);
                }}
                invalid={touched && !operatorCode}
                placeholder="Choose an operator"
                options={operators.map(o => ({
                  value: o.code,
                  label: o.code === 'LIKE' ? 'Contains' : o.code === 'IN' || isRawOperator(o.code) || isTotalOperator(o.code) || isRowsOperator(o.code) || isSumOfOperator(o.code) ? o.label : `${o.symbol}  ${o.label}`,
                  group: isSumOfOperator(o.code) ? 'Add up' : isRowsOperator(o.code) ? 'Rows' : isTotalOperator(o.code) ? 'Total of all rows' : isLengthOperator(o.code) ? 'Length' : isSpecialOperator(o.code) ? 'Special characters' : isLetterOperator(o.code) ? 'Letters and digits' : isFormatOperator(o.code) ? 'Format' : o.code === 'IN' ? 'File types' : 'Value',
                }))}
              />
            </div>
            {!noValue && (
            <div className="master-drawer-field">
              <label htmlFor="rule-value">{against && canCompare ? 'Field' : valueType === 'FILE' ? 'File types' : rowsCount ? 'Rows' : lengthRule ? 'Characters' : specialRule ? 'Special characters' : formatRule ? 'Parts' : anyOfRule ? 'Values' : 'Value'}</label>
              {against && canCompare ? (
                <Select
                  name="ruleCompareField"
                  id="rule-value"
                  value={compareFieldCode}
                  onChange={setCompareFieldCode}
                  invalid={touched && !compareFieldCode}
                  placeholder="Choose a field"
                  options={[
                    ...comparable.map(f => ({value: f.code, label: f.label, hint: `${f.formName}, ${f.sectionName}`})),
                    ...(!formFields.length && compareFieldCode ? [{value: compareFieldCode, label: compareLabel}] : []),
                  ]}
                />
              ) : lengthRule || rowsCount ? (
                <NumberInput
                  id="rule-value"
                  field={{kind: 'INTEGER'}}
                  value={value}
                  onValueChange={setValue}
                  placeholder="e.g. 13"
                />
) : formatRule ? (
                <div id="rule-value" className="master-format-parts" role="group" aria-label="Parts">
                  {formatPartsOf(operatorCode).map(p => (
                    <Fragment key={p.code}>
                      <label className={`master-rule-option ${formatValue.parts.includes(p.code) ? 'is-picked' : ''}`}>
                        <input name={`rulePart-${p.code}`} type="checkbox" checked={formatValue.parts.includes(p.code)} onChange={() => togglePart(p.code)} />
                        <span>{p.label}</span>
                      </label>
                      {p.list && formatValue.parts.includes(p.code) && (
                        <RuleListValues
                          name="rulePartValue"
                          values={formatValue.list}
                          invalid={touched && !!validation}
                          onChange={list => setFormatValue(formatValue.parts, list)}
                          placeholder={operatorCode === 'VALID_EMAIL' ? 'e.g. company.co.id' : 'e.g. .co.id'}
                        />
                      )}
                    </Fragment>
                  ))}
                </div>
              ) : anyOfRule ? (
                <RuleListValues name="ruleListValue" invalid={touched && !!validation} values={readListValue(value, true)} onChange={list => setValue(JSON.stringify(list))} placeholder="e.g. .com" />
              ) : specialRule ? (
                <input name="ruleValue" id="rule-value" maxLength={100} value={value} onChange={e => setValue(e.target.value)} placeholder="e.g. -.,/&()" />
              ) : valueType === 'FILE' ? (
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
                <div className="master-rule-date-value">
                  {isTodayValue(value) ? (
                    <input name="ruleValue" id="rule-value" value="Today" disabled />
                  ) : (
                    <DateInput id="rule-value" value={value} onValueChange={setValue} />
                  )}
                  {/* "Today": the day the value is checked, so "<= Today" refuses a date in the future */}
                  <label className={`master-rule-option ${isTodayValue(value) ? 'is-picked' : ''}`}>
                    <input name="ruleValueToday" type="checkbox" checked={isTodayValue(value)} onChange={e => setValue(e.target.checked ? TODAY : '')} />
                    <span>Today</span>
                  </label>
                </div>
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
                {against && canCompare
                  ? 'The value typed in the field is compared with the value of this field, in the same row when both are in one list.'
                  : formatRule
                    ? 'Tick what the text is checked for; untick a part to take it out. A value must pass every ticked part; the list passes when one of its values matches (case ignored).'
                  : anyOfRule
                    ? 'One of the values must match, case ignored. Type one value per box; a value may hold a comma.'
                  : specialRule
                    ? 'Type the special characters one after the other. A special character is anything that is not a letter, a digit or a space; letters, digits and spaces are always allowed.'
                    : lengthRule
                    ? 'The number of characters, spaces included. A number typed as digits (RT, RW, NIB) counts its digits.'
                    : valueType === 'TEXT'
                  ? 'Compared without case. Quotes around the text are not needed; % is a plain character.'
                  : valueType === 'NUMBER'
                    ? rowsCount
                      ? operatorCode === 'ROWS_GTE'
                        ? 'The fewest rows the list needs before the stage can be submitted; a save with fewer rows stays a draft. With a condition, only the rows (or the deeds) that meet it count.'
                        : 'The most rows the list may have; a save with more is refused. With a condition, only the rows that meet it count (at most 1 establishment deed).'
                      : isTotalOperator(operatorCode)
                      ? 'The values of this field in all rows are added up (the shares of one deed). "At most" refuses a save that goes over; "equals" is what the rows must add up to before the deed can be saved and approved.'
                      : 'Type digits only: a dot or comma starts the decimals.'
                    : valueType === 'FILE'
                      ? 'Tick the file types the upload takes. Programs, scripts and web pages are never allowed.'
                      : 'A calendar date, or Today: the day the value is checked, so <= Today refuses a date in the future.'}
              </span>
              {scopeable && (
                <Select
                  name="ruleCompareScope"
                  id="rule-compare-scope"
                  value={compareScope}
                  onChange={setCompareScope}
                  options={[
                    {value: '', label: 'In the same deed'},
                    ...COMPARE_SCOPES.map(sc => ({value: sc.code, label: sc.label.charAt(0).toUpperCase() + sc.label.slice(1)})),
                  ]}
                />
              )}
              {!validation && (
                <span className="master-field-hint">
                  Rule:{' '}
                  <strong>
                    {describeRule({valueType, operatorCode, value: isRawOperator(operatorCode) || (against && canCompare) ? value : normalizeRuleValue(valueType, value), compareFieldCode: against && canCompare ? compareFieldCode : null, compareScope: scopeUsed || null, compareLabel, conditionFieldCode: conditionUsed ? conditionFieldCode : null, conditionValue: conditionUsed ? conditionValue : null, conditionLabel})}
                  </strong>
                </span>
              )}
              {touched && validation && <span className="master-field-error">{validation}</span>}
            </div>
            )}
            {noValue && !sumRule && (
              <div className="master-drawer-field">
                <span className="master-field-hint">
                  {operatorCode === 'UNIQUE'
                    ? 'No value can be used in two rows of the list.'
                    : isLetterOperator(operatorCode)
                    ? `${blocksTyping(operatorCode) ? 'A character it refuses is not typed in. ' : ''}Message under the field: "${ruleMessage({valueType, operatorCode, value: 'none'})}".`
                    : 'Letters, digits and spaces are allowed; any other character is refused.'}{' '}
                  Rule: <strong>{describeRule({valueType, operatorCode, value: 'none', conditionFieldCode: conditionUsed ? conditionFieldCode : null, conditionValue: conditionUsed ? conditionValue : null, conditionLabel})}</strong>
                </span>
              </div>
            )}
            {sumRule && (
              <div className="master-drawer-field">
                <label htmlFor="rule-sum">Fields to add up</label>
                <div className="master-sum-fields">
                  {sumFieldCodes.map(c => (
                    <span key={c} className="master-sum-chip">
                      {formFields.find(f => f.code === c)?.label || rule?.sumLabels?.[(rule?.sumFieldCodes || []).indexOf(c)] || c}
                      <button type="button" aria-label="Remove field" onClick={() => setSumFieldCodes(sumFieldCodes.filter(x => x !== c))}>
                        <X size={12} />
                      </button>
                    </span>
                  ))}
                </div>
                <Select
                  id="rule-sum"
                  name="ruleSumField"
                  value=""
                  placeholder="Add a field"
                  invalid={touched && !sumFieldCodes.length}
                  onChange={v => v && setSumFieldCodes(prev => (prev.includes(v) ? prev : [...prev, v]))}
                  options={formFields
                    .filter(f => f.valueType === 'NUMBER' && !sumFieldCodes.includes(f.code))
                    .map(f => ({value: f.code, label: f.label, hint: `${f.formName}, ${f.sectionName}`}))}
                />
                <span className="master-field-hint">
                  The value of the field the rule is on must equal the sum of these fields of the same row, for example Total Assets = Current Assets + Non-current Assets.
                  {!validation && sumFieldCodes.length > 0 && (
                    <>
                      {' '}Rule: <strong>{describeRule({valueType, operatorCode, value: 'none', sumFieldCodes, sumLabels: sumFieldCodes.map(c => formFields.find(f => f.code === c)?.label || c)})}</strong>
                    </>
                  )}
                </span>
                {touched && validation && <span className="master-field-error">{validation}</span>}
              </div>
            )}
            {conditionAllowed && (
              <div className="master-drawer-field">
                <label htmlFor="rule-when">Applies</label>
                <Select
                  id="rule-when"
                  name="ruleWhen"
                  value={conditioned ? 'when' : 'always'}
                  onChange={v => {
                    setConditioned(v === 'when');
                    if (v !== 'when') {
                      setConditionFieldCode('');
                      setConditionValue('');
                    }
                  }}
                  options={[
                    {value: 'always', label: 'Always'},
                    {value: 'when', label: 'Only when another field has a value'},
                  ]}
                />
                {conditioned && (
                  <>
                    <Select
                      name="ruleConditionField"
                      value={conditionFieldCode}
                      placeholder="Choose a field"
                      invalid={touched && !conditionFieldCode}
                      onChange={v => {
                        setConditionFieldCode(v);
                        setConditionValue('');
                      }}
                      options={[
                        ...formFields.filter(f => conditionOptionsOf(f.code)).map(f => ({value: f.code, label: f.label, hint: `${f.formName}, ${f.sectionName}`})),
                        ...(!formFields.length && conditionFieldCode ? [{value: conditionFieldCode, label: conditionLabel}] : []),
                      ]}
                    />
                    <Select
                      name="ruleConditionValue"
                      value={conditionValue}
                      placeholder="Choose the value"
                      invalid={touched && !!conditionFieldCode && !conditionValue}
                      onChange={setConditionValue}
                      options={(conditionOptionsOf(conditionFieldCode) || []).map(o => ({value: o.value, label: o.label}))}
                    />
                  </>
                )}
                <span className="master-field-hint">
                  {!conditioned
                    ? 'The rule is always checked.'
                    : operatorCode === 'ROWS_GTE' || operatorCode === 'ROWS_LTE'
                      ? 'Only the rows (or the deeds) where that field has this value are counted. Only fields with a list of values can be chosen.'
                      : 'The rule is checked only while that field of the same row has this value. Only fields with a list of values can be chosen.'}
                </span>
              </div>
            )}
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
    </Modal>,
    document.body,
  );
}
