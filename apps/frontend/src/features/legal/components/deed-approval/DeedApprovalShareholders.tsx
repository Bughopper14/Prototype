/** People on this deed: initials cards, share percentages, and expandable stakeholder fields. */
import {ChevronDown} from 'lucide-react';
import type {Dispatch, SetStateAction} from 'react';

const fmtPct = (v: any) => {
  const n = Number(v || 0);
  if (!Number.isFinite(n)) return '0';
  return Number.isInteger(n) ? String(n) : n.toFixed(2).replace(/\.?0+$/, '');
};

const initialsOf = (name: string) => {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (parts.length >= 2) return (parts[0][0] + parts[1][0]).toUpperCase();
  return (parts[0] || '?').slice(0, 2).toUpperCase();
};

export function DeedApprovalShareholders({
  openRows,
  setOpenRows,
  detailRows,
  holders,
}: {
  openRows: Record<number, boolean>;
  setOpenRows: Dispatch<SetStateAction<Record<number, boolean>>>;
  detailRows: (r: any) => (readonly [string, string])[];
  holders: any[];
}) {
  const totalPct = holders.reduce((sum, r) => sum + Number(r?.sharePercentage || 0), 0);
  const anyOpen = holders.some((_, i) => Boolean(openRows[i]));
  const isComplete = Math.abs(totalPct - 100) < 0.01;

  const toggleAll = () => {
    const next: Record<number, boolean> = {};
    if (!anyOpen) {
      holders.forEach((_, i) => {
        next[i] = true;
      });
    }
    setOpenRows(next);
  };

  return (
    <section className="deed-drawer-section deed-approval-shareholders">
      <div className="deed-approval-shareholders-head">
        <h3>People on this deed</h3>
        <button
          type="button"
          className={`deed-drawer-total-toggle${isComplete ? ' is-complete' : ''}`}
          onClick={toggleAll}
        >
          <span>Total {fmtPct(totalPct)}%</span>
          <ChevronDown size={13} className={anyOpen ? 'is-open' : ''} />
        </button>
      </div>
      {holders.length === 0 ? (
        <p className="deed-drawer-muted">No stakeholders or shareholders recorded on this deed.</p>
      ) : (
        <div className="deed-holder-list">
          {holders.map((r: any, i: number) => {
            const name = [r.firstName, r.middleName, r.lastName].filter(Boolean).join(' ') || r.name || 'No name';
            const pct = Number(r.sharePercentage || 0);
            const typeText = r.stakeholderType === 'CORPORATE' ? 'Corporate' : 'Individual';
            const roleText = r.position || r.role || '';
            const subtitle = roleText ? `${typeText} · ${roleText}` : typeText;
            const isOpen = Boolean(openRows[i]);

            return (
              <div key={r.id || i} className={'deed-holder-card' + (isOpen ? ' open' : '')}>
                <button
                  type="button"
                  className="deed-holder-row"
                  aria-expanded={isOpen}
                  onClick={() => setOpenRows({...openRows, [i]: !isOpen})}
                >
                  <span className="deed-holder-avatar">{initialsOf(name)}</span>
                  <span className="deed-holder-meta">
                    <strong>{name}</strong>
                    <small>{subtitle}</small>
                  </span>
                  <span className="deed-holder-right">
                    <b>{pct > 0 ? `${fmtPct(pct)}%` : roleText || '—'}</b>
                  </span>
                </button>
                {isOpen && (
                  <dl className="deed-approval-holder-detail">
                    {detailRows(r).map(([label, value]) => (
                      <div key={label}>
                        <dt>{label}</dt>
                        <dd>{value}</dd>
                      </div>
                    ))}
                  </dl>
                )}
              </div>
            );
          })}
        </div>
      )}
    </section>
  );
}
