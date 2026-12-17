/** The table of the people on one earlier deed, with what changed against the deed before it. Read only. */
import {
  formatStakeholderPct,
  isSameStakeholder,
  resolveStakeholderRole,
  stakeholderFullName,
  stakeholderChanges,
  stakeholderInitials,
  stakeholdersLeft,
} from '@/modules/crm/fap/legal/components/stakeholders/deed-comparison-summary';
import {Users} from 'lucide-react';
import type {ReactNode} from 'react';

export function OwnershipHistoryTable({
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
  const left = showChangeCol ? stakeholdersLeft(rows, prevRows) : [];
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
              const prevMatch = showChangeCol ? prevRows.find(r => isSameStakeholder(r, person)) : null;
              const changes = prevMatch ? stakeholderChanges(person, prevMatch, master) : [];

              let changeNode: ReactNode = null;
              if (showChangeCol) {
                if (!prevMatch) {
                  changeNode = <span className="stk-change-new-pill">New shareholder</span>;
                } else if (changes.length > 0) {
                  changeNode = (
                    <div className="stk-change-list">
                      {changes.map(c => (
                        <span key={c} className="stk-change-delta">
                          {c}
                        </span>
                      ))}
                    </div>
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
      {left.length > 0 && (
        <div className="stk-history-left">
          Not on this deed any more: {left.map((p, i) => stakeholderFullName(p, `Stakeholder ${i + 1}`)).join(', ')}
        </div>
      )}
    </div>
  );
}
