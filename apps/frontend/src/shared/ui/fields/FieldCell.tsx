/** One field of a Fields grid: label with required star, and the right input for its type. */
import {compareLabels, isFieldMandatory, MasterSelect, useMandatoryRules, useMasterData} from '@/shared/master-data';
import {
  fieldInputError,
  formatCompanyName,
  inputLimits,
  label,
  masterGroups,
  masterKey,
  sanitizeCompanyName,
  toTitleCase,
  type Field,
} from '@liugong/shared';
import {normalizeBirthDate} from '@/shared/lib/dates';
import {ClearableSelect} from '@/shared/ui/ClearableSelect';
import {DateInput} from '@/shared/ui/DateInput';
import {ScanLine} from 'lucide-react';
import {useId} from 'react';

import {
  AGE_KEYS,
  applyFieldValue,
  COMMA_DIGITS_KEYS,
  DIGITS_ONLY_KEYS,
  formatCommaDigits,
  LETTERS_ONLY_KEYS,
  onlyKeys,
  TITLE_CASE_KEYS,
} from '@/shared/ui/fields/field-rules';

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
}) {
  const master = useMasterData();
  // stable id and name for the control; the wrapping <label> ties the visible label to it, aria-label repeats it for assistive tools
  const uid = useId();
  const controlId = `${f.key}-${uid}`;
  const mandatoryRules = useMandatoryRules();
  const isRequired = disableMandatoryRules || f.required === false
    ? false
    : isFieldMandatory(mandatoryRules, ruleSection, f.key);
  const rawVal = value?.[f.key];
  const isPlaceholderDash = String(rawVal ?? '').trim() === '-';
  const isPlaceholderZip = f.key === 'postalCode' && String(rawVal ?? '').trim() === '00000';
  const cleanVal = isPlaceholderDash || isPlaceholderZip ? '' : (rawVal ?? '');
  // Dates typed or read by OCR as DD-MM-YYYY / "5 Juli 2001" show in the date input too
  const fieldValue =
    f.type === 'date' ? normalizeBirthDate(cleanVal) || String(cleanVal || '').slice(0, 10) : cleanVal;
  const isCommaDigits = COMMA_DIGITS_KEYS.includes(f.key);
  const activeIdType = String(value?.idType || (value?.citizenship === 'FOREIGN' ? 'PASSPORT_KITAS' : 'KTP_NPWP')).toUpperCase();
  const isKtpNpwpId =
    (f.key === 'idNumber' || f.key === 'idNumberSecondary') &&
    (activeIdType === 'KTP_NPWP' || activeIdType === 'KTP' || activeIdType === 'NPWP');
  const isDigitsOnly = DIGITS_ONLY_KEYS.includes(f.key) || isCommaDigits || isKtpNpwpId;
  const maxInputLength = ['rt', 'rw'].includes(f.key) ? 3 : isKtpNpwpId || f.key === 'npwp' ? 16 : undefined;
  const displayValue = isCommaDigits ? formatCommaDigits(fieldValue) : fieldValue;
  const isLettersOnly = LETTERS_ONLY_KEYS.includes(f.key);
  const isTitleCaseField = TITLE_CASE_KEYS.includes(f.key);
  const formatText = (text: string) =>
    f.key === 'companyName' ? formatCompanyName(sanitizeCompanyName(text)) : toTitleCase(text);
  const isAgeField = AGE_KEYS.includes(f.key);
  const isFieldDisabled = disabled || isAgeField || !!f.locked;
  const ageStyle = isAgeField
    ? {backgroundColor: '#f1f5f9', cursor: 'not-allowed', color: '#64748b'}
    : undefined;
  const update = (raw: string) => {
    if (isAgeField) return;
    onChange(applyFieldValue({f, fields, value, raw, master}));
  };
  const fieldError = customErrors?.[f.key] || fieldInputError(f.key, fieldValue);
  const isMaster = f.master !== false && masterGroups.some(g => g.key === masterKey(f.key));
  const limits = isCommaDigits ? {} : inputLimits(f.key);
  const isNonNegativeNumber = f.type === 'number' && !isCommaDigits && limits.min !== undefined && Number(limits.min) >= 0;
  const handleKeyDown = isDigitsOnly
    ? onlyKeys('digits')
    : isLettersOnly
      ? onlyKeys('letters')
      : isNonNegativeNumber
        ? (e: React.KeyboardEvent<HTMLInputElement>) => {
            if (['-', '+', 'e', 'E'].includes(e.key)) e.preventDefault();
          }
        : undefined;
  const handleInputChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    if (isAgeField) return;
    if (isCommaDigits) {
      const digits = e.target.value.replace(/\D/g, '');
      e.target.value = formatCommaDigits(digits);
      update(digits);
    } else if (isDigitsOnly) {
      let v = e.target.value.replace(/\D/g, '');
      if (['rt', 'rw'].includes(f.key)) v = v.slice(0, 3);
      else if (isKtpNpwpId || f.key === 'npwp') v = v.slice(0, 16);
      e.target.value = v;
      update(v);
    } else if (isTitleCaseField) {
      let v = e.target.value;
      if (isLettersOnly) v = v.replace(/\d/g, '');
      v = formatText(v);
      e.target.value = v;
      update(v);
    } else if (isLettersOnly) {
      const v = e.target.value.replace(/\d/g, '');
      e.target.value = v;
      update(v);
    } else if (isNonNegativeNumber) {
      const v = e.target.value.replace(/-/g, '');
      if (v !== e.target.value) e.target.value = v;
      update(v);
    } else {
      update(e.target.value);
    }
  };
  const handlePaste =
    isDigitsOnly || isLettersOnly || isTitleCaseField
      ? (e: React.ClipboardEvent<HTMLInputElement>) => {
          if (isAgeField) return;
          e.preventDefault();
          const rawPasted = e.clipboardData.getData('text') || '';
          let pasted = isDigitsOnly
            ? rawPasted.replace(/\D/g, '')
            : isLettersOnly
              ? rawPasted.replace(/\d/g, '')
              : rawPasted;
          if (isTitleCaseField) pasted = formatText(pasted);
          if (!pasted) return;
          const input = e.currentTarget;
          const start = input.selectionStart ?? 0,
            end = input.selectionEnd ?? 0,
            curr = String(fieldValue);
          let nextVal = curr.slice(0, start) + pasted + curr.slice(end);
          if (isDigitsOnly) nextVal = nextVal.replace(/\D/g, '');
          if (isLettersOnly) nextVal = nextVal.replace(/\d/g, '');
          if (['rt', 'rw'].includes(f.key)) nextVal = nextVal.slice(0, 3);
          else if (isKtpNpwpId || f.key === 'npwp') nextVal = nextVal.slice(0, 16);
          if (isTitleCaseField) nextVal = formatText(nextVal);
          input.value = isCommaDigits ? formatCommaDigits(nextVal) : nextVal;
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
  };
  return (
    <label
      className={`${f.wide ? 'field-wide' : ''} ${activeFieldKey === f.key ? 'field-active-sync' : ''} ${mandatoryHighlightKey === f.key ? 'field-mandatory-highlight' : ''}`.trim()}
      data-field={f.key}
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
          dataField={f.key}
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
            type={isCommaDigits ? 'text' : f.type || 'text'}
            inputMode={isDigitsOnly ? 'numeric' : undefined}
            pattern={isDigitsOnly && !isCommaDigits ? '[0-9]*' : undefined}
            maxLength={maxInputLength}
            onFocus={() => {
              if (onFieldFocus) onFieldFocus(f.key, section);
            }}
            onKeyDown={handleKeyDown}
            onPaste={handlePaste}
            onBlur={handleBlur}
            step={f.type === 'number' && !isCommaDigits ? '0.01' : undefined}
            {...limits}
            aria-invalid={!!fieldError}
            value={displayValue}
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
          type={isCommaDigits ? 'text' : f.type || 'text'}
          inputMode={isDigitsOnly ? 'numeric' : undefined}
          pattern={isDigitsOnly && !isCommaDigits ? '[0-9]*' : undefined}
          maxLength={['rt', 'rw'].includes(f.key) ? 3 : undefined}
          onFocus={() => {
            if (onFieldFocus) onFieldFocus(f.key, section);
          }}
          onKeyDown={handleKeyDown}
          onPaste={handlePaste}
          onBlur={handleBlur}
          step={f.type === 'number' && !isCommaDigits ? '0.01' : undefined}
          {...(isCommaDigits ? {} : inputLimits(f.key))}
          aria-invalid={!!fieldError}
          value={displayValue}
          onChange={handleInputChange}
        />
      )}
      {fieldError && (
        <small className="input-validation-error" role="alert" title={fieldError}>
          {fieldError}
        </small>
      )}
      {!fieldError && customFieldFooters?.[f.key]}
    </label>
  );
}
