/**
 * The history drawers of the Contacts tab of the customer page: the deeds approved by Legal in every application of the customer (each with
 * its people), and the company contact (PIC) of every application. All of them are listed; the filters narrow the list by deed type and by
 * application. Read only. A person or a PIC opens in the drawer on top.
 */
import {X} from 'lucide-react';
import {useEffect, useState} from 'react';
import {createPortal} from 'react-dom';
import {Select} from '@/shared/ui/Select';
import {formatShortDate} from '@/modules/crm/customers/lib/customer-format';
import {deedNoLabel} from '@/modules/crm/fap/legal/lib/deed-number';
import {OwnershipHistoryTable} from '@/modules/crm/fap/legal/components/stakeholders/OwnershipHistoryTable';
import type {DeedHistoryEntry, HistorySource, PicHistoryEntry} from './contact-history';
import {initialsOf} from './detail-helpers';
import {picNameOf, picPositionOf} from './PicDrawer';

/** "A", "A and B", "A, B and C". */
const appList = (sources: HistorySource[]) => {
  const nos = sources.map(s => s.appNo);
  return nos.length < 2 ? nos.join('') : `${nos.slice(0, -1).join(', ')} and ${nos[nos.length - 1]}`;
};

/** The application numbers behind a list of entries, newest application first. */
const appOptions = (entries: {sources: HistorySource[]}[]) => {
  const seen = new Set<string>();
  const out: {value: string; label: string}[] = [{value: '', label: 'All applications'}];
  for (const e of entries) for (const s of e.sources) if (!seen.has(s.app.id)) { seen.add(s.app.id); out.push({value: s.app.id, label: s.appNo}); }
  return out;
};

function Frame({title, subtitle, covered, onClose, children}: {title: string; subtitle: string; covered: boolean; onClose: () => void; children: React.ReactNode}) {
  useEffect(() => {
    // the drawer on top takes the Esc key first, and an open dropdown list takes it before the drawer
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !covered && !document.querySelector('[role="listbox"]')) onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose, covered]);
  return createPortal(
    <div className="cdv-drawer-scrim" onClick={onClose}>
      <aside className="cdv-drawer cdv-drawer-wide" role="dialog" aria-modal="true" aria-label={title} onClick={e => e.stopPropagation()}>
        <header className="cdv-drawer-head">
          <div>
            <h2>{title}</h2>
            <p>{subtitle}</p>
          </div>
          <button type="button" className="cdv-drawer-close" onClick={onClose} aria-label="Close">
            <X size={18} />
          </button>
        </header>
        <div className="cdv-drawer-body">{children}</div>
      </aside>
    </div>,
    document.body,
  );
}

function Filters({shown, total, children}: {shown: number; total: number; children: React.ReactNode}) {
  return (
    <div className="cdv-history-filters">
      {children}
      <span className="cdv-history-count">
        {shown === total ? `${total} ${total === 1 ? 'entry' : 'entries'}` : `${shown} of ${total}`}
      </span>
    </div>
  );
}

export function OwnersHistoryDrawer({
  entries,
  master,
  covered,
  onSelectPerson,
  onOpenApplication,
  onClose,
}: {
  entries: DeedHistoryEntry[];
  master: any;
  /** True while the drawer of a person is open on top. */
  covered: boolean;
  onSelectPerson: (person: any, source: HistorySource) => void;
  /** Opens that application on its Stakeholders or Legal tab; left out when the user may not open either. */
  onOpenApplication?: (source: HistorySource) => void;
  onClose: () => void;
}) {
  const [type, setType] = useState('');
  const [appId, setAppId] = useState('');
  const shown = entries.filter(e => (!type || e.deed.type === type) && (!appId || e.sources.some(s => s.app.id === appId)));
  return (
    <Frame title="Owners & board history" subtitle="Deeds approved by Legal in every application of this customer, newest first." covered={covered} onClose={onClose}>
      <Filters shown={shown.length} total={entries.length}>
        <div className="cdv-history-select">
          <Select
            aria-label="Deed type"
            value={type}
            onChange={setType}
            options={[
              {value: '', label: 'All deed types'},
              {value: 'amendment', label: 'Amendment'},
              {value: 'establishment', label: 'Establishment'},
            ]}
          />
        </div>
        <div className="cdv-history-select">
          <Select aria-label="Application" value={appId} onChange={setAppId} options={appOptions(entries)} />
        </div>
      </Filters>
      {shown.length === 0 && <p className="cdv-drawer-empty">No deed matches this filter.</p>}
      {shown.map(entry => {
        const {deed} = entry;
        const title = `${deed.type === 'establishment' ? 'Establishment' : 'Amendment'} ${deedNoLabel(deed.deedNumber || '—')}`;
        const n = entry.people.length;
        // with an application chosen, "Open in application" goes to that one
        const source = entry.sources.find(s => s.app.id === appId) ?? entry.sources[0];
        return (
          <section key={entry.key} className="cdv-history-item">
            <div className="cdv-history-row">
              <div>
                <div className="cdv-history-title">
                  {title}
                  {entry.isCurrent && <span className="cdv-history-current">Current</span>}
                </div>
                <div className="cdv-history-sub">
                  {deed.deedDate ? formatShortDate(deed.deedDate) : 'Date not filled in'}, from {appList(entry.sources)}, {n} {n === 1 ? 'person' : 'people'}
                </div>
              </div>
              {onOpenApplication && (
                <button type="button" className="cdv-btn-outline" onClick={() => onOpenApplication(source)}>
                  Open in application
                </button>
              )}
            </div>
            <div className="cdv-history-detail">
              <OwnershipHistoryTable rows={entry.people} deed={deed} prevDeed={entry.prevDeed} master={master} onSelectPerson={person => onSelectPerson(person, source)} />
            </div>
          </section>
        );
      })}
    </Frame>
  );
}

