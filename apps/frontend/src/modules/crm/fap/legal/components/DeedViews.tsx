import {deedExpiry} from '@/modules/crm/fap/legal/lib/deed-expiry';
import {date} from '@/shared/lib/format';
import {deedInApproval, publishedDeeds} from '@liugong/shared';
import {Users} from 'lucide-react';

export const deedNames: Record<string, string> = {
  establishment: 'Establishment Deed',
  amendment: 'Amendment Deed',
};

export function legalDeedList(legal: any, application: any) {
  const appId = application?.id || 'app';
  const entered: any[] = Array.isArray(legal.deeds) ? legal.deeds : [];
  const system: any[] = [];
  const estNo = String(application?.customer?.establishmentActNo || '')
    .trim()
    .toLowerCase();
  const latestNo = String(application?.latestDeedNo || '')
    .trim()
    .toLowerCase();
  const appStakeholders = Array.isArray(application?.stakeholders) ? application.stakeholders : [];

  if (application?.customer?.establishmentActNo) {
    system.push({
      id: `system-establishment-${appId}`,
      type: 'establishment',
      deedNumber: application.customer.establishmentActNo,
      deedDate: String(application.customer.establishmentDate || '').slice(0, 10),
      source: 'Sistem',
      stakeholders: entered.length === 0 ? appStakeholders : [],
    });
  }

  // Only generate system-amendment if latestDeedNo exists and is distinct from establishmentActNo
  if (application?.latestDeedNo && latestNo && latestNo !== estNo) {
    system.push({
      id: `system-amendment-${appId}`,
      type: 'amendment',
      deedNumber: application.latestDeedNo,
      deedDate: String(application.latestDeedDate || '').slice(0, 10),
      source: 'Sistem',
      stakeholders: [],
    });
  }

  // Filter out any system deed that already exists in entered (by ID or same deedNumber)
  const filteredSystem = system.filter(x => {
    const xNo = String(x.deedNumber || '')
      .trim()
      .toLowerCase();
    return !entered.some(
      y =>
        y.id === x.id ||
        (xNo &&
          String(y.deedNumber || '')
            .trim()
            .toLowerCase() === xNo),
    );
  });

  return [...filteredSystem, ...entered].filter(x => !legal.hiddenDeedIds?.includes(x.id));
}

