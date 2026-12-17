import {label} from '@liugong/shared';
import {useState} from 'react';
import {appDisplayNo, initialsOf} from './detail-helpers';
import {formatShortDate} from '@/modules/crm/customers/lib/customer-format';
import {deedNoLabel} from '@/modules/crm/fap/legal/lib/deed-number';
import {personCanSign, personIds, personKindLine, personName, personValue, rupiah, sharePct} from './contact-fields';
import {ContactDrawer} from './ContactDrawer';
import {PicDrawer} from './PicDrawer';
import {OwnersHistoryDrawer, PicHistoryDrawer} from './ContactHistoryDrawer';
import {PicTable} from './PicTable';
import {historyCount, type DeedHistoryEntry, type HistorySource, type PicHistoryEntry} from './contact-history';

/** The Contacts tab of the customer page: the owners and board from the latest deed (a row opens the person's drawer), and the company contact (PIC) of the FAP form of the newest application that has one (the row opens the contact's drawer). */
export function ContactsTab({
  master,
  ownersAndBoard,
  companyContacts,
  ownersHistory,
  picHistory,
  loadingDocs,
  canOpenStakeholders,
  canOpenLegal,
  canOpenFapForm,
  onOpenApplication,
}: {
  master: any;
  ownersAndBoard: any;
  companyContacts: {pic: any; app: any; appNo: string; appDate: any}[];
  ownersHistory: DeedHistoryEntry[];
  picHistory: PicHistoryEntry[];
  loadingDocs: boolean;
  canOpenStakeholders: boolean;
  canOpenLegal: boolean;
  canOpenFapForm: boolean;
  onOpenApplication: (id: string, tab?: number) => void;
}) {
  // the person with the application the data comes from: the card's own, or one of an older application opened from the history
  const [openPerson, setOpenPerson] = useState<{person: any; source: HistorySource} | null>(null);
  const [history, setHistory] = useState<'owners' | 'pic' | null>(null);
  const [openContact, setOpenContact] = useState<any>(null);
  const app = ownersAndBoard.app;
  const appNo = app ? appDisplayNo(app, ownersAndBoard.detail) : '';
  const appDate = app ? app.application_date || app.created_at || app.createdAt : null;
  const sourceLine = appNo ? `from ${appNo}${appDate ? ` (${formatShortDate(appDate)})` : ''}` : '';
  // the application on its Stakeholders tab, or Legal when only that may be opened
  const openTab = canOpenStakeholders ? 1 : canOpenLegal ? 5 : undefined;
  const openApp = app ? () => onOpenApplication(app.application_number || app.id, openTab) : undefined;
  const people: any[] = ownersAndBoard.stakeholders;
  const cardSource: HistorySource = {app, appNo, appDate, detail: ownersAndBoard.detail};
  const selectPerson = (person: any) => setOpenPerson({person, source: cardSource});
  // 2 or more records behind a card: the first is the card itself
  const showOwnersHistory = historyCount(ownersHistory) > 1;
  const showPicHistory = historyCount(picHistory) > 1;
  const openPicApp = (c: {app: any}) => onOpenApplication(c.app.application_number || c.app.id, 0);

  return (
      <div className="cdv-contacts-stack">
        {/* Card 1: Owners & board */}
        <div className="cdv-card cdv-contacts-card">
          <div className="cdv-contacts-head">
            <div>
              <h3 className="cdv-card-title">
                Owners &amp; board
                {people.length > 0 && (
                  <span className="cdv-count-pill">
                    {people.length} {people.length === 1 ? 'person' : 'people'}
                  </span>
                )}
              </h3>
              <p className="cdv-contacts-sub">
                {ownersAndBoard.deed
                  ? `From the Stakeholders tab of application ${appNo}${appDate ? ` (${formatShortDate(appDate)})` : ''}: the people on the ${
                      ownersAndBoard.deed.type === 'amendment' ? 'amendment' : 'establishment'
                    } deed${ownersAndBoard.deed.deedNumber ? ` ${deedNoLabel(ownersAndBoard.deed.deedNumber)}` : ''}${
                      ownersAndBoard.deed.deedDate ? ` of ${formatShortDate(ownersAndBoard.deed.deedDate)}` : ''
                    }${ownersAndBoard.isApprovedByLegal ? ', the latest deed approved by Legal' : ''}.`
                  : 'From the Stakeholders tab of each application.'}
              </p>
            </div>
            <div className="cdv-contacts-actions">
              {showOwnersHistory && (
                <button type="button" className="cdv-link-btn" onClick={() => setHistory('owners')}>
                  View history
                </button>
              )}
              {openApp && (
                <button type="button" className="cdv-link-btn" onClick={openApp}>
                  Open in application ›
                </button>
              )}
            </div>
          </div>

          {people.length > 0 ? (
            <div className="cust-table-wrap">
              <table className="cdv-owners-table">
                <thead>
                  <tr>
                    <th>Name</th>
                    <th>Position</th>
                    <th>Can sign</th>
                    <th>ID</th>
                    <th>Shares</th>
                    <th>Capital</th>
                    <th aria-label="Open" />
                  </tr>
                </thead>
                <tbody>
                  {people.map((s: any, idx: number) => {
                    const fullName = personName(s);
                    const designation = personValue(s, 'designation', master);
                    const position = personValue(s, 'positions', master);
                    const canSign = personCanSign(s);
                    const pct = sharePct(s);
                    const deposited = rupiah(s.depositedCapital);
                    const primary = rupiah(s.primaryCapital);
                    return (
                      <tr key={s.id || idx} className="cdv-owner-row" onClick={() => selectPerson(s)}>
                        <td>
                          <div className="cdv-owner-name-cell">
                            <span className="cdv-owner-avatar">{initialsOf(fullName)}</span>
                            <div>
                              <div className="cdv-owner-name">{fullName}</div>
                              <div className="cdv-owner-sub">{personKindLine(s, master)}</div>
                            </div>
                          </div>
                        </td>
                        <td>
                          <div>{designation || position || (s.positions ? label(s.positions) : '—')}</div>
                          {designation && position && <div className="cdv-owner-sub">{position}</div>}
                        </td>
                        <td>
                          <span className={canSign ? 'cdv-sign-yes' : 'cdv-sign-no'}>{canSign ? 'Yes' : 'No'}</span>
                        </td>
                        <td className="cust-mono">
                          {personIds(s).length
                            ? personIds(s).map((id, i) => (
                                <div key={id.label} className={i ? 'cdv-owner-sub' : undefined}>
                                  {id.label} {id.value}
                                </div>
                              ))
                            : '—'}
                        </td>
                        <td className="cdv-shares-td">
                          <div className="cdv-shares-cell">
                            <span className="cdv-shares-pct">{pct === null ? '0%' : `${pct}%`}</span>
                          </div>
                        </td>
                        <td>
                          <div>{deposited || primary || '—'}</div>
                          {(deposited || primary) && <div className="cdv-owner-sub">{deposited ? 'Deposited capital' : 'Primary capital'}</div>}
                        </td>
                        <td className="cdv-owner-open">
                          <button
                            type="button"
                            className="cdv-btn-outline"
                            onClick={e => {
                              e.stopPropagation();
                              selectPerson(s);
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
          ) : (
            <div className="cdv-empty-inline" style={{padding: '18px 24px'}}>
              {loadingDocs ? 'Loading stakeholders...' : 'No owners or board members recorded yet.'}
            </div>
          )}
        </div>

        {/* Card 2: Company contact (PIC) */}
        <div className="cdv-card cdv-contacts-card">
          <div className="cdv-contacts-head cdv-contacts-head-bordered">
            <div>
              <h3 className="cdv-card-title">
                Company contact (PIC)
              </h3>
              <p className="cdv-contacts-sub">
                From the Primary Contact / Person in Charge (PIC) section of the FAP form of {companyContacts[0] ? `application ${companyContacts[0].appNo}` : 'the latest application that has one'}. Who LiuGong talks to day to day.
              </p>
            </div>
            <div className="cdv-contacts-actions">
              {showPicHistory && (
                <button type="button" className="cdv-link-btn" onClick={() => setHistory('pic')}>
                  View history
                </button>
              )}
              {canOpenFapForm && companyContacts[0] && (
                <button type="button" className="cdv-link-btn" onClick={() => openPicApp(companyContacts[0])}>
                  Open in application ›
                </button>
              )}
            </div>
          </div>

          {companyContacts.length > 0 ? (
            <PicTable contacts={companyContacts} master={master} onOpen={setOpenContact} />
          ) : (
            <div className="cdv-empty-inline" style={{padding: '18px 24px'}}>
              {loadingDocs ? 'Loading contact...' : 'No company contact (PIC) recorded yet.'}
            </div>
          )}
        </div>

        {history === 'owners' && (
          <OwnersHistoryDrawer
            entries={ownersHistory}
            master={master}
            covered={!!openPerson}
            onSelectPerson={(person, source) => setOpenPerson({person, source})}
            onOpenApplication={openTab ? source => onOpenApplication(source.app.application_number || source.app.id, openTab) : undefined}
            onClose={() => setHistory(null)}
          />
        )}
        {history === 'pic' && (
          <PicHistoryDrawer
            entries={picHistory}
            master={master}
            covered={!!openContact}
            onSelect={(entry, source) => setOpenContact({pic: entry.pic, app: source.app, appNo: source.appNo, appDate: source.appDate})}
            onOpenApplication={canOpenFapForm ? openPicApp : undefined}
            onClose={() => setHistory(null)}
          />
        )}

        {openContact && (
          <PicDrawer
            contact={openContact}
            master={master}
            onOpenApplication={
              canOpenFapForm
                ? () => onOpenApplication(openContact.app.application_number || openContact.app.id, 0)
                : undefined
            }
            onClose={() => setOpenContact(null)}
          />
        )}

        {openPerson && (
          <ContactDrawer
            person={openPerson.person}
            deeds={[...(openPerson.source.detail?.legal?.deeds || [])].sort((x, y) => String(y.deedDate || '').localeCompare(String(x.deedDate || '')))}
            master={master}
            sourceLine={`from ${openPerson.source.appNo}${openPerson.source.appDate ? ` (${formatShortDate(openPerson.source.appDate)})` : ''}`}
            appNo={openPerson.source.appNo}
            onOpenApplication={
              openTab
                ? () => onOpenApplication(openPerson.source.app.application_number || openPerson.source.app.id, openTab)
                : undefined
            }
            onClose={() => setOpenPerson(null)}
          />
        )}
      </div>
  );
}
