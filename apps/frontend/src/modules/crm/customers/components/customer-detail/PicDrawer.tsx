/**
 * The drawer of one company contact (PIC) on the Contacts tab of the customer page: the PIC of the FAP form of one application, with the
 * address as names and the application it comes from. Same look as ContactDrawer. Read only: the PIC is changed on the FAP form.
 */
import {label} from '@liugong/shared';
import {masterDisplayValue} from '@/shared/master-data';
import {X} from 'lucide-react';
import {useEffect} from 'react';
import {createPortal} from 'react-dom';
import {formatShortDate} from '@/modules/crm/customers/lib/customer-format';

type Row = {label: string; value: React.ReactNode};

function Section({title, rows}: {title: string; rows: Row[]}) {
  return (
    <section className="cdv-drawer-section">
      <h3>{title}</h3>
      <dl>
        {rows.map(r => (
          <div key={r.label} className="cdv-drawer-row">
            <dt>{r.label}</dt>
            <dd>{r.value === '' || r.value === null || r.value === undefined ? '—' : r.value}</dd>
          </div>
        ))}
      </dl>
    </section>
  );
}

export const NO_PIC_NAME = 'Name not filled in';

const text = (v: unknown) => String(v ?? '').trim();
/** The name shown for a PIC; a PIC that has other fields filled but no name still shows. */
export const picNameOf = (pic: any) => text(pic?.picName) || NO_PIC_NAME;
/** The master name of one location or position value ('' when empty; the value itself when the master has no such entry). */
export function picMasterName(master: any, key: string, value: unknown): string {
  const raw = text(value);
  return raw ? masterDisplayValue(master, key, raw) : '';
}
export const picPositionOf = (pic: any, master: any) => {
  const raw = text(pic?.position);
  return raw ? picMasterName(master, 'position', raw) || label(raw) : '';
};
/** "Jakarta Selatan, DKI Jakarta": the line shown in the table. */
export const picPlaceOf = (pic: any, master: any) =>
  [picMasterName(master, 'city', pic?.city), picMasterName(master, 'province', pic?.province)].filter(Boolean).join(', ');

export function PicDrawer({
  contact,
  master,
  onOpenApplication,
  onClose,
}: {
  contact: {pic: any; appNo: string; appDate: any};
  master: any;
  /** Opens the FAP form of that application; left out when the user may not open it. */
  onOpenApplication?: () => void;
  onClose: () => void;
}) {
  const {pic, appNo, appDate} = contact;
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);

  const name = picNameOf(pic);
  const position = picPositionOf(pic, master);
  const source = `from the FAP form of ${appNo}${appDate ? ` (${formatShortDate(appDate)})` : ''}`;
  const rtRw = text(pic?.rt) || text(pic?.rw) ? `${text(pic?.rt) || '-'}/${text(pic?.rw) || '-'}` : '';

  return createPortal(
    <div className="cdv-drawer-scrim" onClick={onClose}>
      <aside className="cdv-drawer" role="dialog" aria-modal="true" aria-label={name} onClick={e => e.stopPropagation()}>
        <header className="cdv-drawer-head">
          <div>
            <h2>{name}</h2>
            <p>{[position, source].filter(Boolean).join(', ')}</p>
          </div>
          <button type="button" className="cdv-drawer-close" onClick={onClose} aria-label="Close">
            <X size={18} />
          </button>
        </header>
        <div className="cdv-drawer-body">
          <Section
            title="Contact"
            rows={[
              {label: 'Name', value: text(pic?.picName)},
              {label: 'Position', value: position},
              {label: 'Phone', value: text(pic?.phone)},
              {label: 'Email', value: text(pic?.email)},
            ]}
          />
          <Section
            title="Address"
            rows={[
              {label: 'Address', value: text(pic?.currentAddress)},
              {label: 'RT/RW', value: rtRw},
              {label: 'Village', value: picMasterName(master, 'village', pic?.village)},
              {label: 'District', value: picMasterName(master, 'district', pic?.district)},
              {label: 'City', value: picMasterName(master, 'city', pic?.city)},
              {label: 'Province', value: picMasterName(master, 'province', pic?.province)},
              {label: 'Postal code', value: text(pic?.postalCode)},
              {label: 'Country', value: picMasterName(master, 'country', pic?.country)},
            ]}
          />
          <Section
            title="Source"
            rows={[
              {label: 'Application', value: appNo},
              {label: 'Application date', value: appDate ? formatShortDate(appDate) : ''},
              {label: 'Form section', value: 'FAP form, Primary Contact / Person in Charge (PIC)'},
            ]}
          />
        </div>
        {onOpenApplication && (
          <footer className="cdv-drawer-foot">
            <button type="button" className="cdv-btn-outline" onClick={onOpenApplication}>
              Open in application
            </button>
          </footer>
        )}
      </aside>
    </div>,
    document.body,
  );
}
