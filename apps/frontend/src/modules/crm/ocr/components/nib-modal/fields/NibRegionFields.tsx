/** Province, city, district, village, postal code, RT and RW (how long RT and RW may be is a business rule of the company address fields). */
import {useNibOcrModalContext} from '@/modules/crm/ocr/components/nib-modal/NibOcrModalContext';
import {MasterSelect, resetMasterChildren, resolveWilayahUpwards, useMasterData} from '@/shared/master-data';
import {FieldRuleNote} from '@/shared/ui/FieldRuleNote';

const RT_FIELD = 'FAP-FORM.REGISTRATION-OFFICE-COMPANY-DOMICILE.RT';
const RW_FIELD = 'FAP-FORM.REGISTRATION-OFFICE-COMPANY-DOMICILE.RW';

const REGION_FIELDS = [
  {key: 'province', dataField: 'nibProvince', label: 'Province', ariaLabel: 'Province'},
  {key: 'city', dataField: 'nibCity', label: 'City / Regency', ariaLabel: 'City or regency'},
  {key: 'district', dataField: 'nibDistrict', label: 'District', ariaLabel: 'District'},
  {key: 'village', dataField: 'nibVillage', label: 'Village / Sub-district', ariaLabel: 'Village or sub-district'},
  {key: 'postalCode', dataField: 'nibPostalCode', label: 'Postal / Zip Code', ariaLabel: 'Postal code'},
] as const;

const REGION_KEYS = REGION_FIELDS.map(f => f.key);

export function NibRegionFields() {
  const {formData, setFormData} = useNibOcrModalContext();
  const master = useMasterData();

  const updateRegion = (key: (typeof REGION_KEYS)[number], val: string) => {
    const changed = {...formData, [key]: val};
    let next = resetMasterChildren(key, changed, REGION_KEYS);
    if (key === 'village') {
      next.postalCode = master.village.find(x => x.value === val)?.zipCode || '';
    }
    if (key === 'district' || key === 'village' || key === 'postalCode') {
      next = resolveWilayahUpwards(next, master);
    }
    setFormData(next);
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
        {REGION_FIELDS.map(field => (
          <div key={field.key} style={{minWidth: 0}}>
            <label
              style={{
                fontSize: '0.76rem',
                fontWeight: 700,
                color: '#334155',
                display: 'block',
                marginBottom: 4,
              }}
            >
              {field.label}
            </label>
            <MasterSelect
              fieldKey={field.key}
              dataField={field.dataField}
              ariaLabel={field.ariaLabel}
              value={String(formData[field.key] || '')}
              record={formData}
              disabled={false}
              onChange={val => updateRegion(field.key, val)}
            />
          </div>
        ))}

        <div>
          <label
            style={{
              fontSize: '0.76rem',
              fontWeight: 700,
              color: '#334155',
              display: 'block',
              marginBottom: 4,
            }}
          >
            RT / RW
          </label>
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
