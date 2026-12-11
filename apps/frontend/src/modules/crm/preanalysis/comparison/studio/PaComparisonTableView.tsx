/** The Pre-analysis data comparison table: FIELD / SYSTEM DATA / SIGNED FORM (OCR) / STATUS by section, with "View on document" on each row (the counterpart of FapComparisonTableView). */
import {Fragment, useMemo, useState} from 'react';
import {AlertTriangle, CheckCircle2, ChevronDown, ChevronRight, Columns2, HelpCircle, Loader2} from 'lucide-react';
import {PaStatusPill} from '@/modules/crm/preanalysis/comparison/studio/PaStatusPill';
import {PaDiffActions} from '@/modules/crm/preanalysis/comparison/studio/PaDiffActions';
import {PaVerificationRemarks} from '@/modules/crm/preanalysis/comparison/studio/PaVerificationRemarks';
import {usePaStudio} from '@/modules/crm/preanalysis/comparison/hooks/PaComparisonContext';
import {PA_SECTIONS, paSubsectionOf, type PaRow} from '@/modules/crm/preanalysis/comparison/lib/pa-comparison-rows';
import {paSectionHeading} from '@/modules/crm/preanalysis/lib/pa-section-names';

/** Notes and comments can be long: they wrap and scroll inside their cell. */
const longText = (value: string) =>
  value.length > 80
    ? ({display: 'block', maxHeight: 96, overflow: 'auto', whiteSpace: 'pre-wrap', overflowWrap: 'anywhere'} as const)
    : undefined;

