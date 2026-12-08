/** A labelled single-line text or date field bound to one key of the Pre-Analysis data; focusing it scrolls the document to the matching cell. */
import {usePreAnalysisContext} from '@/modules/crm/preanalysis/components/PreAnalysisContext';
import {INPUT_BASE, LABEL_PLAIN} from '@/modules/crm/preanalysis/components/form/fields/field-styles';
import type {PreAnalysisData} from '@/modules/crm/preanalysis/lib/types';
import {normalizeBirthDate} from '@/shared/lib/dates';
import {DateInput} from '@/shared/ui/DateInput';
import type {CSSProperties} from 'react';

export function TextField({
  name,
  label,
  type = 'text',
  labelStyle = LABEL_PLAIN,
  inputStyle = INPUT_BASE,
  wrapperStyle,
  required,
  emptyIfMissing = false,
}: {
  name: keyof PreAnalysisData & string;
  label: string;
  type?: 'text' | 'date';
  labelStyle?: CSSProperties;
  inputStyle?: CSSProperties;
  wrapperStyle?: CSSProperties;
  /** The field key looked up in the mandatory rules when it differs from `name`; the red asterisk shows when the workflow requires it. */
  required?: string;
  /** Show an empty string instead of leaving the input uncontrolled when the value is missing. */
  emptyIfMissing?: boolean;
}) {
  const {data, updateField, scrollToPreviewElement, reqMark} = usePreAnalysisContext();
  const value = data[name] as string;
  const inputValue =
    type === 'date'
      ? normalizeBirthDate(value) || (/^\d{4}-\d{2}-\d{2}$/.test(String(value || '').trim()) ? String(value).trim() : '')
      : emptyIfMissing
        ? value || ''
        : value;
  return (
    <div style={wrapperStyle}>
      <label style={labelStyle}>
        {label}
        {/* the mark follows the workflow's mandatory rules for this field; `required` only names another key / section to look up */}
        {reqMark(required ?? name)}
      </label>
      {type === 'date' ? (
        <DateInput
          name={name}
          data-field={name}
          value={inputValue}
          onValueChange={v => updateField(name, v)}
          onFocus={() => scrollToPreviewElement('preana-preview-cell-' + name)}
          style={inputStyle}
        />
      ) : (
      <input
        type={type}
        name={name}
        data-field={name}
        value={inputValue}
        onChange={e => updateField(name, e.target.value)}
        onFocus={() => scrollToPreviewElement('preana-preview-cell-' + name)}
        style={inputStyle}
      />
      )}
    </div>
  );
}
