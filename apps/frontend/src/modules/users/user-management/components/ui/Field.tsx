/** Labelled input used in user-management forms. */

export const Field = ({
  label,
  name,
  type = 'text',
  defaultValue,
  placeholder,
  required,
  fullWidth,
}: {
  label: string;
  name: string;
  type?: string;
  defaultValue?: string;
  placeholder?: string;
  required?: boolean;
  fullWidth?: boolean;
}) => (
  <label className={`pt-field ${fullWidth ? 'pt-field--full' : ''}`}>
    <span className="pt-form-label">{label}</span>
    <input
      className="pt-input"
      name={name}
      type={type}
      defaultValue={defaultValue}
      placeholder={placeholder}
      required={required}
    />
  </label>
);
