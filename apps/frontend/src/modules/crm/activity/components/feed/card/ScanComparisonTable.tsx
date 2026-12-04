/** A document comparison entry: the system data of that moment beside what the scan read, grouped by form section. */
import {Fragment} from 'react';
import {type ActivityChangeItem} from '@/modules/crm/activity/lib/types';

/** The server marks a differing field at the end of its label. */
const DIFFERS = ' (differs)';

const cell = {
  padding: '6px 10px',
  borderTop: '1px solid #e2e8f0',
  verticalAlign: 'top',
  overflowWrap: 'anywhere',
} as const;
const head = {
  padding: '7px 10px',
  textAlign: 'left',
  color: '#64748b',
  fontSize: 11,
  fontWeight: 700,
} as const;

export function ScanComparisonTable({changes}: {changes: ActivityChangeItem[]}) {
  const sections = new Map<string, ActivityChangeItem[]>();
  for (const ch of changes) {
    const name = ch.section || 'FAP';
    sections.set(name, [...(sections.get(name) ?? []), ch]);
  }
  return (
    <div style={{background: '#ffffff', border: '1px solid #e2e8f0', borderRadius: 8, overflowX: 'auto'}}>
      <table
        style={{width: '100%', minWidth: 480, borderCollapse: 'collapse', tableLayout: 'fixed', fontSize: 12}}
      >
        <thead>
          <tr>
            <th style={{...head, width: '30%'}}>Field</th>
            <th style={{...head, width: '35%'}}>System Data</th>
            <th style={{...head, width: '35%'}}>Scan Result</th>
          </tr>
        </thead>
        <tbody>
          {[...sections].map(([section, rows]) => (
            <Fragment key={section}>
              <tr>
                <th colSpan={3} style={{...head, ...cell, color: '#002c5f', background: '#f1f5f9'}}>
                  {section}
                </th>
              </tr>
              {rows.map((ch, i) => {
                const differs = ch.label.endsWith(DIFFERS);
                return (
                  <tr key={i} style={{background: differs ? '#fef2f2' : undefined}}>
                    <td style={{...cell, color: '#334155', fontWeight: 700}}>
                      {differs ? ch.label.slice(0, -DIFFERS.length) : ch.label}
                      {differs && (
                        <span
                          style={{
                            marginLeft: 6,
                            padding: '1px 6px',
                            borderRadius: 4,
                            background: '#fee2e2',
                            color: '#991b1b',
                            fontSize: 10,
                          }}
                        >
                          Differs
                        </span>
                      )}
                    </td>
                    <td style={{...cell, color: '#0f172a'}}>{ch.oldValue || '—'}</td>
                    <td style={{...cell, color: differs ? '#991b1b' : '#0f172a'}}>{ch.newValue || '—'}</td>
                  </tr>
                );
              })}
            </Fragment>
          ))}
        </tbody>
      </table>
    </div>
  );
}
