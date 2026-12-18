/** Full extracted address. */
import {Check, Copy, MapPin} from 'lucide-react';
import {useNibOcrModalContext} from '@/modules/crm/ocr/components/nib-modal/NibOcrModalContext';

export function NibFullAddressField() {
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
          <MapPin size={13} color="#2563eb" /> Company Full Address
        </label>
        {formData.fullAddress && (
          <button
            type="button"
            onClick={() => copyToClipboard('fullAddress', formData.fullAddress)}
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
            {copiedKey === 'fullAddress' ? <Check size={11} /> : <Copy size={11} />}
            {copiedKey === 'fullAddress' ? 'Copied' : 'Copy'}
          </button>
        )}
      </div>
      <textarea name="nibFullAddress" aria-label="Full address"
        rows={2}
        value={formData.fullAddress}
        placeholder=""
        // typed by hand: only the address itself changes, the other boxes are filled by a scan or by hand (user decision)
        onChange={e => {
          setFormData({
            ...formData,
            fullAddress: e.target.value,
          });
        }}
        onBlur={e => {
          const newFull = e.target.value;
          setFormData({...formData, fullAddress: newFull, ...(newFull ? {} : {alamat: ''})});
        }}
        style={{
          width: '100%',
          padding: '7px 10px',
          fontSize: '0.84rem',
          borderRadius: 6,
          border: '1px solid #cbd5e1',
          resize: 'vertical',
          background: formData.fullAddress ? '#f0f7ff' : '#ffffff',
        }}
      />
    </div>
  );
}
