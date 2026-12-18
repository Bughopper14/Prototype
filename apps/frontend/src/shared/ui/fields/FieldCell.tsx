/** One field of a Fields grid: label with required star, and the right input for its type. */
import {
  clearSaveRuleError,
  compareLabels,
  isFieldMandatory,
  MasterSelect,
  rulesOf,
  useAttachedRules,
  useMandatoryRules,
  useMasterData,
  useRuleError,
  useSaveRuleError,
} from '@/shared/master-data';
import {
  fieldCodeOf,
  fieldInputError,
  fieldKeyOfCode,
  fieldRuleError,
  formatCompanyName,
  inputLimits,
  isListOperator,
  label,
  masterGroups,
  masterKey,
  numberField,
  textMaxLength,
  toTitleCase,
  type Field,
  type NumberField,
} from '@liugong/shared';
import {normalizeBirthDate} from '@/shared/lib/dates';
import {ClearableSelect} from '@/shared/ui/ClearableSelect';
import {DateInput} from '@/shared/ui/DateInput';
import {NumberInput} from '@/shared/ui/NumberInput';
import {ScanLine} from 'lucide-react';
import {useEffect, useId, useRef} from 'react';

import {AGE_KEYS, applyAddressGuess, applyFieldValue, TITLE_CASE_KEYS} from '@/shared/ui/fields/field-rules';

/** The input of a text field with a "Digits only" rule: digits, at most what the column holds (the length a form takes is a rule too). */
const digitsInput = (key: string): NumberField => ({kind: 'DIGITS', ...(textMaxLength(key) ? {maxLength: textMaxLength(key)} : {})});

