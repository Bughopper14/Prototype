/** People on this deed: initials cards, share percentages, and click-through to in-drawer person detail (Flow 1 Step 2 -> Step 3). */
import {formatFieldDisplayValue, useMasterData, useTotalLimits} from '@/shared/master-data';
import {SHARE_FIELD, stakeholderFields} from '@liugong/shared';
import {Check, ChevronRight} from 'lucide-react';
import {formatPercent} from '@/shared/lib/format';

const initialsOf = (name: string) => {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (parts.length >= 2) return (parts[0][0] + parts[1][0]).toUpperCase();
  return (parts[0] || '?').slice(0, 2).toUpperCase();
};

export function DeedApprovalShareholders({
  holders,
  onSelectPerson,
}: {
  holders: any[];
  onSelectPerson: (index: number) => void;
}) {
  const master = useMasterData();
  const posField = stakeholderFields.find(f => f.key === 'positions');
  const totalPct = holders.reduce((sum, r) => sum + Number(r?.sharePercentage || 0), 0);
  // complete: the shares add up to the total of the Share percentage rule (Master Data > Business Rules)
  const {exact: shareTotal} = useTotalLimits(SHARE_FIELD);
  const isComplete = holders.length > 0 && (shareTotal === null || Math.abs(totalPct - shareTotal) < 0.01);

  return (
    <section className="deed-drawer-section deed-approval-shareholders">
      <div className="deed-approval-shareholders-head">
        <h3>People on this deed</h3>
        <span className={`deed-drawer-total-badge${isComplete ? ' is-complete' : ''}`}>
          <span>Total {formatPercent(totalPct)}%</span>
          {isComplete && <Check size={13} strokeWidth={3} />}
        </span>
      </div>
      {holders.length === 0 ? (
        <p className="deed-drawer-muted">No stakeholders or shareholders recorded on this deed.</p>
      ) : (
        <div className="deed-holder-list">
          {holders.map((r: any, i: number) => {
            const name =
              [r.firstName, r.middleName, r.lastName].filter(Boolean).join(' ') || r.name || 'No name';
            const pct = Number(r.sharePercentage || 0);
            const typeText = r.stakeholderType === 'CORPORATE' ? 'Corporate' : 'Individual';
            const roleText =
              (posField && r.positions ? formatFieldDisplayValue(posField, r.positions, master) : '') ||
              r.position ||
              r.role ||
              '';
            const subtitle = roleText ? `${typeText}, ${roleText}` : typeText;

            return (
              <div key={r.id || i} className="deed-holder-card">
                <button
                  type="button"
                  className="deed-holder-row"
                  onClick={() => onSelectPerson(i)}
                  title={`View ${name} details`}
                >
                  <span className="deed-holder-avatar">{initialsOf(name)}</span>
                  <span className="deed-holder-meta">
                    <strong>{name}</strong>
                    <small>{subtitle}</small>
                  </span>
                  <span className="deed-holder-right">
                    <b>{pct > 0 ? `${formatPercent(pct)}%` : roleText || '—'}</b>
                    <ChevronRight size={14} className="deed-holder-chevron" />
                  </span>
                </button>
              </div>
            );
          })}
        </div>
      )}
    </section>
  );
}
