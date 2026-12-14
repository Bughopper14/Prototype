/** A text input that passes its text on as a string. Which characters a field takes is a business rule (Master Data), applied while typing by useRuleCharFilter. */
import type {InputHTMLAttributes} from 'react';

type Props = Omit<InputHTMLAttributes<HTMLInputElement>, 'value' | 'onChange' | 'type'> & {
  /** The field key, used as the input name when no name is given. */
  fieldKey?: string;
  value: string | number | null | undefined;
  onValueChange: (value: string) => void;
};

export function TextInput({fieldKey, value, onValueChange, ...rest}: Props) {
  return <input {...rest} name={rest.name ?? fieldKey} type="text" value={value ?? ''} onChange={e => onValueChange(e.target.value)} />;
}
