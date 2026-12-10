/** A text input that only takes the characters its kind allows (TEXT_FIELDS in packages/shared/src/field-types.ts): a key outside the set is ignored and a paste drops it. */
import {blocksTextKey, cleanTextInput, textField, type TextKind} from '@liugong/shared';
import type {InputHTMLAttributes} from 'react';

type Props = Omit<InputHTMLAttributes<HTMLInputElement>, 'value' | 'onChange' | 'type'> & {
  /** The field key looked up in TEXT_FIELDS, or the kind itself. */
  fieldKey?: string;
  kind?: TextKind;
  value: string | number | null | undefined;
  onValueChange: (value: string) => void;
};

export function TextInput({fieldKey, kind, value, onValueChange, onKeyDown, ...rest}: Props) {
  const k = kind || (fieldKey ? textField(fieldKey) : undefined);
  return (
    <input
      {...rest}
      name={rest.name ?? fieldKey}
      type="text"
      value={value ?? ''}
      onKeyDown={e => {
        if (k && blocksTextKey(k, e.key, e.ctrlKey || e.metaKey)) e.preventDefault();
        onKeyDown?.(e);
      }}
      onChange={e => onValueChange(k ? cleanTextInput(k, e.target.value) : e.target.value)}
    />
  );
}