export function PaComparisonTableView({
  rows,
  statusFilter,
  setStatusFilter,
  sectionFilter,
  setSectionFilter,
  onSelectRow,
  viewMode,
  setViewMode,
}: {
  rows: PaRow[];
  statusFilter: 'all' | 'diff' | 'match';
  setStatusFilter: (v: 'all' | 'diff' | 'match') => void;
  sectionFilter: string;
  setSectionFilter: (v: string) => void;
  onSelectRow: (row: PaRow) => void;
  viewMode: 'comparison' | 'side-by-side';
  setViewMode: (v: 'comparison' | 'side-by-side') => void;
}) {
  const {comparison, scanning: scanningNow, stillReading, reload, activeFile} = usePaStudio();
  const scanning = scanningNow || stillReading;

  const notReadCount = rows.filter(r => r.status !== 'match' && r.detail === 'NOT_READ').length;
  const matchRows = rows.filter(r => r.status === 'match');
  const totalDiffCount = rows.length - matchRows.length;
  const visibleRows = rows.filter(r => {
    if (statusFilter === 'diff' && r.status === 'match') return false;
    if (statusFilter === 'match' && r.status !== 'match') return false;
    if (sectionFilter !== 'all' && r.sectionId !== sectionFilter) return false;
    return true;
  });
  const notedOnly = !comparison?.hasDifferences && (comparison?.notedDiffs?.length || 0) > 0;

  // Sections of the document, each with its sub-sections (Milestone 2, Unit 1, SLIK 1 ...). The counts cover every row of the group; only the rows that pass the filters are listed.
  const [closedSections, setClosedSections] = useState<Set<string>>(new Set());
  const [groupOverride, setGroupOverride] = useState<Record<string, boolean>>({});
  const sections = useMemo(() => {
    const visible = new Set(visibleRows.map(r => r.field));
    return PA_SECTIONS.map(sec => {
      const own = rows.filter(r => r.sectionId === sec.id);
      const groups: {name: string; rows: {row: PaRow; short: string}[]; diff: number; empty: boolean}[] = [];
      for (const row of own) {
        const {group, short} = paSubsectionOf(row);
        let g = groups.find(x => x.name === group);
        if (!g) groups.push((g = {name: group, rows: [], diff: 0, empty: true}));
        g.rows.push({row, short});
        if (row.status !== 'match') g.diff++;
        if (row.systemValue || row.ocrValue) g.empty = false;
      }
      // the rows of the main field list first, then the sub-sections in the order of the document
      groups.sort((a, b) => Number(!!a.name) - Number(!!b.name));
      return {
        sec,
        total: own.length,
        diff: own.filter(r => r.status !== 'match').length,
        groups: groups.filter(g => g.rows.some(x => visible.has(x.row.field))),
        visible,
      };
    }).filter(s => s.groups.length > 0);
  }, [rows, visibleRows]);
  const toggleSection = (id: string) =>
    setClosedSections(prev => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });

  return (
    <div className="fap-r2-section">
      <div className="fap-r2-toolbar">
        <div className="fap-r2-seg" role="tablist" aria-label="Document view mode">
          <button type="button" role="tab" aria-selected={viewMode === 'comparison'} className={viewMode === 'comparison' ? 'on' : ''} onClick={() => setViewMode('comparison')}>
            Data comparison
          </button>
          <button type="button" role="tab" aria-selected={viewMode === 'side-by-side'} className={viewMode === 'side-by-side' ? 'on' : ''} onClick={() => setViewMode('side-by-side')}>
            Side by side
          </button>
        </div>

        <div className="fap-r2-toolbar-right">
          <div className="fap-r2-seg" role="tablist" aria-label="Filter comparison rows">
            <button type="button" className={statusFilter === 'all' ? 'on' : ''} onClick={() => setStatusFilter('all')}>
              All {rows.length}
            </button>
            <button type="button" className={statusFilter === 'diff' ? 'on' : ''} onClick={() => setStatusFilter('diff')}>
              Differences {totalDiffCount}
            </button>
            <button type="button" className={statusFilter === 'match' ? 'on' : ''} onClick={() => setStatusFilter('match')}>
              Match {matchRows.length}
            </button>
          </div>

          <div className="fap-r2-section-select">
            <span>Section:</span>
            <select name="sectionFilter" aria-label="Filter by section" value={sectionFilter} onChange={e => setSectionFilter(e.target.value)}>
              <option value="all">All</option>
              {PA_SECTIONS.map(sec => (
                <option key={sec.id} value={sec.id}>
                  {sec.shortLabel}
                </option>
              ))}
            </select>
          </div>
        </div>
      </div>

      {stillReading && (
        <div className="fap-r2-banner warn">
          <div className="fap-r2-banner-left">
            <AlertTriangle size={16} style={{flexShrink: 0}} />
            <span>
              <strong>Still reading the signed Pre-analysis document.</strong> This is taking longer than usual. The scan is not lost: check again in a moment.
            </span>
          </div>
          <button type="button" className="fap-r2-btn-outline compact" onClick={reload}>
            Check again
          </button>
        </div>
      )}

      {scanningNow && (
        <div className="fap-r2-banner info">
          <div className="fap-r2-banner-left">
            <Loader2 size={16} className="spin" />
            <span>
              <strong>Reading the signed Pre-analysis document with OCR…</strong> Comparison results will appear here automatically.
            </span>
          </div>
        </div>
      )}

      {!scanning && !comparison && activeFile && activeFile.isCurrent === false && (
        <div className="fap-r2-banner warn">
          <div className="fap-r2-banner-left">
            <AlertTriangle size={16} />
            <span>
              <strong>Earlier file:</strong> {activeFile.fileName} was never compared. An earlier file is not scanned again (it would be compared with the data of today).
            </span>
          </div>
        </div>
      )}

      {!scanning && !comparison && activeFile && activeFile.isCurrent !== false && (
        <div className="fap-r2-banner info">
          <div className="fap-r2-banner-left">
            <HelpCircle size={16} />
            <span>
              <strong>No comparison yet.</strong> Use Re-scan OCR to compare this file with the system data.
            </span>
          </div>
        </div>
      )}

      {comparison?.needsRerun && (
        <div className="fap-r2-banner warn">
          <div className="fap-r2-banner-left">
            <AlertTriangle size={16} style={{flexShrink: 0}} />
            <span>
              <strong>The form data changed after this file was uploaded.</strong> The results below compare the file with the data from the upload and may be
              out of date. Upload the signed Pre-analysis document again to compare with the current data.
            </span>
          </div>
        </div>
      )}

      {comparison?.isCurrent === false && (
        <div className="fap-r2-banner warn">
          <div className="fap-r2-banner-left">
            <AlertTriangle size={16} />
            <span>
              <strong>Earlier file:</strong> This comparison is kept as history and cannot be approved or edited.
            </span>
          </div>
        </div>
      )}

      {!scanning && comparison && notReadCount > 0 && (
        <div className="fap-r2-banner info">
          <div className="fap-r2-banner-left">
            <HelpCircle size={16} />
            <span>
              <strong>{notReadCount} {notReadCount === 1 ? 'field' : 'fields'} could not be read</strong> from the signed document. They are listed as Not read and are not counted as matches.
            </span>
          </div>
        </div>
      )}

      {!scanning &&
        comparison &&
        (totalDiffCount > 0 ? (
          <div className="fap-r2-banner warn">
            <div className="fap-r2-banner-left">
              <HelpCircle size={16} />
              <span>
                <strong>{totalDiffCount} differences</strong>{' '}
                {notedOnly
                  ? `between system data and the signed form were noted${comparison.reviewedBy ? ` by ${comparison.reviewedBy}` : ''}. System data was not changed.`
                  : 'between system data and the signed form were detected. Review or note differences below.'}
              </span>
            </div>
            <span className="fap-r2-banner-hint">Click a row to see it on both documents</span>
          </div>
        ) : (
          <div className="fap-r2-banner success">
            <div className="fap-r2-banner-left">
              <CheckCircle2 size={16} />
              <span>
                <strong>All fields match</strong> between system data and the signed Pre-analysis document.
              </span>
            </div>
            <span className="fap-r2-banner-hint">Click a row to see it on both documents</span>
          </div>
        ))}

      {comparison && !(scanning && rows.length === 0) && (
        <div className="fap-r2-table-card">
          <div className="fap-r2-table-scroll">
            <table className="fap-r2-table">
              <thead>
                <tr>
                  <th style={{width: '28%'}}>FIELD</th>
                  <th style={{width: '29%'}}>SYSTEM DATA</th>
                  <th style={{width: '29%'}}>SIGNED FORM (OCR)</th>
                  <th style={{width: '14%', textAlign: 'right'}}>STATUS</th>
                </tr>
              </thead>
              <tbody>
                {sections.map(({sec, total, diff, groups, visible}) => {
                  const sectionOpen = !closedSections.has(sec.id);
                  return (
                    <Fragment key={sec.id}>
                      <tr className="fap-r2-sec-head">
                        <td colSpan={4}>
                          <button type="button" className="fap-r2-sec-toggle" aria-expanded={sectionOpen} onClick={() => toggleSection(sec.id)}>
                            {sectionOpen ? <ChevronDown size={15} /> : <ChevronRight size={15} />}
                            <span className="fap-r2-sec-title">{paSectionHeading(sec.id)}</span>
                            <span className="fap-r2-count">
                              {total} {total === 1 ? 'field' : 'fields'}
                            </span>
                            {diff > 0 ? (
                              <span className="fap-r2-count diff">
                                {diff} {diff === 1 ? 'difference' : 'differences'}
                              </span>
                            ) : (
                              <span className="fap-r2-count ok">All match</span>
                            )}
                          </button>
                        </td>
                      </tr>
                      {sectionOpen &&
                        groups.map(g => {
                          const gKey = `${sec.id}|${g.name}`;
                          // a sub-section with nothing in it on either side starts folded; the difference filter starts all open; a click always wins
                          const groupOpen = groupOverride[gKey] ?? (statusFilter === 'diff' ? true : !(g.empty && g.diff === 0));
                          const shown = g.rows.filter(x => visible.has(x.row.field));
                          return (
                            <Fragment key={gKey}>
                              {g.name && (
                                <tr className="fap-r2-grp-head">
                                  <td colSpan={4}>
                                    <button
                                      type="button"
                                      className="fap-r2-grp-toggle"
                                      aria-expanded={groupOpen}
                                      onClick={() => setGroupOverride(prev => ({...prev, [gKey]: !groupOpen}))}
                                    >
                                      {groupOpen ? <ChevronDown size={13} /> : <ChevronRight size={13} />}
                                      <span>{g.name}</span>
                                      {g.empty && g.diff === 0 && <span className="fap-r2-count muted">Empty</span>}
                                      {g.diff > 0 && (
                                        <span className="fap-r2-count diff">
                                          {g.diff} {g.diff === 1 ? 'difference' : 'differences'}
                                        </span>
                                      )}
                                    </button>
                                  </td>
                                </tr>
                              )}
                              {groupOpen &&
                                shown.map(({row, short}) => (
                                  <tr
                                    key={row.field}
                                    className={`fap-r2-row${g.name ? ' in-group' : ''}`}
                                    onClick={() => onSelectRow(row)}
                                    tabIndex={0}
                                    onKeyDown={e => {
                                      if (e.key === 'Enter' || e.key === ' ') {
                                        e.preventDefault();
                                        onSelectRow(row);
                                      }
                                    }}
                                  >
                                    <td>
                                      <div className="fap-r2-field-label">{short}</div>
                                    </td>
                                    <td title={row.systemValue || undefined}>
                                      {row.systemValue ? <span className="fap-r2-sys-val" style={longText(row.systemValue)}>{row.systemValue}</span> : <span className="fap-r2-empty-val">Empty</span>}
                                    </td>
                                    <td title={row.ocrValue || undefined}>
                                      {row.status === 'match' ? (
                                        row.ocrValue ? <span className="fap-r2-sys-val" style={longText(row.ocrValue)}>{row.ocrValue}</span> : <span className="fap-r2-empty-val">Empty</span>
                                      ) : row.ocrValue ? (
                                        <span className="fap-r2-ocr-chip diff" style={longText(row.ocrValue)}>{row.ocrValue}</span>
                                      ) : (
                                        row.detail === 'NOT_READ' ? <span className="fap-r2-ocr-chip missing">Not read</span> : <span className="fap-r2-empty-val">Empty</span>
                                      )}
                                    </td>
                                    <td style={{textAlign: 'right'}}>
                                      <span className="fap-r2-status-cell">
                                        <PaStatusPill row={row} />
                                        <span className="fap-r2-view-btn">
                                          <Columns2 size={13} /> View on document
                                        </span>
                                      </span>
                                    </td>
                                  </tr>
                                ))}
                            </Fragment>
                          );
                        })}
                    </Fragment>
                  );
                })}

                {visibleRows.length === 0 && (
                  <tr>
                    <td colSpan={4} className="fap-r2-table-empty">
                      No fields match the current filter.
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {comparison && (
        <div className="fap-r2-review-footer">
          <PaVerificationRemarks />
          <PaDiffActions />
        </div>
      )}
    </div>
  );
}
