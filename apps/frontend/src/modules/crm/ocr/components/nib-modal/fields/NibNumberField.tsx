/** NIB number: how many digits it has is a business rule of the NIB field (Master Data), shown under the input. */
import {Check, Copy, Hash} from 'lucide-react';
import {useNibOcrModalContext} from '@/modules/crm/ocr/components/nib-modal/NibOcrModalContext';
import {FieldRuleNote} from '@/shared/ui/FieldRuleNote';
import {NIB_FIELD} from '@liugong/shared';

export function NibNumberField() {
  const {copiedKey, formData, setFormData, copyToClipboard} = useNibOcrModalContext();
  return (
    <div>
      <div
        style={{
          display: 'flex',
          justifyContent: 'space-between',
          alignItems: 'center',
          marginBottom: 4,
        }}
      >
        <label
          style={{
            fontSize: '0.78rem',
            fontWeight: 700,
            color: '#334155',
            display: 'flex',
            flexDirection: 'row',
            alignItems: 'center',
            gap: 5,
          }}
        >
          <Hash size={13} color="#2563eb" /> NIB Number
        </label>
        {formData.nib && (
          <button
            type="button"
            onClick={() => copyToClipboard('nib', formData.nib)}
            style={{
              background: 'none',
              border: 'none',
              cursor: 'pointer',
              fontSize: '0.72rem',
              color: '#2563eb',
              display: 'inline-flex',
              alignItems: 'center',
              gap: 3,
            }}
          >
            {copiedKey === 'nib' ? <Check size={11} /> : <Copy size={11} />}
            {copiedKey === 'nib' ? 'Copied' : 'Copy'}
          </button>
        )}
      </div>
      <input name="nibNumber" aria-label="NIB number" data-field={NIB_FIELD}
        type="text"
        value={formData.nib}
        maxLength={32}
        placeholder=""
        onChange={e => setFormData({...formData, nib: e.target.value.replace(/\D/g, '')})}
        style={{
          width: '100%',
          padding: '7px 10px',
          fontSize: '0.84rem',
          borderRadius: 6,
          border: '1px solid #cbd5e1',
          fontWeight: 700,
          background: formData.nib ? '#f0f7ff' : '#ffffff',
        }}
      />
      <FieldRuleNote code={NIB_FIELD} value={formData.nib} />
    </div>
  );
}
