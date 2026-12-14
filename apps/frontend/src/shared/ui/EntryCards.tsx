/** A list of entries as a panel of numbered boxes (#1, #2 ...), the fields of an entry stacked inside its box. For one record with several labelled fields (UBO). */
import type {ReactNode} from 'react';
import {AddEntryButton, DeleteEntryButton, EntryInput} from '@/shared/ui/EntryControls';
import {FieldRuleNote} from '@/shared/ui/FieldRuleNote';
import {RequiredStar} from '@/shared/ui/RequiredStar';
import {paRowValueOf} from '@liugong/shared';

export type EntryCardField = {
  key: string;
  label: string;
  /** The field code of the field (crm_master_form_fields.code): its mandatory star, business rules and typing filter. */
  code?: string;
  type?: 'text' | 'number' | 'date';
  min?: string;
  max?: string;
  /** A text field that only takes the characters of this kind. */
  validate?: (value: string) => string;
};

const LABEL = {fontSize: '0.68rem', fontWeight: 700, color: '#64748b', display: 'block', marginBottom: '2px'} as const;

export function EntryCards({
  id,
  dataField,
  title,
  titleExtra,
  itemName,
  fields,
  rows,
  onChange,
  newRow,
  onFocus,
  valueOf,
}: {
  id?: string;
  /** data-field: the field code (form.section.field), or a screen name for a part with no code. */
  dataField?: string;
  title: ReactNode;
  titleExtra?: ReactNode;
  /** Singular noun of an entry, for the count badge and the buttons ("UBO"). */
  itemName: string;
  fields: EntryCardField[];
  rows: any[];
  onChange: (rows: any[]) => void;
  newRow: () => any;
  onFocus?: () => void;
  /** How a stored value is shown in its input (a date field needs YYYY-MM-DD). */
  valueOf?: (field: EntryCardField, row: any) => string | number;
}) {
  // like the project entries, the form always shows at least one entry
  const list = rows.length > 0 ? rows : [newRow()];
  const set = (idx: number, key: string, value: any) => onChange(list.map((r, i) => (i === idx ? {...r, [key]: value} : r)));
  return (
    <div
      id={id}
      data-field={dataField}
      tabIndex={-1}
      style={{background: '#f8fafc', border: '1px solid #e2e8f0', borderRadius: '8px', padding: '14px', display: 'flex', flexDirection: 'column', gap: '12px'}}
    >
      <div style={{display: 'flex', alignItems: 'center', gap: '8px', flexWrap: 'wrap'}}>
        <span style={{fontSize: '0.85rem', fontWeight: 700, color: '#1e3a8a'}}>
          {title}
          {titleExtra}
        </span>
        <span style={{fontSize: '0.68rem', fontWeight: 700, color: '#475569', background: '#e2e8f0', padding: '2px 8px', borderRadius: '10px'}}>
          {list.length} {itemName}
          {list.length > 1 ? 's' : ''}
        </span>
        <AddEntryButton variant="solid" label={`Add ${itemName}`} title={`Add a new ${itemName}`} onClick={() => onChange([...list, newRow()])} />
      </div>

      <div style={{display: 'flex', flexDirection: 'column', gap: '8px'}}>
        {list.map((row, idx) => (
          <div key={row.id || idx} style={{background: '#ffffff', border: '1px solid #e2e8f0', borderRadius: '6px', padding: '8px 10px', display: 'flex', flexDirection: 'column', gap: '6px'}}>
            <div style={{display: 'flex', justifyContent: 'space-between', alignItems: 'center'}}>
              <span style={{fontSize: '0.7rem', fontWeight: 700, color: '#475569'}}>#{idx + 1}</span>
              {list.length > 1 && <DeleteEntryButton title={`Delete this ${itemName}`} onClick={() => onChange(list.filter((_, i) => i !== idx))} />}
            </div>
            {fields.map(f => {
              const val = valueOf ? valueOf(f, row) : row[f.key] || '';
              const err = f.validate ? f.validate(String(val ?? '')) : '';
              return (
                <div key={f.key}>
                  <label style={LABEL}>
                    {f.label}
                    {f.code ? <RequiredStar code={f.code} /> : null}
                  </label>
                  <EntryInput
                    size="row"
                    ariaLabel={`${f.label} ${idx + 1}`}
                    type={f.type}
                    dataField={f.code ?? dataField}
                    min={f.min}
                    max={f.max}
                    value={val}
                    onChange={v => set(idx, f.key, f.type === 'number' ? Number(v) || 0 : v)}
                    onFocus={onFocus}
                  />
                  {f.code ? <FieldRuleNote code={f.code} value={val} valueOf={paRowValueOf(row)} /> : null}
                  {err && (
                    <small className="input-validation-error" role="alert">
                      {err}
                    </small>
                  )}
                </div>
              );
            })}
          </div>
        ))}
      </div>
    </div>
  );
}
