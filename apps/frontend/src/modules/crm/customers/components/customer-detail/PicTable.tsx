/** The table of company contacts (PIC) on the Contacts tab of the customer page: one row each; a row or View opens the contact's drawer. */
import {formatShortDate} from '@/modules/crm/customers/lib/customer-format';
import {initialsOf} from './detail-helpers';
import type {PicOfApplication} from './contact-history';
import {picNameOf, picPlaceOf, picPositionOf} from './PicDrawer';

export function PicTable({contacts, master, onOpen}: {contacts: PicOfApplication[]; master: any; onOpen: (c: PicOfApplication) => void}) {
  return (
    <div className="cust-table-wrap">
      <table className="cdv-owners-table">
        <thead>
          <tr>
            <th>Name</th>
            <th>Phone</th>
            <th>Email</th>
            <th>City</th>
            <th>Application</th>
            <th aria-label="Open" />
          </tr>
        </thead>
        <tbody>
          {contacts.map(c => {
            const name = picNameOf(c.pic);
            const hasName = !!String(c.pic?.picName ?? '').trim();
            const position = picPositionOf(c.pic, master);
            return (
              <tr key={c.app.id} className="cdv-owner-row" onClick={() => onOpen(c)}>
                <td>
                  <div className="cdv-owner-name-cell">
                    <span className="cdv-owner-avatar">{hasName ? initialsOf(name) : '?'}</span>
                    <div>
                      <div className={hasName ? 'cdv-owner-name' : 'cdv-owner-name cdv-owner-sub'}>{name}</div>
                      <div className="cdv-owner-sub">{position || 'Primary Contact (PIC)'}</div>
                    </div>
                  </div>
                </td>
                <td className="cust-mono">{c.pic.phone || '—'}</td>
                <td>{c.pic.email || '—'}</td>
                <td>{picPlaceOf(c.pic, master) || '—'}</td>
                <td>
                  <div>{c.appNo}</div>
                  {c.appDate && <div className="cdv-owner-sub">{formatShortDate(c.appDate)}</div>}
                </td>
                <td className="cdv-owner-open">
                  <button
                    type="button"
                    className="cdv-btn-outline"
                    onClick={e => {
                      e.stopPropagation();
                      onOpen(c);
                    }}
                  >
                    View
                  </button>
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}
