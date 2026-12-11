/**
 * A text input for one number field of field-types.ts: it only takes what the field allows (digits, one decimal point,
 * a leading minus for a signed amount), cleans what is pasted, and shows money with thousand separators (1,500,000).
 * The value handed out is the clean text ("1500000", "9.25"); the caller keeps storing it as before.
 */
import {blocksNumberKey, cleanNumberInput, cleanPastedNumber, decimalsOf, groupDigits, numberField, type NumberField} from '@liugong/shared';
import type {InputHTMLAttributes} from 'react';

type Props = Omit<InputHTMLAttributes<HTMLInputElement>, 'type' | 'value' | 'onChange'> & {
  /** The key in NUMBER_FIELDS (field-types.ts). */
  fieldKey?: string;
  /** Or the field itself, for a key that is not in the list (e.g. a KTP number). */
  field?: NumberField;
  value: unknown;
  onValueChange: (value: string) => void;
};

const FALLBACK: NumberField = {kind: 'DECIMAL'};

export function NumberInput({fieldKey, field, value, onValueChange, onKeyDown, onPaste, maxLength, ...rest}: Props) {
  const nf = field ?? (fieldKey ? numberField(fieldKey) : undefined) ?? FALLBACK;
  const text = value === null || value === undefined ? '' : String(value);
  const shown = nf.kind === 'AMOUNT' ? groupDigits(text) : text;
  return (
    <input
      {...rest}
      name={rest.name ?? fieldKey}
      type="text"
      inputMode={decimalsOf(nf) > 0 ? 'decimal' : 'numeric'}
      maxLength={maxLength ?? (nf.kind === 'DIGITS' ? nf.maxLength : undefined)}
      value={shown}
      onKeyDown={e => {
        if (blocksNumberKey(nf, e.key, e.ctrlKey || e.metaKey)) e.preventDefault();
        onKeyDown?.(e);
      }}
      onPaste={e => {
        onPaste?.(e);
        if (e.defaultPrevented) return;
        e.preventDefault();
        const input = e.currentTarget;
        const start = input.selectionStart ?? shown.length,
          end = input.selectionEnd ?? shown.length;
        const pasted = cleanPastedNumber(nf, e.clipboardData.getData('text') || '');
        onValueChange(cleanNumberInput(nf, shown.slice(0, start) + pasted + shown.slice(end)));
      }}
      onChange={e => onValueChange(cleanNumberInput(nf, e.target.value))}
    />
  );
}
