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

const roleLabel = (r: any) => String(r?.position || r?.role || '').trim();

export function DeedComparison({legal, deed}: {legal: any; deed: any}) {
  const master = useMasterData(),
    before = Object.prototype.hasOwnProperty.call(deed.approval || {}, 'comparisonBefore')
      ? deed.approval.comparisonBefore
      : deedBaseline(legal, deed),
    oldRows: any[] = before?.stakeholders || [],
    newRows: any[] = deed.stakeholders || [],
    keys = [...new Set([...oldRows, ...newRows].map(personKey))];

  const category = (item: any) => {
    const ids =
      Array.isArray(item?.remarkCategoryIds) && item.remarkCategoryIds.length
        ? item.remarkCategoryIds
        : [item?.remarkCategoryId].filter(Boolean);
    if (!ids.length) return '—';
    return ids
      .map(
        (id: string) =>
          master.remarkCategoryId.find(x => x.value === id)?.name || id,
      )
      .join(', ');
  };

  // Concise stakeholder & role summary matching "What changed vs deed No. XX"
  const summaryRows: Array<{subject: string; kind: string; change: string}> = [];
  if (before) {
    for (const key of keys) {
      const old = oldRows.find((r: any) => personKey(r) === key);
      const next = newRows.find((r: any) => personKey(r) === key);
      const name = personName(next || old);
      if (!old && next) {
        const nextPct = Number(next.sharePercentage || 0);
        const nextRole = roleLabel(next);
        if (nextPct > 0) summaryRows.push({subject: name, kind: 'Shares', change: `0% → ${fmtPct(nextPct)}%`});
        if (nextRole) summaryRows.push({subject: name, kind: 'Role', change: `New ${nextRole}`});
        if (nextPct <= 0 && !nextRole) summaryRows.push({subject: name, kind: 'Stakeholder', change: 'Added'});
      } else if (old && !next) {
        const oldPct = Number(old.sharePercentage || 0);
        const oldRole = roleLabel(old);
        if (oldPct > 0) summaryRows.push({subject: name, kind: 'Shares', change: `${fmtPct(oldPct)}% → 0%`});
        else summaryRows.push({subject: name, kind: 'Stakeholder', change: oldRole ? `Removed (${oldRole})` : 'Removed'});
      } else if (old && next) {
        const oldPct = Number(old.sharePercentage || 0);
        const nextPct = Number(next.sharePercentage || 0);
        if (Math.abs(oldPct - nextPct) >= 0.01) {
          summaryRows.push({subject: name, kind: 'Shares', change: `${fmtPct(oldPct)}% → ${fmtPct(nextPct)}%`});
        }
        const oldRole = roleLabel(old);
        const nextRole = roleLabel(next);
        if (oldRole !== nextRole) {
          summaryRows.push({
            subject: name,
            kind: 'Role',
            change: oldRole ? (nextRole ? `${oldRole} → ${nextRole}` : `Removed (${oldRole})`) : `New ${nextRole}`,
          });
        }
      }
    }
    if (summaryRows.length === 0) {
      const catBefore = category(before);
      const catAfter = category(deed);
      if (!equal(catBefore, catAfter)) {
        summaryRows.push({subject: 'Categories', kind: 'Deed', change: catAfter});
      }
      if (!equal(before.ministerialDecreeNumber, deed.ministerialDecreeNumber)) {
        summaryRows.push({
          subject: 'Ministerial decree',
          kind: 'SK',
          change: String(deed.ministerialDecreeNumber || '—'),
        });
      }
    }
  }

  const data = [
    ['Deed number', before?.deedNumber, deed.deedNumber],
    ['Deed date', date(before?.deedDate), date(deed.deedDate)],
    ['Ministerial decree (SK)', before?.ministerialDecreeNumber, deed.ministerialDecreeNumber],
    ['SK date', date(before?.ministerialDecreeDate), date(deed.ministerialDecreeDate)],
    ['What changed category', category(before), category(deed)],
    ['Remarks', before?.remarks, deed.remarks],
  ];
  const display = (v: any) => String(v ?? '').trim() || '—';

  const title = before?.deedNumber ? `What changed vs deed No. ${before.deedNumber}` : 'What changed';

  return (
    <section className="deed-drawer-section">
      <div className="deed-drawer-section-label">{title}</div>
      {before ? (
        summaryRows.length > 0 ? (
          <div className="deed-diff-list">
            {summaryRows.map((row, idx) => (
              <div className="deed-diff-row" key={`${row.subject}-${row.kind}-${idx}`}>
                <span className="deed-diff-name">{row.subject}</span>
                <span className="deed-diff-kind">{row.kind}</span>
                <strong className="deed-diff-val">{row.change}</strong>
              </div>
            ))}
          </div>
        ) : (
          <p className="deed-drawer-muted">No changes recorded vs deed No. {before.deedNumber || '—'}.</p>
        )
      ) : (
        <p className="deed-drawer-muted">No earlier approved deed available for comparison.</p>
      )}

      <details className="deed-drawer-compare-details">
        <summary>View full before &amp; after comparison</summary>
        <div className="deed-comparison">
          <div className="deed-comparison-columns">
            <div>
              <small>BEFORE · PREVIOUS DEED</small>
              <b>{before?.deedNumber || 'Not available'}</b>
              <span>{date(before?.deedDate)}</span>
            </div>
            <div>
              <small>AFTER · CURRENT DEED</small>
              <b>{deed.deedNumber || '—'}</b>
              <span>{date(deed.deedDate)}</span>
            </div>
          </div>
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
                  <tr key={name} className={before && !equal(oldValue, newValue) ? 'changed' : ''}>
                    <th>{name}</th>
                    <td>{before ? display(oldValue) : '—'}</td>
                    <td>
                      {display(newValue)}
                      {before && !equal(oldValue, newValue) && <small>Changed</small>}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <h4>Stakeholder / shareholder changes</h4>
          <div className="deed-compare-scroll">
            <table className="deed-compare-table">
              <thead>
                <tr>
                  <th>Name</th>
                  <th>Shares before</th>
                  <th>Shares after</th>
                  <th>Change</th>
                </tr>
              </thead>
              <tbody>
                {keys.map(key => {
                  const old = oldRows.find((r: any) => personKey(r) === key),
                    next = newRows.find((r: any) => personKey(r) === key),
                    changed = old && next && stakeholderFields.some(f => !equal(old[f.key], next[f.key])),
                    status = !before
                      ? 'No baseline available'
                      : !old
                        ? 'Added'
                        : !next
                          ? 'Removed'
                          : changed
                            ? 'Changed'
                            : 'Unchanged';
                  return (
                    <tr key={key} className={before && status !== 'Unchanged' ? 'changed' : ''}>
                      <th>{personName(next || old)}</th>
                      <td>{old ? `${fmtPct(old.sharePercentage)}%` : '—'}</td>
                      <td>{next ? `${fmtPct(next.sharePercentage)}%` : '—'}</td>
                      <td>
                        {status}
                        {old && next && !equal(old.sharePercentage, next.sharePercentage) && (
                          <small>
                            {Number(next.sharePercentage) - Number(old.sharePercentage) > 0 ? '+' : ''}
                            {(Number(next.sharePercentage) - Number(old.sharePercentage)).toFixed(2)}%
                          </small>
                        )}
                      </td>
                    </tr>
                  );
                })}
                <tr>
                  <th>Total shares</th>
                  <td>
                    {before
                      ? `${oldRows.reduce((sum: number, r: any) => sum + Number(r.sharePercentage || 0), 0).toFixed(2)}%`
                      : '—'}
                  </td>
                  <td>
                    {newRows.reduce((sum: number, r: any) => sum + Number(r.sharePercentage || 0), 0).toFixed(2)}%
                  </td>
                  <td />
                </tr>
              </tbody>
            </table>
          </div>
          {keys.map(key => {
            const old = oldRows.find((r: any) => personKey(r) === key),
              next = newRows.find((r: any) => personKey(r) === key);
            return (
              <details className="deed-person-comparison" key={key}>
                <summary>Detail data · {personName(next || old)}</summary>
                <div className="deed-compare-scroll">
                  <table className="deed-compare-table">
                    <thead>
                      <tr>
                        <th>Field stakeholder</th>
                        <th>Before</th>
                        <th>After</th>
                      </tr>
                    </thead>
                    <tbody>
                      {stakeholderFields
                        .filter(f => String(old?.[f.key] ?? '') !== '' || String(next?.[f.key] ?? '') !== '')
                        .map(f => {
                          const show = (r: any) => {
                            if (!r) return '—';
                            const raw = r[f.key] ?? (f.key === 'cityRegency' ? r.city : undefined);
                            return formatFieldDisplayValue(f, raw, master) || '—';
                          };
                          return (
                            <tr
                              key={f.key}
                              className={before && !equal(old?.[f.key], next?.[f.key]) ? 'changed' : ''}
                            >
                              <th>{f.label}</th>
                              <td>{show(old)}</td>
                              <td>{show(next)}</td>
                            </tr>
                          );
                        })}
                    </tbody>
                  </table>
                </div>
              </details>
            );
          })}
        </div>
      </details>
    </section>
  );
}
