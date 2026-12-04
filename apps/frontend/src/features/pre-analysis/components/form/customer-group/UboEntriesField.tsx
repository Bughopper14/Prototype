/** The UBOs (ultimate beneficial owners) of the customer, as entries that can be added: each has a name and a date of birth (same layout as the project entries: a panel with an Add button and #1, #2 ... boxes). */
import {Plus, Trash2} from 'lucide-react';
import {usePreAnalysisContext} from '@/features/pre-analysis/components/PreAnalysisContext';
import {INPUT_BASE_WHITE} from '@/features/pre-analysis/components/form/fields/field-styles';
import type {UboItem} from '@/features/pre-analysis/lib/types';
import {normalizeBirthDate} from '@/shared/lib/dates';

const asDate = (raw?: string) => normalizeBirthDate(raw || '') || (/^\d{4}-\d{2}-\d{2}$/.test(String(raw || '').trim()) ? String(raw).trim() : '');
const blank = (): UboItem => ({id: `ubo-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`, name: '', dateOfBirth: ''});
const LABEL = {fontSize: '0.68rem', fontWeight: 700, color: '#64748b', display: 'block', marginBottom: '2px'} as const;

export function UboEntriesField() {
  const {data, updateField, scrollToPreviewElement, reqMark} = usePreAnalysisContext();
  // like the project entries, the form always shows at least one entry
  const stored: UboItem[] = Array.isArray(data.uboInfo) ? data.uboInfo : [];
  const list: UboItem[] = stored.length > 0 ? stored : [blank()];
  const focus = () => scrollToPreviewElement('preana-preview-cell-uboInfo');
  const change = (idx: number, patch: Partial<UboItem>) => updateField('uboInfo', list.map((u, i) => (i === idx ? {...u, ...patch} : u)));
  return (
    <div
      id="preana-form-uboInfo"
      data-field="uboInfo"
      tabIndex={-1}
      style={{background: '#f8fafc', border: '1px solid #e2e8f0', borderRadius: '8px', padding: '14px', display: 'flex', flexDirection: 'column', gap: '12px'}}
    >
      <div style={{display: 'flex', alignItems: 'center', gap: '8px', flexWrap: 'wrap'}}>
        <span style={{fontSize: '0.85rem', fontWeight: 700, color: '#1e3a8a'}}>
          UBO (Ultimate Beneficiary Owner){reqMark('uboInfo')}
        </span>
        <span style={{fontSize: '0.68rem', fontWeight: 700, color: '#475569', background: '#e2e8f0', padding: '2px 8px', borderRadius: '10px'}}>
          {list.length} UBO{list.length > 1 ? 's' : ''}
        </span>
        <button
          type="button"
          onClick={() => updateField('uboInfo', [...list, blank()])}
          title="Add a new UBO"
          style={{display: 'inline-flex', alignItems: 'center', gap: '4px', background: '#2563eb', color: '#ffffff', border: 'none', borderRadius: '5px', padding: '4px 10px', fontSize: '0.72rem', fontWeight: 700, cursor: 'pointer', marginLeft: '4px'}}
        >
          <Plus size={13} />
          <span>Add UBO ({list.length + 1})</span>
        </button>
      </div>

      <div style={{display: 'flex', flexDirection: 'column', gap: '8px'}}>
        {list.map((u, idx) => (
          <div key={u.id || idx} style={{background: '#ffffff', border: '1px solid #e2e8f0', borderRadius: '6px', padding: '8px 10px', display: 'flex', flexDirection: 'column', gap: '6px'}}>
            <div style={{display: 'flex', justifyContent: 'space-between', alignItems: 'center'}}>
              <span style={{fontSize: '0.7rem', fontWeight: 700, color: '#475569'}}>#{idx + 1}</span>
              {list.length > 1 && (
                <button
                  type="button"
                  onClick={() => updateField('uboInfo', list.filter((_, i) => i !== idx))}
                  title="Delete this UBO"
                  style={{background: 'transparent', border: 'none', color: '#ef4444', cursor: 'pointer', padding: '2px 4px', display: 'flex', alignItems: 'center', gap: '3px', fontSize: '0.68rem'}}
                >
                  <Trash2 size={12} />
                  <span>Delete</span>
                </button>
              )}
            </div>
            <div style={{display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '8px'}}>
              <div>
                <label style={LABEL}>Name</label>
                <input type="text" data-field="uboInfo" value={u.name || ''} onChange={e => change(idx, {name: e.target.value})} onFocus={focus} style={INPUT_BASE_WHITE} />
              </div>
              <div>
                <label style={LABEL}>Date of Birth</label>
                <input type="date" data-field="uboInfo" value={asDate(u.dateOfBirth)} onChange={e => change(idx, {dateOfBirth: e.target.value})} onFocus={focus} style={INPUT_BASE_WHITE} />
              </div>
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}