export function PicHistoryDrawer({
  entries,
  master,
  covered,
  onSelect,
  onOpenApplication,
  onClose,
}: {
  entries: PicHistoryEntry[];
  master: any;
  /** True while the drawer of a PIC is open on top. */
  covered: boolean;
  onSelect: (entry: PicHistoryEntry, source: HistorySource) => void;
  /** Opens the FAP form of that application; left out when the user may not open it. */
  onOpenApplication?: (source: HistorySource) => void;
  onClose: () => void;
}) {
  const [appId, setAppId] = useState('');
  const shown = entries.filter(e => !appId || e.sources.some(s => s.app.id === appId));
  return (
    <Frame title="Company contact (PIC) history" subtitle="The PIC on the FAP form of every application of this customer, newest first." covered={covered} onClose={onClose}>
      <Filters shown={shown.length} total={entries.length}>
        <div className="cdv-history-select">
          <Select aria-label="Application" value={appId} onChange={setAppId} options={appOptions(entries)} />
        </div>
      </Filters>
      {shown.length === 0 ? (
        <p className="cdv-drawer-empty">No contact matches this filter.</p>
      ) : (
        <div className="cust-table-wrap">
          <table className="cdv-owners-table cdv-history-pic-table">
            <thead>
              <tr>
                <th>Name</th>
                <th>Phone</th>
                <th>Email</th>
                <th>Application</th>
                <th aria-label="Open" />
              </tr>
            </thead>
            <tbody>
              {shown.map(entry => {
                const position = picPositionOf(entry.pic, master);
                const name = picNameOf(entry.pic);
                const hasName = !!String(entry.pic?.picName ?? '').trim();
                const source = entry.sources.find(s => s.app.id === appId) ?? entry.sources[0];
                return (
                  <tr key={entry.key} className="cdv-owner-row" onClick={() => onSelect(entry, source)}>
                    <td>
                      <div className="cdv-owner-name-cell">
                        <span className="cdv-owner-avatar">{hasName ? initialsOf(name) : '?'}</span>
                        <div>
                          <div className={hasName ? 'cdv-owner-name' : 'cdv-owner-name cdv-owner-sub'}>{name}</div>
                          <div className="cdv-owner-sub">{position || 'Primary Contact (PIC)'}</div>
                          {entry.isCurrent && <span className="cdv-history-current">Current</span>}
                        </div>
                      </div>
                    </td>
                    <td className="cust-mono">{entry.pic.phone || '—'}</td>
                    <td>{entry.pic.email || '—'}</td>
                    <td className="cdv-history-pic-apps">
                      {entry.sources.map(s => (
                        <div key={s.app.id}>{s.appNo}</div>
                      ))}
                      {onOpenApplication && (
                        <button
                          type="button"
                          className="cdv-link-btn"
                          onClick={e => {
                            e.stopPropagation();
                            onOpenApplication(source);
                          }}
                        >
                          Open in application ›
                        </button>
                      )}
                    </td>
                    <td className="cdv-owner-open">
                      <button
                        type="button"
                        className="cdv-btn-outline"
                        onClick={e => {
                          e.stopPropagation();
                          onSelect(entry, source);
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
      )}
    </Frame>
  );
}
