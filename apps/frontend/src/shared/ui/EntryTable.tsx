/** A list of entries as a dense table: one line per entry, a delete icon at the end of each row. For short values in a few columns (milestones, competition, units). */
import type {ReactNode} from 'react';
import {AddEntryButton, DeleteEntryButton, EntryInput} from '@/shared/ui/EntryControls';
import {FieldRuleNote} from '@/shared/ui/FieldRuleNote';
import {RequiredStar} from '@/shared/ui/RequiredStar';
import {paRowValueOf} from '@liugong/shared';

export type EntryTableColumn = {
  key: string;
  label: string;
  /** The field code of the column (crm_master_form_fields.code): its mandatory star, business rules and typing filter. */
  code?: string;
  /** CSS width of the column (the first column takes the rest when omitted). */
  width?: string;
  /** number: a whole number kept as a number (0 when empty); year: up to four digits kept as typed (empty stays empty). */
  type?: 'text' | 'number' | 'date' | 'year';
  /** Keep empty string '' instead of coercing to 0 when the number field is blank. */
  blankWhenEmpty?: boolean;
  align?: 'right';
};

export function EntryTable({
  id,
  dataField,
  title,
  titleExtra,
  columns,
  rows,
  onChange,
  newRow,
  addLabel,
  onFocus,
  footer,
}: {
  id?: string;
  /** data-field: the field code (form.section.field), or a screen name for a part with no code. */
  dataField?: string;
  title: ReactNode;
  titleExtra?: ReactNode;
  columns: EntryTableColumn[];
  rows: any[];
  onChange: (rows: any[]) => void;
  /** The blank row an Add click appends. */
  newRow: () => any;
  addLabel: string;
  onFocus?: () => void;
  /** Rows of the table foot (for example a total). */
  footer?: ReactNode;
}) {
  const set = (idx: number, key: string, value: any) => onChange(rows.map((r, i) => (i === idx ? {...r, [key]: value} : r)));
  return (
    <div id={id} data-field={dataField} tabIndex={id || dataField ? -1 : undefined}>
      <div style={{display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '6px'}}>
        <label style={{fontSize: '0.75rem', fontWeight: 700, color: '#475569'}}>
          {title}
          {titleExtra}
        </label>
        <AddEntryButton variant="compact" label={addLabel} onClick={() => onChange([...rows, newRow()])} />
      </div>
      <div style={{border: '1px solid #e2e8f0', borderRadius: '4px', overflow: 'hidden'}}>
        <table style={{width: '100%', borderCollapse: 'collapse', fontSize: '0.75rem'}}>
          <thead style={{background: '#f8fafc', borderBottom: '1px solid #e2e8f0'}}>
            <tr>
              {columns.map(c => (
                <th key={c.key} style={{width: c.width, padding: '6px 8px', textAlign: c.align ?? 'left'}}>
                  {c.label}
                  {c.code ? <RequiredStar code={c.code} /> : null}
                </th>
              ))}
              <th style={{width: '40px', padding: '6px 8px'}}></th>
            </tr>
          </thead>
          <tbody>
            {rows.map((row, idx) => (
              <tr key={idx} style={{borderBottom: '1px solid #f1f5f9'}}>
                {columns.map(c => (
                  <td key={c.key} style={{padding: '4px 6px', verticalAlign: 'middle', textAlign: c.align ?? 'left'}}>
                    <EntryInput
                      type={c.type}
                      dataField={c.code}
                      ariaLabel={`${c.label} ${idx + 1}`}
                      align={c.align}
                      value={
                        c.type === 'number'
                          ? c.blankWhenEmpty && (row[c.key] === '' || row[c.key] === null || row[c.key] === undefined)
                            ? ''
                            : Number(row[c.key]) || 0
                          : row[c.key] || ''
                      }
                      onChange={v =>
                        set(
                          idx,
                          c.key,
                          c.type === 'number' ? (c.blankWhenEmpty && v === '' ? '' : Number(v) || 0) : v,
                        )
                      }
                      onFocus={onFocus}
                    />
                    {c.code ? <FieldRuleNote code={c.code} value={row[c.key]} valueOf={paRowValueOf(row)} /> : null}
                  </td>
                ))}
                <td style={{padding: '4px 6px', textAlign: 'center', verticalAlign: 'middle'}}>
                  <DeleteEntryButton variant="icon" title="Delete this row" onClick={() => onChange(rows.filter((_, i) => i !== idx))} style={{display: 'inline-flex', alignItems: 'center', justifyContent: 'center'}} />
                </td>
              </tr>
            ))}
          </tbody>
          {footer ? <tfoot style={{background: '#f8fafc', borderTop: '1px solid #e2e8f0', fontWeight: 700}}>{footer}</tfoot> : null}
        </table>
      </div>
    </div>
  );
}
