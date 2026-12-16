/**
 * The drawer of one owner or board member on the Contacts tab of the customer page (REDESIGN.svg, Contacts C2): role, identity, contact,
 * shares and capital, the identity files with View (a centered preview, Contacts C3), and a button to the application the data comes from.
 * Read only: a change is made with an amendment deed in Legal.
 */
import {X} from 'lucide-react';
import {useEffect, useState} from 'react';
import {createPortal} from 'react-dom';
import {
  personAddress,
  personBirth,
  personCanSign,
  personDocsFromDeeds,
  personName,
  npwpDots,
  personValue,
  rupiah,
  sharePct,
  isPassportPerson,
  type PersonDoc,
} from './contact-fields';
import {formatKtpDisplay} from './detail-helpers';
import {ContactDocPreview} from './ContactDocPreview';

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

export function ContactDrawer({
  person,
  deeds,
  master,
  sourceLine,
  appNo,
  onOpenApplication,
  onClose,
}: {
  person: any;
  /** Every deed of the application, newest first: the identity files may sit on an older deed of the same person. */
  deeds: any[];
  master: any;
  /** "from A-022-26-00025 (16 Dec 2026)": the application the owners and board come from. */
  sourceLine: string;
  appNo: string;
  /** Opens that application (on its Stakeholders or Legal tab); left out when the user may not open either. */
  onOpenApplication?: () => void;
  onClose: () => void;
}) {
  const [preview, setPreview] = useState<PersonDoc | null>(null);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !preview) onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose, preview]);

  const name = personName(person);
  const passport = isPassportPerson(person);
  const designation = personValue(person, 'designation', master);
  const position = personValue(person, 'positions', master);
  const canSign = personCanSign(person);
  const pct = sharePct(person);
  const docs = personDocsFromDeeds(person, deeds);
  const first = String(person?.idNumber || '').trim();
  const second = String(person?.idNumberSecondary || '').trim();
  const fullName = [personValue(person, 'title', master), name].filter(Boolean).join(' ');

  return createPortal(
    <>
      <div className="cdv-drawer-scrim" onClick={onClose}>
        <aside className="cdv-drawer" role="dialog" aria-modal="true" aria-label={name} onClick={e => e.stopPropagation()}>
          <header className="cdv-drawer-head">
            <div>
              <h2>{name}</h2>
              <p>{[designation || position, sourceLine].filter(Boolean).join(', ')}</p>
            </div>
            <button type="button" className="cdv-drawer-close" onClick={onClose} aria-label="Close">
              <X size={18} />
            </button>
          </header>

          <div className="cdv-drawer-body">
            <Section
              title="Role"
              rows={[
                {label: 'Stakeholder type', value: personValue(person, 'stakeholderType', master)},
                {label: 'Representative', value: personValue(person, 'representativeType', master)},
                {label: 'Position', value: position},
                {label: 'Designation', value: designation},
                {label: 'Can sign', value: <span className={canSign ? 'cdv-sign-yes' : 'cdv-sign-no'}>{canSign ? 'Yes' : 'No'}</span>},
              ]}
            />
            <Section
              title="Identity"
              rows={[
                {label: 'ID type', value: person?.idType ? (passport ? 'Passport & KITAS' : 'KTP & NPWP') : ''},
                {label: passport ? 'Passport' : 'KTP', value: passport ? first : first ? formatKtpDisplay(first) : ''},
                {label: passport ? 'KITAS' : 'NPWP', value: passport ? second : second ? npwpDots(second) : ''},
                {label: 'Name', value: fullName === '—' ? '' : fullName},
                {label: 'Gender', value: personValue(person, 'gender', master)},
                {label: 'Place, date of birth', value: personBirth(person)},
                {label: 'Marital status', value: personValue(person, 'maritalStatus', master)},
                {label: 'Citizenship', value: personValue(person, 'citizenship', master)},
                {label: 'Occupation', value: personValue(person, 'occupation', master)},
              ]}
            />
            <Section
              title="Contact"
              rows={[
                {label: 'Mobile', value: String(person?.mobilePhone || '').trim()},
                {label: 'Email', value: String(person?.email || '').trim()},
                {label: 'Address', value: personAddress(person, master)},
              ]}
            />
            <Section
              title="Shares & capital"
              rows={[
                {label: 'Shares', value: pct === null ? '' : `${pct}%`},
                {label: 'Deposited capital', value: rupiah(person?.depositedCapital)},
                {label: 'Primary capital', value: rupiah(person?.primaryCapital)},
              ]}
            />

            <section className="cdv-drawer-section">
              <h3>Document</h3>
              {docs.length ? (
                <div className="cdv-drawer-docs">
                  {docs.map(doc => (
                    <div key={doc.key} className="cdv-drawer-doc">
                      <span className={`r1-file-badge ${doc.badge.kind}`}>{doc.badge.label}</span>
                      <div className="cdv-drawer-doc-info">
                        <strong>{doc.fileName}</strong>
                        <span>
                          {doc.docLabel}, uploaded in {appNo}
                        </span>
                      </div>
                      <button type="button" className="cdv-btn-outline" onClick={() => setPreview(doc)}>
                        View
                      </button>
                    </div>
                  ))}
                </div>
              ) : (
                <p className="cdv-drawer-empty">No identity file uploaded for this person.</p>
              )}
            </section>
          </div>

          {onOpenApplication && (
            <footer className="cdv-drawer-foot">
              <button type="button" className="cdv-btn-outline" onClick={onOpenApplication}>
                Open in application
              </button>
            </footer>
          )}
        </aside>
      </div>
      {preview && (
        <ContactDocPreview doc={preview} subtitle={`${preview.docLabel} of ${name}, ${appNo}`} onClose={() => setPreview(null)} />
      )}
    </>,
    document.body,
  );
}