export function StakeholderDeedView({legal}: {legal: any}) {
  const pending = (legal?.deeds || []).filter((d: any) => deedInApproval(d)).length;
  const deeds = [...publishedDeeds(legal)].sort((a, b) => {
    const ad = Date.parse(String(a.deedDate || a.createdAt || '')) || 0,
      bd = Date.parse(String(b.deedDate || b.createdAt || '')) || 0;
    return bd - ad || String(b.createdAt || '').localeCompare(String(a.createdAt || ''));
  });
  return (
    <div className="stakeholder-card-view">
      <div className="section-title">
        <div>
          <h3>Deeds & Share Ownership</h3>
          <p className="muted">
            Only approved deeds are shown, most recent first. Data is managed and submitted through the Legal
            tab.
          </p>
        </div>
        <span className="subtle-chip">{deeds.length} approved deed(s)</span>
      </div>
      {deeds.length === 0 && (
        <div className="empty-small" style={{padding: '24px 20px', color: '#64748b', textAlign: 'center'}}>
          No approved deed yet.{' '}
          {pending > 0
            ? `${pending} deed(s) are waiting for Legal approval.`
            : 'Submit a deed from the Legal tab to start the approval; its stakeholders appear here once it is approved.'}
        </div>
      )}
      <div className="stakeholder-deed-cards">
        {deeds.map((d, index) => {
          const displayRows: any[] = Array.isArray(d.stakeholders) ? d.stakeholders : [];
          const total = displayRows.reduce((sum: number, r: any) => sum + Number(r.sharePercentage || 0), 0),
            expiry = deedExpiry(d),
            validity = {
              active: expiry.date ? !expiry.expired : null,
              status: expiry.date ? (expiry.expired ? 'Inactive' : 'Active') : 'Date not filled',
              expiry: expiry.date,
            };
          return (
            <div
              className={index === 0 ? 'stakeholder-latest-section' : 'stakeholder-history-item'}
              key={d.id}
            >
              {index === 0 ? (
                <div className="stakeholder-group-heading">
                  <h3>Latest Deed</h3>
                  <p>Most recent deed by date.</p>
                </div>
              ) : index === 1 ? (
                <div className="stakeholder-group-heading history">
                  <h3>Previous Deed History</h3>
                  <p>Previous deeds, sorted from most recent.</p>
                </div>
              ) : null}
              <article className="stakeholder-deed-card">
                <header>
                  <div>
                    <div className="stakeholder-card-badges">
                      <span className="legal-type-badge">{deedNames[d.type] || 'Notarial Deed'}</span>
                      {index === 0 && <span className="stakeholder-latest">Latest</span>}
                    </div>
                    <h3>Deed {d.deedNumber || 'Not filled'}</h3>
                  </div>
                  <span
                    className={
                      'deed-validity ' +
                      (validity.active === null ? 'unknown' : validity.active ? 'active' : 'inactive')
                    }
                  >
                    {validity.status}
                  </span>
                </header>
                <dl className="stakeholder-deed-meta">
                  <div>
                    <dt>Deed date</dt>
                    <dd>{date(d.deedDate)}</dd>
                  </div>
                  <div>
                    <dt>Ministerial Decree Number</dt>
                    <dd>{d.ministerialDecreeNumber || '—'}</dd>
                  </div>
                  <div>
                    <dt>Valid until</dt>
                    <dd>{date(validity.expiry)}</dd>
                  </div>
                </dl>
                <div className="stakeholder-share-heading">
                  <h4>
                    Stakeholders & Shareholders <span>{displayRows.length}</span>
                  </h4>
                  <span>
                    Total ownership <b>{total.toFixed(2)}%</b>
                  </span>
                </div>
                <div className="shareholder-cards">
                  {displayRows.map((r: any, i: number) => {
                    const name =
                        [r.firstName, r.middleName, r.lastName].filter(Boolean).join(' ') ||
                        r.name ||
                        `Stakeholder ${i + 1}`,
                      percentage = Number(r.sharePercentage || 0),
                      roleLabel =
                        r.position || (r.stakeholderType === 'CORPORATE' ? 'Company' : 'Perorangan');
                    return (
                      <div className="shareholder-card" key={r.id || i}>
                        <div className="shareholder-card-person">
                          <span className="shareholder-avatar">
                            {name
                              .split(/\s+/)
                              .slice(0, 2)
                              .map((part: string) => part[0])
                              .join('')
                              .toUpperCase()}
                          </span>
                          <div>
                            <b>{name}</b>
                            <small>{roleLabel}</small>
                          </div>
                        </div>
                        <div className="shareholder-card-value">
                          <strong>{percentage > 0 ? `${percentage.toFixed(2)}%` : r.position || '—'}</strong>
                          <span>{percentage > 0 ? 'Share ownership' : 'Position'}</span>
                        </div>
                        {percentage > 0 && (
                          <div className="shareholder-card-track">
                            <i style={{width: `${Math.max(0, Math.min(100, percentage))}%`}} />
                          </div>
                        )}
                      </div>
                    );
                  })}
                </div>
                {!displayRows.length && (
                  <div className="stakeholder-card-empty">
                    <Users size={23} />
                    <b>No stakeholders / shareholders yet</b>
                    <span>Add data stakeholder pada akta ini melalui tab Legal.</span>
                  </div>
                )}
              </article>
            </div>
          );
        })}
      </div>
      {!deeds.length && (
        <div className="empty-small">
          No deeds registered yet. Please add deeds and stakeholders through the Legal tab.
        </div>
      )}
    </div>
  );
}
