import {formatFieldDisplayValue, useMasterData} from '@/shared/master-data';
import {date} from '@/shared/lib/format';
import {deedBaseline, stakeholderFields} from '@liugong/shared';

const personName = (r: any) =>
  [r?.firstName, r?.middleName, r?.lastName].filter(Boolean).join(' ') || r?.name || 'No name';

const personKey = (r: any) =>
  r.idNumber
    ? `${String(r.idType || '').toUpperCase()}:${String(r.idNumber).replace(/[.\-\s]/g, '')}`
    : personName(r).trim().toLowerCase();

const equal = (a: any, b: any) =>
  String(a ?? '').trim() === String(b ?? '').trim() ||
  (String(a ?? '') !== '' &&
    String(b ?? '') !== '' &&
    Number.isFinite(Number(a)) &&
    Number.isFinite(Number(b)) &&
    Number(a) === Number(b));

const fmtPct = (v: any) => {
  const n = Number(v || 0);
  if (!Number.isFinite(n)) return '0';
  return Number.isInteger(n) ? String(n) : n.toFixed(2).replace(/\.?0+$/, '');
};

export function DeedComparison({
  legal,
  deed,
  hasDeedFile = false,
  onOpenSideBySide,
}: {
  legal: any;
  deed: any;
  hasDeedFile?: boolean;
  onOpenSideBySide?: () => void;
}) {
  const master = useMasterData();
  const posField = stakeholderFields.find(f => f.key === 'positions');
  const resolveRole = (r: any) => {
    if (!r) return '';
    const fromMaster =
      posField && r.positions ? formatFieldDisplayValue(posField, r.positions, master) : '';
    return String(fromMaster || r.position || r.role || '').trim();
  };

  const before = Object.prototype.hasOwnProperty.call(deed.approval || {}, 'comparisonBefore')
    ? deed.approval.comparisonBefore
    : deedBaseline(legal, deed);
  const oldRows: any[] = before?.stakeholders || [];
  const newRows: any[] = deed.stakeholders || [];
  const keys = [...new Set([...oldRows, ...newRows].map(personKey))];

  const category = (item: any) => {
    const ids =
      Array.isArray(item?.remarkCategoryIds) && item.remarkCategoryIds.length
        ? item.remarkCategoryIds
        : [item?.remarkCategoryId].filter(Boolean);
    if (!ids.length) return '—';
    return ids.map((id: string) => master.remarkCategoryId.find(x => x.value === id)?.name || id).join(', ');
  };

  const formatCellSummary = (r: any) => {
    if (!r) return '—';
    const pct = Number(r.sharePercentage || 0);
    const role = resolveRole(r);
    const parts = [pct > 0 ? `${fmtPct(pct)}%` : '', role].filter(Boolean);
    return parts.join(', ') || '0%';
  };

  const oldTotal = Math.round(oldRows.reduce((sum, r) => sum + Number(r?.sharePercentage || 0), 0) * 100) / 100;
  const newTotal = Math.round(newRows.reduce((sum, r) => sum + Number(r?.sharePercentage || 0), 0) * 100) / 100;
  const boardSummary = newRows
    .map(r => {
      const role = resolveRole(r);
      return role ? `${role} ${personName(r)}` : '';
    })
    .filter(Boolean)
    .join(', ');

  const data = [
    ['Deed number', before?.deedNumber, deed.deedNumber],
    ['Deed date', date(before?.deedDate), date(deed.deedDate)],
    ['Ministerial decree (SK)', before?.ministerialDecreeNumber, deed.ministerialDecreeNumber],
    ['SK date', date(before?.ministerialDecreeDate), date(deed.ministerialDecreeDate)],
    ['What changed category', category(before), category(deed)],
  ];
  const display = (v: any) => String(v ?? '').trim() || '—';

  const title = before?.deedNumber
    ? `What this deed changes vs No. ${before.deedNumber} (current)`
    : 'What this deed changes';

  return (
    <section className="deed-drawer-section">
      <div className="deed-drawer-section-label">{title}</div>
      {before ? (
        <>
          <div className="deed-r3-diff-wrap">
            <table className="deed-r3-diff-table">
              <thead>
                <tr>
                  <th>PERSON</th>
                  <th>BEFORE</th>
                  <th>AFTER</th>
                </tr>
              </thead>
              <tbody>
                {keys.map(key => {
                  const old = oldRows.find((r: any) => personKey(r) === key);
                  const next = newRows.find((r: any) => personKey(r) === key);
                  const name = personName(next || old);
                  const oldPct = Number(old?.sharePercentage || 0);
                  const nextPct = Number(next?.sharePercentage || 0);
                  const oldRole = resolveRole(old);
                  const nextRole = resolveRole(next);
                  const isAdded = !old && Boolean(next);
                  const isRemoved = Boolean(old) && !next;
                  const isChanged =
                    Boolean(old && next) && (Math.abs(oldPct - nextPct) >= 0.01 || oldRole !== nextRole);

                  return (
                    <tr key={key}>
                      <td className="diff-person">{name}</td>
                      <td className="diff-before">{old ? formatCellSummary(old) : '—'}</td>
                      <td className="diff-after">
                        {isAdded ? (
                          <span className="diff-added">{formatCellSummary(next)} (new)</span>
                        ) : isRemoved ? (
                          <span className="diff-removed">Removed</span>
                        ) : isChanged ? (
                          <span className="diff-changed">{formatCellSummary(next)}</span>
                        ) : (
                          <span className="diff-same">No change</span>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
              <tfoot>
                <tr>
                  <th>Total shares</th>
                  <td>{fmtPct(oldTotal)}%</td>
                  <td>
                    <span className={Math.abs(newTotal - 100) < 0.01 ? 'diff-added' : 'diff-changed'}>
                      {fmtPct(newTotal)}%{Math.abs(newTotal - 100) < 0.01 ? ' ✓' : ''}
                    </span>
                  </td>
                </tr>
              </tfoot>
            </table>
          </div>
          {boardSummary && (
            <p className="deed-r3-board-summary">Board after this deed: {boardSummary}</p>
          )}
          {hasDeedFile && onOpenSideBySide && (
            <button type="button" className="deed-open-sbs-link" onClick={onOpenSideBySide}>
              Open side by side with the deed file &rsaquo;
            </button>
          )}
        </>
      ) : (
        <p className="deed-drawer-muted">No earlier approved deed available for comparison.</p>
      )}

      {before && (
        <details className="deed-drawer-compare-details">
          <summary>View full field comparison</summary>
          <div className="deed-comparison">
            <div className="deed-compare-scroll">
              <table className="deed-compare-table">
                <thead>
                  <tr>
                    <th>Deed data</th>
                    <th>Before</th>
                    <th>After</th>
                  </tr>
                </thead>
                <tbody>
                  {data.map(([name, oldValue, newValue]) => (
                    <tr key={name} className={!equal(oldValue, newValue) ? 'changed' : ''}>
                      <th>{name}</th>
                      <td>{display(oldValue)}</td>
                      <td>
                        {display(newValue)}
                        {!equal(oldValue, newValue) && <small>Changed</small>}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </details>
      )}
    </section>
  );
}