export function FieldCell({
  f,
  fields,
  value,
  onChange,
  disabled,
  section,
  ruleSection,
  onSelectOption,
  onFieldFocus,
  activeFieldKey,
  mandatoryHighlightKey,
  onNibOcr,
  onNpwpOcr,
  customErrors,
  disableMandatoryRules,
  customFieldHeaders,
  customFieldFooters,
  outsideValues,
}: {
  f: Field;
  fields: Field[];
  value: any;
  onChange: (v: any) => void;
  disabled: boolean;
  section?: string;
  /** crm_master_form_sections.code of the section: which mandatory rules apply to the fields. */
  ruleSection?: string;
  onSelectOption?: (k: string, v: string) => void;
  onFieldFocus?: (k: string, section?: string) => void;
  activeFieldKey?: string | null;
  mandatoryHighlightKey?: string | null;
  onNibOcr?: () => void;
  onNpwpOcr?: () => void;
  customErrors?: Record<string, string>;
  disableMandatoryRules: boolean;
  customFieldHeaders?: Record<string, React.ReactNode>;
  customFieldFooters?: Record<string, React.ReactNode>;
  /** Values of other form fields, by field code, for the rules that compare with a field that is not in this row. */
  outsideValues?: Record<string, unknown>;
}) {
  const master = useMasterData();
  // stable id and name for the control; the wrapping <label> ties the visible label to it, aria-label repeats it for assistive tools
  const uid = useId();
  const controlId = `${f.key}-${uid}`;
  const mandatoryRules = useMandatoryRules();
  // the master field of this input (crm_master_form_fields.code): its section and its key
  const code = ruleSection ? fieldCodeOf(ruleSection, f.key) : '';
  const isRequired = disableMandatoryRules || f.required === false
    ? false
    : isFieldMandatory(mandatoryRules, code);
  const rawVal = value?.[f.key];
  const isPlaceholderDash = String(rawVal ?? '').trim() === '-';
  const isPlaceholderZip = f.key === 'postalCode' && String(rawVal ?? '').trim() === '00000';
  const cleanVal = isPlaceholderDash || isPlaceholderZip ? '' : (rawVal ?? '');
  // Dates typed or read by OCR as DD-MM-YYYY / "5 Juli 2001" show in the date input too
  const fieldValue =
    f.type === 'date' ? normalizeBirthDate(cleanVal) || String(cleanVal || '').slice(0, 10) : cleanVal;
  const activeIdType = String(value?.idType || (value?.citizenship === 'FOREIGN' ? 'PASSPORT_KITAS' : 'KTP_NPWP')).toUpperCase();
  const isTitleCaseField = TITLE_CASE_KEYS.includes(f.key);
  const formatText = (text: string) =>
    f.key === 'companyName' ? formatCompanyName(text) : toTitleCase(text);
  const isAgeField = AGE_KEYS.includes(f.key);
  const isFieldDisabled = disabled || isAgeField || !!f.locked;
  const ageStyle = isAgeField
    ? {backgroundColor: '#f1f5f9', cursor: 'not-allowed', color: '#64748b'}
    : undefined;
  // business rules of this field (Master Data > Business Rules): a message once the user changed the value
  const businessRules = rulesOf(useAttachedRules(), code);
  // a rule that compares with another field reads it from this row, else from the values the form passes in (`outsideValues`, by field code)
  const otherValue = (otherCode: string) => {
    // a field read in another deed ("<code>@ESTABLISHMENT_DEED") comes from the form
    if (otherCode.includes('@')) return outsideValues?.[otherCode];
    const k = fieldKeyOfCode(otherCode);
    // a stakeholder without an ID type has the one of its citizenship (as the editor shows it)
    if (k === 'idType' && value && typeof value === 'object') return activeIdType;
    return value && typeof value === 'object' && k in value ? value[k] : outsideValues?.[otherCode];
  };
  // a "Digits only" rule that applies now (its condition, such as ID Type KTP - NPWP, holds) makes the input take digits only
  const digitsOnly = businessRules.some(
    r =>
      r.operatorCode === 'DIGITS_ONLY' &&
      (!r.conditionFieldCode || String(otherValue(r.conditionFieldCode) ?? '').trim().toUpperCase() === String(r.conditionValue ?? '').trim().toUpperCase()),
  );
  // a number field (field-types.ts) gets the NumberInput, which only takes what the field allows
  const numberDef = digitsOnly ? digitsInput(f.key) : numberField(f.key);
  const ruleCheck = useRuleError(businessRules, fieldValue, otherValue);
  const serverRuleErr = useSaveRuleError(code, businessRules, fieldValue, otherValue);
  const displayedRuleErr = ruleCheck.error || serverRuleErr;
  // the address parts are guessed from the Full Address once typing pauses or the field is left, not on every key (QA BUG-03)
  const guessesAddress = f.key === 'companyFullAddress';
  const latest = useRef({value, onChange});
  latest.current = {value, onChange};
  const guessTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const lastGuess = useRef<Record<string, string>>({});
  const runAddressGuess = () => {
    guessTimer.current = null;
    const {next, guessed} = applyAddressGuess({fields, value: latest.current.value, master, previous: lastGuess.current});
    lastGuess.current = guessed;
    if (next !== latest.current.value) latest.current.onChange(next);
  };
  const scheduleAddressGuess = (ms: number) => {
    if (guessTimer.current) clearTimeout(guessTimer.current);
    guessTimer.current = setTimeout(runAddressGuess, ms);
  };
  useEffect(() => () => {
    if (guessTimer.current) clearTimeout(guessTimer.current);
  }, []);
  const update = (raw: string) => {
    if (isAgeField) return;
    ruleCheck.markChanged();
    if (serverRuleErr && (!businessRules.length || businessRules.some(r => isListOperator(r.operatorCode)))) {
      clearSaveRuleError(code);
    }
    onChange(applyFieldValue({f, fields, value, raw, master}));
    if (guessesAddress) scheduleAddressGuess(600);
  };
  const fieldErrors = [
    customErrors?.[f.key],
    fieldInputError(f.key, fieldValue),
    displayedRuleErr,
  ].filter((e, i, arr): e is string => !!e && arr.indexOf(e) === i);
  const fieldError = fieldErrors[0] || '';
  const isMaster = f.master !== false && masterGroups.some(g => g.key === masterKey(f.key));
  const handleInputChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    if (isAgeField) return;
    if (isTitleCaseField) {
      const v = formatText(e.target.value);
      e.target.value = v;
      update(v);
    } else {
      update(e.target.value);
    }
  };
  const handlePaste =
    isTitleCaseField
      ? (e: React.ClipboardEvent<HTMLInputElement>) => {
          if (isAgeField) return;
          e.preventDefault();
          const rawPasted = e.clipboardData.getData('text') || '';
          const pasted = formatText(rawPasted);
          if (!pasted) return;
          const input = e.currentTarget;
          const start = input.selectionStart ?? 0,
            end = input.selectionEnd ?? 0,
            curr = String(fieldValue);
          const nextVal = formatText(curr.slice(0, start) + pasted + curr.slice(end));
          input.value = nextVal;
          update(nextVal);
        }
      : undefined;
  const handleBlur = (e: React.FocusEvent<HTMLInputElement | HTMLTextAreaElement>) => {
    if (isTitleCaseField && e.target.value) {
      const v = formatText(e.target.value);
      if (v !== e.target.value) {
        e.target.value = v;
        update(v);
      }
    }
    // a guess still waiting runs now, after the record holds the last change
    if (guessesAddress && guessTimer.current) scheduleAddressGuess(0);
  };
  return (
    <label
      className={`${f.wide ? 'field-wide' : ''} ${activeFieldKey === f.key ? 'field-active-sync' : ''} ${mandatoryHighlightKey === f.key ? 'field-mandatory-highlight' : ''}`.trim()}
      data-field={code || f.key}
      onClick={e => {
        e.stopPropagation();
        onFieldFocus?.(f.key, section);
      }}
    >
      <div
        className="field-label-header"
        style={{
          display: 'flex',
          justifyContent: 'space-between',
          alignItems: 'center',
          minHeight: 22,
          marginBottom: 4,
          gap: 6,
        }}
      >
        <span
          className="field-label"
          title={toTitleCase(f.label)}
          style={{
            whiteSpace: 'nowrap',
            overflow: 'hidden',
            textOverflow: 'ellipsis',
            flex: 1,
            minWidth: 0,
          }}
        >
          {toTitleCase(f.label)}
          {isRequired && (
            <span className="field-required" aria-label="Required">
              *
            </span>
          )}
        </span>
        <div style={{display: 'inline-flex', alignItems: 'center', gap: 4, flexShrink: 0}}>
          {customFieldHeaders?.[f.key]}
          {f.key === 'nib' && onNibOcr && !disabled && (
            <button
              type="button"
              onClick={onNibOcr}
              title="Upload and scan the OSS/NIB document - auto-fill with OCR"
              className="nib-header-ocr-btn"
            >
              <ScanLine size={11} />
              <span>Scan OCR NIB</span>
            </button>
          )}
          {f.key === 'npwp' && onNpwpOcr && !disabled && (
            <button
              type="button"
              onClick={onNpwpOcr}
              title="Upload and scan the company NPWP document - auto-fill with OCR"
              className="nib-header-ocr-btn"
            >
              <ScanLine size={11} />
              <span>Scan OCR NPWP</span>
            </button>
          )}
        </div>
      </div>
      {isMaster ? (
        <MasterSelect
          fieldKey={f.key}
          dataField={code || f.key}
          ariaLabel={toTitleCase(f.label)}
          value={String(fieldValue)}
          record={value || {}}
          disabled={disabled || !!f.locked}
          required={isRequired}
          ariaInvalid={!!fieldError}
          onFocus={() => {
            if (onFieldFocus) onFieldFocus(f.key, section);
          }}
          onChange={update}
        />
      ) : f.options ? (
        <ClearableSelect
          id={controlId}
          ariaLabel={toTitleCase(f.label)}
          dataField={code || f.key}
          required={isRequired}
          ariaInvalid={!!fieldError}
          disabled={disabled || !!f.locked}
          value={value?.[f.key] ?? ''}
          options={[...f.options].sort(compareLabels).map(o => ({
            value: o,
            label: f.optionLabels?.[o] ?? toTitleCase(label(o)),
          }))}
          onFocus={() => {
            if (onFieldFocus) onFieldFocus(f.key, section);
          }}
          onChange={v => {
            update(v);
            if (onSelectOption) onSelectOption(f.key, v);
          }}
        />
      ) : f.type === 'textarea' ? (
        <textarea
          id={controlId}
          name={f.key}
          aria-label={toTitleCase(f.label)}
          required={isRequired}
          aria-invalid={!!fieldError}
          disabled={disabled || !!f.locked}
          rows={3}
          value={fieldValue}
          onFocus={() => {
            if (onFieldFocus) onFieldFocus(f.key, section);
          }}
          onBlur={handleBlur}
          onChange={e => {
            const v = isTitleCaseField ? formatText(e.target.value) : e.target.value;
            update(v);
          }}
        />
      ) : f.unit && numberDef ? (
        <div className="input-with-unit">
          <NumberInput
            id={controlId}
            name={f.key}
            aria-label={toTitleCase(f.label)}
            required={isRequired}
            disabled={isFieldDisabled}
            readOnly={isAgeField}
            style={ageStyle}
            field={numberDef}
            onFocus={() => {
              if (onFieldFocus) onFieldFocus(f.key, section);
            }}
            aria-invalid={!!fieldError}
            value={fieldValue}
            onValueChange={update}
          />
          <span>{f.unit}</span>
        </div>
      ) : numberDef && f.type !== 'date' ? (
        <NumberInput
          id={controlId}
          name={f.key}
          aria-label={toTitleCase(f.label)}
          required={isRequired}
          disabled={isFieldDisabled}
          readOnly={isAgeField}
          style={ageStyle}
          field={numberDef}
          onFocus={() => {
            if (onFieldFocus) onFieldFocus(f.key, section);
          }}
          aria-invalid={!!fieldError}
          value={fieldValue}
          onValueChange={update}
        />
      ) : f.unit ? (
        <div className="input-with-unit">
          <input
            id={controlId}
            name={f.key}
            aria-label={toTitleCase(f.label)}
            required={isRequired}
            disabled={isFieldDisabled}
            readOnly={isAgeField}
            style={ageStyle}
            type={f.type === 'number' ? 'text' : f.type || 'text'}
            onFocus={() => {
              if (onFieldFocus) onFieldFocus(f.key, section);
            }}
            maxLength={textMaxLength(f.key)}
            onPaste={handlePaste}
            onBlur={handleBlur}
            aria-invalid={!!fieldError}
            value={fieldValue}
            onChange={handleInputChange}
          />
          <span>{f.unit}</span>
        </div>
      ) : f.type === 'date' ? (
        <DateInput
          id={controlId}
          name={f.key}
          aria-label={toTitleCase(f.label)}
          required={isRequired}
          disabled={isFieldDisabled}
          readOnly={isAgeField}
          style={ageStyle}
          onFocus={() => {
            if (onFieldFocus) onFieldFocus(f.key, section);
          }}
          aria-invalid={!!fieldError}
          value={fieldValue}
          onValueChange={update}
        />
      ) : (
        <input
          id={controlId}
          name={f.key}
          aria-label={toTitleCase(f.label)}
          required={isRequired}
          disabled={isFieldDisabled}
          readOnly={isAgeField}
          style={ageStyle}
          type={f.type === 'number' ? 'text' : f.type || 'text'}
          onFocus={() => {
            if (onFieldFocus) onFieldFocus(f.key, section);
          }}
          maxLength={textMaxLength(f.key)}
          onPaste={handlePaste}
          onBlur={handleBlur}
          {...inputLimits(f.key)}
          aria-invalid={!!fieldError}
          value={fieldValue}
          onChange={handleInputChange}
        />
      )}
      {fieldErrors.map(err => (
        <small key={err} className="input-validation-error" role="alert" title={err}>
          {err}
        </small>
      ))}
      {!fieldError && customFieldFooters?.[f.key]}
    </label>
  );
}
