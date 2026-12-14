/**
 * Redesigned Stakeholders tab view displaying Owners & board from the latest approved deed
 * and collapsible Ownership history.
 */
import {StakeholderDetailDrawer} from '@/modules/crm/fap/legal/components/stakeholders/StakeholderDetailDrawer';
import {
  canStakeholderSign,
  formatDeedPillLabel,
  formatIdentityDisplay,
  formatStakeholderPct,
  isSameStakeholder,
  resolveDeedCategories,
  resolveStakeholderRole,
  stakeholderFullName,
  stakeholderInitials,
  stakeholderTypeLabel,
} from '@/modules/crm/fap/legal/components/stakeholders/deed-comparison-summary';
import {date} from '@/shared/lib/format';
import {useMasterData, useTotalLimits} from '@/shared/master-data';
import {SHARE_FIELD, deedInApproval, publishedDeeds} from '@liugong/shared';
import {Check, ChevronDown, ChevronRight, Users} from 'lucide-react';
import {type ReactNode, useMemo, useState} from 'react';
import {deedNoLabel} from '@/modules/crm/fap/legal/lib/deed-number';

function sortApprovedDeedsNewest(deeds: any[]): any[] {
  return [...deeds].sort((a, b) => {
    const ad = Date.parse(String(a.deedDate || a.createdAt || '')) || 0;
    const bd = Date.parse(String(b.deedDate || b.createdAt || '')) || 0;
    if (bd !== ad) return bd - ad;
    const ta = a?.type === 'amendment' ? 1 : 0;
    const tb = b?.type === 'amendment' ? 1 : 0;
    if (tb !== ta) return tb - ta;
    return String(b.createdAt || '').localeCompare(String(a.createdAt || ''));
  });
}

