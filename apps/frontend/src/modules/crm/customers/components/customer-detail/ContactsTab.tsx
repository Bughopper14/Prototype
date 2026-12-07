import {label} from '@liugong/shared';
import {formatKtpDisplay, initialsOf} from './detail-helpers';
import {formatShortDate} from '@/modules/crm/customers/lib/customer-format';
import {deedNoLabel} from '@/modules/crm/fap/legal/lib/deed-number';

/** The Contacts tab of the customer page: the owners and board from the latest deed, and the company contact (PIC). */
export function ContactsTab({
  ownersAndBoard,
  primaryContactInfo,
  loadingDocs,
  canOpenStakeholders,
  canOpenLegal,
  onOpenApplication,
}: {
  ownersAndBoard: any;
  primaryContactInfo: any;
  loadingDocs: boolean;
  canOpenStakeholders: boolean;
  canOpenLegal: boolean;
  onOpenApplication: (id: string, tab?: number) => void;
}) {
  return (
      <div className="cdv-contacts-stack">
        {/* Card 1: Owners & board */}
        <div className="cdv-card cdv-contacts-card">
          <div className="cdv-contacts-head">
            <div>
              <h3 className="cdv-card-title">Owners &amp; board</h3>
              <p className="cdv-contacts-sub">
                {ownersAndBoard.deed
                  ? `From ${ownersAndBoard.deed.type === 'amendment' ? 'Amendment' : 'Establishment'} deed${
                      ownersAndBoard.deed.deedNumber ? ` ${deedNoLabel(ownersAndBoard.deed.deedNumber)}` : ''
                    }${
                      ownersAndBoard.deed.deedDate ? ` (${formatShortDate(ownersAndBoard.deed.deedDate)})` : ''
                    }${
                      ownersAndBoard.isApprovedByLegal ? ', the latest deed approved by Legal' : ''
                    }. Same data as the Stakeholders tab of each application.`
                  : 'Same data as the Stakeholders tab of each application.'}
              </p>
            </div>
            {ownersAndBoard.app && (
              <button
                type="button"
                className="cdv-link-btn"
                onClick={() =>
                  onOpenApplication(
                    ownersAndBoard.app.application_number || ownersAndBoard.app.id,
                    canOpenStakeholders ? 1 : canOpenLegal ? 5 : undefined,
                  )
                }
              >
                Open in application ›
              </button>
            )}
          </div>

          {ownersAndBoard.stakeholders.length > 0 ? (
            <div className="cust-table-wrap">
              <table className="cdv-owners-table">
                <thead>
                  <tr>
                    <th>Name</th>
                    <th>Position</th>
                    <th>Can sign</th>
                    <th>ID (KTP)</th>
                    <th>Shares</th>
                  </tr>
                </thead>
                <tbody>
                  {ownersAndBoard.stakeholders.map((s: any, idx: number) => {
                    const fullName =
                      [s.firstName, s.middleName, s.lastName].filter(Boolean).join(' ') || s.name || '—';
                    const posRaw = s.positions || s.designation || s.stakeholderType || '';
                    const posLabel = posRaw ? label(posRaw) : '—';
                    const canSign =
                      String(s.signatory || '').toUpperCase() === 'YES' ||
                      s.signatory === true ||
                      String(s.representativeType || '').toUpperCase().includes('SIGN');
                    const sharePct =
                      s.sharePercentage !== null && s.sharePercentage !== undefined
                        ? Number(s.sharePercentage)
                        : null;
                    const safePct = sharePct !== null && !isNaN(sharePct) ? Math.max(0, Math.min(100, sharePct)) : 0;

                    return (
                      <tr key={s.id || idx}>
                        <td>
                          <div className="cdv-owner-name-cell">
                            <span className="cdv-owner-avatar">{initialsOf(fullName)}</span>
                            <span className="cdv-owner-name">{fullName}</span>
                          </div>
                        </td>
                        <td>{posLabel}</td>
                        <td>
                          <span className={canSign ? 'cdv-sign-yes' : 'cdv-sign-no'}>
                            {canSign ? 'Yes' : 'No'}
                          </span>
                        </td>
                        <td className="cust-mono">{formatKtpDisplay(s.idNumber)}</td>
                        <td className="cdv-shares-td">
                          <div className="cdv-shares-cell">
                            <span className="cdv-shares-pct">
                              {sharePct !== null && !isNaN(sharePct) ? `${sharePct}%` : '0%'}
                            </span>
                            <div className="cdv-shares-track">
                              <div className="cdv-shares-fill" style={{width: `${safePct}%`}} />
                            </div>
                          </div>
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
              <h3 className="cdv-card-title">Company contact (PIC)</h3>
              <p className="cdv-contacts-sub">
                Who LiuGong talks to day to day.
                {primaryContactInfo
                  ? ` From the FAP form of ${primaryContactInfo.appNo}${
                      primaryContactInfo.isLatest ? ' (latest application)' : ''
                    }.`
                  : ''}
              </p>
            </div>
          </div>

          {primaryContactInfo ? (
            <div className="cdv-pic-contact-body">
              <div className="cdv-owner-name-cell">
                <span className="cdv-pic-avatar">{initialsOf(primaryContactInfo.pic.picName)}</span>
                <div>
                  <div className="cdv-owner-name">{primaryContactInfo.pic.picName}</div>
                  <div className="cdv-pic-role">
                    {primaryContactInfo.pic.position
                      ? label(primaryContactInfo.pic.position)
                      : 'Primary Contact (PIC)'}
                  </div>
                </div>
              </div>
              <div className="cdv-pic-phone cust-mono">{primaryContactInfo.pic.phone || '—'}</div>
              <div className="cdv-pic-email">{primaryContactInfo.pic.email || '—'}</div>
            </div>
          ) : (
            <div className="cdv-empty-inline" style={{padding: '18px 24px'}}>
              {loadingDocs ? 'Loading contact...' : 'No company contact (PIC) recorded yet.'}
            </div>
          )}
        </div>
      </div>
  );
}
