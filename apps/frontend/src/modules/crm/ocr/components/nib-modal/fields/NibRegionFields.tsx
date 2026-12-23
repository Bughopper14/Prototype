/** Province, city, district, village and postal code as master dropdowns, RT and RW as text (how long RT and RW may be is a business rule of the company address fields). */
import {useNibOcrModalContext} from '@/modules/crm/ocr/components/nib-modal/NibOcrModalContext';
import {regionNames} from '@/shared/lib/address-wilayah';
import {detectedRegionHint, MasterSelect, resolveMasterItem, resolveWilayahUpwards} from '@/shared/master-data';
import {FieldRuleNote} from '@/shared/ui/FieldRuleNote';
import {applyFieldValue} from '@/shared/ui/fields/field-rules';
import type {Field} from '@liugong/shared';
import {useMemo} from 'react';

const RT_FIELD = 'FAP-FORM.REGISTRATION-OFFICE-COMPANY-DOMICILE.RT';
const RW_FIELD = 'FAP-FORM.REGISTRATION-OFFICE-COMPANY-DOMICILE.RW';

/** The region dropdowns, top to bottom; a pick clears the levels below it and fills the ones above, as in the application form. */
const REGIONS = [
  ['province', 'Province'],
  ['city', 'City / Regency'],
  ['district', 'District'],
  ['village', 'Village / Sub-district'],
  ['postalCode', 'Postal / Zip Code'],
] as const;
const REGION_FIELDS = REGIONS.map(([key]) => ({key}) as Field);
const labelStyle = {fontSize: '0.76rem', fontWeight: 700, color: '#334155', display: 'block', marginBottom: 4} as const;

export function NibRegionFields() {
  const {formData, setFormData, detectedRegions, setDetectedRegions, master} = useNibOcrModalContext();
  const {province, city, district, village, postalCode} = formData;
  // the dialog keeps names (what the scan read); the dropdowns take the master ids those names resolve to
  const record = useMemo(
    () => resolveWilayahUpwards({province, city, cityRegency: city, district, village, postalCode}, master),
    [province, city, district, village, postalCode, master],
  );
  const pick = (key: string, v: string) => {
    const nextRecord = applyFieldValue({f: {key} as Field, fields: REGION_FIELDS, value: record, raw: v, master});
    const next = regionNames(nextRecord, master);
    setFormData({
      ...formData,
      ...Object.fromEntries(REGIONS.map(([k]) => [k, String(next[k] ?? '')])),
    });
    setDetectedRegions(prev => {
      const stale = REGIONS.map(([k]) => k).filter(
        k => prev[k] !== undefined && String(nextRecord[k] || '') !== String(record[k] || ''),
      );
      if (!stale.length) return prev;
      const rest = {...prev};
      for (const k of stale) delete rest[k];
      return rest;
    });
  };
  return (
    <div
      style={{
        background: '#f8fafc',
        border: '1px solid #e2e8f0',
        borderRadius: 8,
        padding: '14px 16px',
        display: 'flex',
        flexDirection: 'column',
        gap: 12,
      }}
    >
      <span
        style={{
          fontSize: '0.76rem',
          fontWeight: 700,
          color: '#002060',
          textTransform: 'uppercase',
          letterSpacing: '0.04em',
        }}
      >
        Administrative Regions
      </span>

      <div style={{display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 12}}>
        {REGIONS.map(([key, label]) => {
          const selectedName = resolveMasterItem(master, key, String(record[key] || ''), true)?.name;
          const hint = detectedRegionHint(detectedRegions[key], selectedName);
          return (
            <div key={key} style={{minWidth: 0}}>
              <label style={labelStyle}>{label}</label>
              <MasterSelect
                fieldKey={key}
                dataField={`nib-${key}`}
                ariaLabel={label}
                value={String(record[key] || '')}
                record={record}
                disabled={false}
                onChange={v => pick(key, v)}
              />
              {hint && <div className="muted" style={{marginTop: 4}}>{hint}</div>}
            </div>
          );
        })}

        <div style={{minWidth: 0}}>
          <label style={labelStyle}>RT / RW</label>
          <div style={{display: 'flex', gap: 6, alignItems: 'center'}}>
            <input name="nibRt" aria-label="RT" data-field={RT_FIELD}
              type="text"
              value={formData.rt}
              maxLength={5}
              placeholder=""
              onChange={e => setFormData({...formData, rt: e.target.value.replace(/\D/g, '')})}
              style={{
                width: '50%',
                padding: '6px 10px',
                fontSize: '0.82rem',
                borderRadius: 6,
                border: '1px solid #cbd5e1',
                background: formData.rt ? '#f0f7ff' : '#ffffff',
              }}
            />
            <span style={{color: '#94a3b8'}}>/</span>
            <input name="nibRw" aria-label="RW" data-field={RW_FIELD}
              type="text"
              value={formData.rw}
              maxLength={5}
              placeholder=""
              onChange={e => setFormData({...formData, rw: e.target.value.replace(/\D/g, '')})}
              style={{
                width: '50%',
                padding: '6px 10px',
                fontSize: '0.82rem',
                borderRadius: 6,
                border: '1px solid #cbd5e1',
                background: formData.rw ? '#f0f7ff' : '#ffffff',
              }}
            />
          </div>
          <FieldRuleNote code={RT_FIELD} value={formData.rt} />
          <FieldRuleNote code={RW_FIELD} value={formData.rw} />
        </div>
      </div>
    </div>
  );
}
