/** The values of a list in a business rule (Contains one of, Ends with one of, the list part of Valid website): one box per value, so a value may hold a comma. */
import {Plus, X} from 'lucide-react';

export function RuleListValues({values, onChange, placeholder, name, invalid}: {values: string[]; onChange: (values: string[]) => void; placeholder?: string; name: string; invalid?: boolean}) {
  const rows = values.length ? values : [''];
  return (
    <div className="master-rule-list">
      {rows.map((v, i) => (
        <div key={i} className="master-rule-list-row">
          <input
            name={`${name}-${i}`}
            aria-label={`Value ${i + 1}`}
            maxLength={100}
            value={v}
            className={invalid && !v.trim() ? 'is-invalid' : undefined}
            placeholder={placeholder}
            onChange={e => onChange(rows.map((x, j) => (j === i ? e.target.value : x)))}
          />
          <button type="button" className="master-rule-list-remove" aria-label={`Remove value ${i + 1}`} disabled={rows.length === 1 && !v} onClick={() => onChange(rows.filter((_, j) => j !== i))}>
            <X size={14} />
          </button>
        </div>
      ))}
      <button type="button" className="master-rule-list-add" onClick={() => onChange([...rows, ''])}>
        <Plus size={14} /> Add a value
      </button>
    </div>
  );
}