function StakeholderOwnersTable({
  rows,
  deed,
  master,
  onSelectPerson,
}: {
  rows: any[];
  deed: any;
  master: any;
  onSelectPerson: (person: any, deed: any) => void;
}) {
  if (rows.length === 0) {
    return (
      <div className="stk-empty-table">
        <Users size={20} />
        <span>No owners or board members recorded on this deed yet.</span>
      </div>
    );
  }

  const hasPassport = rows.some(r => String(r?.idType || '').toUpperCase().startsWith('PASSPORT'));
  const idHeader = hasPassport ? 'ID (KTP / PASSPORT)' : 'ID (KTP)';

  return (
    <div className="stk-table-wrap">
      <table className="stk-owners-table">
        <thead>
          <tr>
            <th>NAME</th>
            <th>POSITION</th>
            <th>TYPE</th>
            <th>CAN SIGN</th>
            <th>{idHeader}</th>
            <th>SHARES</th>
            <th aria-label="Actions" />
          </tr>
        </thead>
        <tbody>
          {rows.map((person: any, index: number) => {
            const fullName = stakeholderFullName(person, `Stakeholder ${index + 1}`);
            const roleLabel = resolveStakeholderRole(person, master);
            const typeLabel = stakeholderTypeLabel(person);
            const canSign = canStakeholderSign(person);
            const pct = Number(person?.sharePercentage || 0);
            const safePct = Number.isFinite(pct) ? Math.max(0, Math.min(100, pct)) : 0;

            return (
              <tr
                key={person.id || `${fullName}-${index}`}
                className="stk-owner-row"
                onClick={() => onSelectPerson(person, deed)}
              >
                <td>
                  <div className="stk-owner-name-cell">
                    <span className="stk-owner-avatar">{stakeholderInitials(fullName)}</span>
                    <span className="stk-owner-name">{fullName}</span>
                  </div>
                </td>
                <td>{roleLabel}</td>
                <td>{typeLabel}</td>
                <td>
                  <span className={canSign ? 'stk-sign-yes' : 'stk-sign-no'}>
                    {canSign ? 'Yes' : 'No'}
                  </span>
                </td>
                <td className="stk-mono">{formatIdentityDisplay(person?.idNumber)}</td>
                <td className="stk-shares-td">
                  <div className="stk-shares-cell">
                    <span className="stk-shares-pct">{formatStakeholderPct(pct)}%</span>
                    <div className="stk-shares-track" aria-hidden="true">
                      <div className="stk-shares-fill" style={{width: `${safePct}%`}} />
                    </div>
                  </div>
                </td>
                <td className="stk-action-td">
                  <button
                    type="button"
                    className="stk-row-link-btn"
                    onClick={e => {
                      e.stopPropagation();
                      onSelectPerson(person, deed);
                    }}
                  >
                    Details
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

function OwnershipHistoryTable({
  rows,
  deed,
  prevDeed,
  master,
  onSelectPerson,
}: {
  rows: any[];
  deed: any;
  prevDeed: any | null;
  master: any;
  onSelectPerson: (person: any, deed: any) => void;
}) {
  if (rows.length === 0) {
    return (
      <div className="stk-empty-table">
        <Users size={20} />
        <span>No shareholders or board members recorded on this deed.</span>
      </div>
    );
  }

  const prevRows: any[] = Array.isArray(prevDeed?.stakeholders) ? prevDeed.stakeholders : [];
  const showChangeCol = Boolean(prevDeed);
  const changeHeader = prevDeed?.deedNumber
    ? `CHANGE VS DEED NO. ${String(prevDeed.deedNumber).toUpperCase()}`
    : 'CHANGE VS PREVIOUS DEED';

  return (
    <div className="stk-history-inset">
      <div className="stk-table-wrap">
        <table className="stk-history-subtable">
          <thead>
            <tr>
              <th>NAME</th>
              <th>POSITION</th>
              <th>SHARES</th>
              {showChangeCol && <th>{changeHeader}</th>}
            </tr>
          </thead>
          <tbody>
            {rows.map((person: any, index: number) => {
              const fullName = stakeholderFullName(person, `Stakeholder ${index + 1}`);
              const roleLabel = resolveStakeholderRole(person, master);
              const pct = Number(person?.sharePercentage || 0);
              const prevMatch = showChangeCol
                ? prevRows.find(r => isSameStakeholder(r, person))
                : null;
              const prevPct = prevMatch ? Number(prevMatch?.sharePercentage || 0) : 0;

              let changeNode: ReactNode = null;
              if (showChangeCol) {
                if (!prevMatch) {
                  changeNode = <span className="stk-change-new-pill">New shareholder</span>;
                } else if (Math.abs(prevPct - pct) >= 0.01) {
                  changeNode = (
                    <span className="stk-change-delta">
                      {formatStakeholderPct(prevPct)}% &rarr; {formatStakeholderPct(pct)}%
                    </span>
                  );
                } else {
                  changeNode = <span className="stk-change-same">Unchanged</span>;
                }
              }

              return (
                <tr
                  key={person.id || `${fullName}-${index}`}
                  className="stk-history-subrow"
                  onClick={() => onSelectPerson(person, deed)}
                >
                  <td>
                    <div className="stk-owner-name-cell">
                      <span className="stk-owner-avatar">{stakeholderInitials(fullName)}</span>
                      <span className="stk-history-subname">{fullName}</span>
                    </div>
                  </td>
                  <td>{roleLabel}</td>
                  <td className="stk-mono">{formatStakeholderPct(pct)}%</td>
                  {showChangeCol && <td>{changeNode}</td>}
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </div>
  );
}

export function StakeholdersView({
  legal,
  onOpenLegal,
}: {
  legal: any;
  onOpenLegal?: () => void;
}) {
  const master = useMasterData();
  const {exact: shareTotal} = useTotalLimits(SHARE_FIELD);
  const pendingCount = (legal?.deeds || []).filter((d: any) => deedInApproval(d)).length;
  const approvedDeeds = useMemo(() => sortApprovedDeedsNewest(publishedDeeds(legal)), [legal]);

  const [expandedHistory, setExpandedHistory] = useState<Record<string, boolean>>({});
  const [inspected, setInspected] = useState<{person: any; deed: any} | null>(null);

  const latestDeed = approvedDeeds[0] || null;
  const historyDeeds = approvedDeeds.slice(1);

  const latestRows: any[] = Array.isArray(latestDeed?.stakeholders) ? latestDeed.stakeholders : [];
  const totalShares =
    Math.round(latestRows.reduce((sum: number, r: any) => sum + Number(r?.sharePercentage || 0), 0) * 100) / 100;
  const signersCount = latestRows.filter(canStakeholderSign).length;
  // complete: the shares add up to the total of the Share percentage rule (Master Data > Business Rules)
  const sharesComplete = shareTotal === null || Math.abs(totalShares - shareTotal) < 0.01;

  const toggleHistoryRow = (deedId: string) => {
    setExpandedHistory(prev => ({...prev, [deedId]: !prev[deedId]}));
  };

  return (
    <div className="r1-wrap stakeholders-r1-wrap">
      <div className="r1-submit-head stk-page-head">
        <div>
          <h2>Stakeholders</h2>
          <p>
            Who owns and manages the company, taken from the latest approved deed. To change them, add an
            amendment deed in Legal.
          </p>
        </div>
      </div>

      {approvedDeeds.length === 0 ? (
        <section className="stk-card stk-empty-state">
          <div className="stk-empty-state-inner">
            <Users size={24} />
            <div>
              <strong>No approved deed yet</strong>
              <p>
                {pendingCount > 0
                  ? `${pendingCount} deed(s) are waiting for Legal approval. Stakeholders will appear here once approved.`
                  : 'Submit a deed from the Legal tab to start approval; its owners and board appear here once approved.'}
              </p>
            </div>
            {onOpenLegal && (
              <button type="button" className="stk-link-btn" onClick={onOpenLegal}>
                Open in Legal &rsaquo;
              </button>
            )}
          </div>
        </section>
      ) : (
        <div className="stk-sections-stack">
          <section className="stk-card" aria-label="Owners & board">
            <div className="stk-card-head">
              <div>
                <h3>Owners &amp; board</h3>
                <p>
                  From {formatDeedPillLabel(latestDeed, 'en')} &mdash; the latest approved deed
                </p>
              </div>
              {onOpenLegal && (
                <button type="button" className="stk-link-btn" onClick={onOpenLegal}>
                  Open in Legal &rsaquo;
                </button>
              )}
            </div>

            <StakeholderOwnersTable
              rows={latestRows}
              deed={latestDeed}
              master={master}
              onSelectPerson={(person, deed) => setInspected({person, deed})}
            />
          </section>

          <div
            className={`stk-summary-banner ${sharesComplete ? 'is-complete' : 'is-warn'}`}
            role="status"
          >
            {sharesComplete && <Check size={15} strokeWidth={2.5} aria-hidden="true" />}
            <span>
              Total shares {formatStakeholderPct(totalShares)}% - {signersCount}{' '}
              {signersCount === 1 ? 'person' : 'people'} can sign for the company
            </span>
          </div>

          <section className="stk-card" aria-label="Ownership history">
            <div className="stk-card-head stk-card-head-bordered">
              <div>
                <h3>Ownership history</h3>
                <p>Who owned the company under earlier deeds, newest first. Read only.</p>
              </div>
            </div>

            {historyDeeds.length === 0 ? (
              <div className="stk-history-empty">No earlier approved deeds recorded yet.</div>
            ) : (
              <div className="stk-history-list">
                {historyDeeds.map((deed: any) => {
                  const isOpen = Boolean(expandedHistory[deed.id]);
                  const rows: any[] = Array.isArray(deed.stakeholders) ? deed.stakeholders : [];
                  const cats = resolveDeedCategories(deed, master);
                  const deedIndex = approvedDeeds.findIndex((d: any) => d.id === deed.id);
                  const prevDeed = deedIndex >= 0 ? approvedDeeds[deedIndex + 1] || null : null;
                  const deedTitle = `${
                    deed.type === 'establishment' ? 'Establishment' : 'Amendment'
                  } ${deedNoLabel(deed.deedNumber || '—')}`;
                  const subText = `${deed.deedDate ? date(deed.deedDate) : 'Date not filled'} - Replaced`;

                  return (
                    <div
                      key={deed.id}
                      className={`stk-history-item${isOpen ? ' is-expanded' : ''}`}
                    >
                      <div
                        className="stk-history-row"
                        onClick={() => toggleHistoryRow(deed.id)}
                      >
                        <button
                          type="button"
                          className="stk-history-chevron"
                          aria-expanded={isOpen}
                          aria-label={isOpen ? `Hide ${deedTitle}` : `Show ${deedTitle}`}
                          onClick={e => {
                            e.stopPropagation();
                            toggleHistoryRow(deed.id);
                          }}
                        >
                          {isOpen ? <ChevronDown size={16} /> : <ChevronRight size={16} />}
                        </button>

                        <div className="stk-history-deed">
                          <strong>{deedTitle}</strong>
                          <span>{subText}</span>
                        </div>

                        <div className="stk-history-shares">
                          {rows.length > 0 ? (
                            rows.map((r: any, idx: number) => (
                              <span key={r.id || idx} className="stk-history-share-item">
                                {stakeholderFullName(r)}{' '}
                                <b>{formatStakeholderPct(r.sharePercentage)}%</b>
                              </span>
                            ))
                          ) : (
                            <span className="stk-history-muted">No shareholders listed</span>
                          )}
                        </div>

                        <div className="stk-history-cats">
                          {cats.map(cat => (
                            <span key={cat.id} className="stk-history-cat-pill">
                              {cat.name}
                            </span>
                          ))}
                        </div>

                        <button
                          type="button"
                          className="stk-row-link-btn stk-history-toggle-btn"
                          onClick={e => {
                            e.stopPropagation();
                            toggleHistoryRow(deed.id);
                          }}
                        >
                          {isOpen ? 'Hide' : 'Show'}
                        </button>
                      </div>

                      {isOpen && (
                        <div className="stk-history-detail">
                          {(deed.ministerialDecreeNumber || deed.remarks) && (
                            <div className="stk-history-meta">
                              {deed.ministerialDecreeNumber && (
                                <span>
                                  <b>SK Number:</b> {deed.ministerialDecreeNumber}
                                  {deed.ministerialDecreeDate
                                    ? ` (${date(deed.ministerialDecreeDate)})`
                                    : ''}
                                </span>
                              )}
                              {deed.remarks && (
                                <span>
                                  <b>Remarks:</b> {deed.remarks}
                                </span>
                              )}
                            </div>
                          )}
                          <OwnershipHistoryTable
                            rows={rows}
                            deed={deed}
                            prevDeed={prevDeed}
                            master={master}
                            onSelectPerson={(person, d) => setInspected({person, deed: d})}
                          />
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            )}
          </section>
        </div>
      )}

      {inspected && (
        <StakeholderDetailDrawer
          person={inspected.person}
          deed={inspected.deed}
          approvedDeeds={approvedDeeds}
          master={master}
          onClose={() => setInspected(null)}
        />
      )}
    </div>
  );
}
