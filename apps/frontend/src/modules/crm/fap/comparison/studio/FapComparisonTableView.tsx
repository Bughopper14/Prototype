/** Screens 2 & 3 of Redesign 2: Data comparison table with row hover "View on document" action. */
import {Fragment, useMemo, useState} from 'react';
import {AlertTriangle, CheckCircle2, ChevronDown, ChevronRight, Columns2, HelpCircle, Loader2} from 'lucide-react';
import {FapDiffActions} from '@/modules/crm/fap/comparison/studio/FapDiffActions';
import {FapVerificationRemarks} from '@/modules/crm/fap/comparison/studio/FapVerificationRemarks';
import {RerunOcrNotice} from '@/modules/crm/fap/components/RerunOcrNotice';
import {
  FAP_SECTIONS,
  FAP_SECTION_TITLES,
  subsectionOf,
  type ComparisonRow,
} from '@/modules/crm/fap/comparison/lib/fap-comparison-rows';
import {useDocumentsStudioContext} from '@/modules/crm/documents/components/studio/DocumentsContext';
import {plural} from '@/shared/lib/format';

/** Notes and comments can be long: they wrap and scroll inside their cell. */
const longText = (value: string) =>
  value.length > 80
    ? ({display: 'block', maxHeight: 96, overflow: 'auto', whiteSpace: 'pre-wrap', overflowWrap: 'anywhere'} as const)
    : undefined;

/** A column of the financial statements is named by its fiscal year when the form has one (the amounts of the column carry it in their label). */
function groupTitle(g: {name: string; rows: {row: ComparisonRow}[]}): string {
  const col = g.name.match(/^Financial statements, column (\d)$/);
  if (!col) return g.name;
  const year = g.rows.map(x => x.row.label.match(/ ((?:19|20)\d{2})$/)?.[1]).find(Boolean);
  return year ? `Financial statements ${year} (column ${col[1]})` : g.name;
}

export function FapComparisonTableView({
  rows,
  statusFilter,
  setStatusFilter,
  sectionFilter,
  setSectionFilter,
  onSelectRow,
  viewMode,
  setViewMode,
}: {
  rows: ComparisonRow[];
  statusFilter: 'all' | 'diff' | 'match';
  setStatusFilter: (v: 'all' | 'diff' | 'match') => void;
  sectionFilter: string;
  setSectionFilter: (v: string) => void;
  onSelectRow: (row: ComparisonRow) => void;
  viewMode: 'comparison' | 'side-by-side';
  setViewMode: (v: 'comparison' | 'side-by-side') => void;
}) {
  const {activeFile, activeItem, fapComparison, isFapOcrScanning} = useDocumentsStudioContext();

  const diffRows = rows.filter(r => r.status !== 'match');
  const matchRows = rows.filter(r => r.status === 'match');

  const visibleRows = rows.filter(r => {
    if (statusFilter === 'diff' && r.status === 'match') return false;
    if (statusFilter === 'match' && r.status !== 'match') return false;
    if (sectionFilter !== 'all' && r.sectionId !== sectionFilter) return false;
    return true;
  });

  const notedOnly = !fapComparison?.hasDifferences && (fapComparison?.notedDiffs?.length || 0) > 0;
  const totalDiffCount = diffRows.length;

  // Sections of the form, each with its sub-sections (Shareholder 1, Project 2, Fixed assets ...). The counts cover every row of the group;
  // only the rows that pass the filters are listed.
  const [closedSections, setClosedSections] = useState<Set<string>>(new Set());
  const [groupOverride, setGroupOverride] = useState<Record<string, boolean>>({});
  const sections = useMemo(() => {
    const visible = new Set(visibleRows.map(r => r.field));
    return FAP_SECTIONS.map(sec => {
      const own = rows.filter(r => r.sectionId === sec.id);
      const groups: {name: string; rows: {row: ComparisonRow; short: string}[]; diff: number; empty: boolean}[] = [];
      for (const row of own) {
        const {group, short} = subsectionOf(row);
        let g = groups.find(x => x.name === group);
        if (!g) groups.push((g = {name: group, rows: [], diff: 0, empty: true}));
        g.rows.push({row, short});
        if (row.status !== 'match') g.diff++;
        if (row.systemValue || row.ocrValue) g.empty = false;
      }
      // the rows of the main field list first, then the sub-sections in the order of the form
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
      {/* Toolbar: Data comparison | Side by side   ---   All | Differences | Match   Section: All */}
      <div className="fap-r2-toolbar">
        <div className="fap-r2-seg" role="tablist" aria-label="Document view mode">
          <button
            type="button"
            role="tab"
            aria-selected={viewMode === 'comparison'}
            className={viewMode === 'comparison' ? 'on' : ''}
            onClick={() => setViewMode('comparison')}
          >
            Data comparison
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={viewMode === 'side-by-side'}
            className={viewMode === 'side-by-side' ? 'on' : ''}
            onClick={() => setViewMode('side-by-side')}
          >
            Side by side
          </button>
        </div>

        <div className="fap-r2-toolbar-right">
          <div className="fap-r2-seg" role="tablist" aria-label="Filter comparison rows">
            <button
              type="button"
              className={statusFilter === 'all' ? 'on' : ''}
              onClick={() => setStatusFilter('all')}
            >
              All {rows.length}
            </button>
            <button
              type="button"
              className={statusFilter === 'diff' ? 'on' : ''}
              onClick={() => setStatusFilter('diff')}
            >
              Differences {totalDiffCount}
            </button>
            <button
              type="button"
              className={statusFilter === 'match' ? 'on' : ''}
              onClick={() => setStatusFilter('match')}
            >
              Match {matchRows.length}
            </button>
          </div>

          <div className="fap-r2-section-select">
            <span>Section:</span>
            <select name="sectionFilter"
              aria-label="Filter by section"
              value={sectionFilter}
              onChange={e => setSectionFilter(e.target.value)}
            >
              <option value="all">All</option>
              {FAP_SECTIONS.map(sec => (
                <option key={sec.id} value={sec.id}>
                  {sec.shortLabel}
                </option>
              ))}
            </select>
          </div>
        </div>
      </div>

      {/* Scanning banner */}
      {isFapOcrScanning && (
        <div className="fap-r2-banner info">
          <div className="fap-r2-banner-left">
            <Loader2 size={16} className="spin" />
            <span>
              <strong>Reading signed FAP form with OCR…</strong> Comparison results will appear here automatically.
            </span>
          </div>
        </div>
      )}

      {/* Earlier file without comparison */}
      {!isFapOcrScanning && !fapComparison && activeFile && activeFile.isCurrent === false && (
        <div className="fap-r2-banner warn">
          <div className="fap-r2-banner-left">
            <AlertTriangle size={16} />
            <span>
              <strong>Earlier file:</strong> {activeFile.fileName} was never compared. An earlier file is not scanned again (it would be compared with the data of today).
            </span>
          </div>
        </div>
      )}

      {fapComparison?.needsRerun && <RerunOcrNotice documentName="FAP" inApproval={!!activeItem?.chk?.replaceLocked} />}

      {!isFapOcrScanning && fapComparison && !fapComparison.comparedSheet && fapComparison.status !== 'processing' && (
        <div className="fap-r2-banner info">
          <div className="fap-r2-banner-left">
            <HelpCircle size={16} />
            <span>This comparison covers the main fields only. Scans made from now on compare every field of the form.</span>
          </div>
        </div>
      )}

      {fapComparison?.isCurrent === false && (
        <div className="fap-r2-banner warn">
          <div className="fap-r2-banner-left">
            <AlertTriangle size={16} />
            <span>
              <strong>Earlier file:</strong> This comparison is kept as history and cannot be approved or edited.
            </span>
          </div>
        </div>
      )}

      {/* Main summary notice banner (matches SVG amber banner) */}
      {!isFapOcrScanning && fapComparison && (
        totalDiffCount > 0 ? (
          <div className="fap-r2-banner warn">
            <div className="fap-r2-banner-left">
              <HelpCircle size={16} />
              <span>
                <strong>{plural(totalDiffCount, 'difference')}</strong>{' '}
                {notedOnly
                  ? `between system data and the signed form ${totalDiffCount === 1 ? 'was' : 'were'} noted${fapComparison.reviewedBy ? ` by ${fapComparison.reviewedBy}` : ''}. System data was not changed.`
                  : `between system data and the signed form ${totalDiffCount === 1 ? 'was' : 'were'} detected. Review or note ${totalDiffCount === 1 ? 'the difference' : 'differences'} below.`}
              </span>
            </div>
            <span className="fap-r2-banner-hint">Click a row to see it on both documents</span>
          </div>
        ) : (
          <div className="fap-r2-banner success">
            <div className="fap-r2-banner-left">
              <CheckCircle2 size={16} />
              <span>
                <strong>All fields match</strong> between system data and the signed FAP form.
              </span>
            </div>
            <span className="fap-r2-banner-hint">Click a row to see it on both documents</span>
          </div>
        )
      )}

      {/* 5-column comparison table */}
      {fapComparison && (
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
                          <button
                            type="button"
                            className="fap-r2-sec-toggle"
                            aria-expanded={sectionOpen}
                            onClick={() => toggleSection(sec.id)}
                          >
                            {sectionOpen ? <ChevronDown size={15} /> : <ChevronRight size={15} />}
                            <span className="fap-r2-sec-title">{FAP_SECTION_TITLES[sec.id] || sec.shortLabel}</span>
                            <span className="fap-r2-count">{total} fields</span>
                            {diff > 0 ? (
                              <span className="fap-r2-count diff">{diff} {diff === 1 ? 'difference' : 'differences'}</span>
                            ) : (
                              <span className="fap-r2-count ok">All match</span>
                            )}
                          </button>
                        </td>
                      </tr>
                      {sectionOpen &&
                        groups.map(g => {
                          const gKey = `${sec.id}|${g.name}`;
                          // a sub-section with nothing in it on either side (Shareholder 6 of 8 ...) starts folded; the difference filter starts all open; a click always wins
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
                                      <span>{groupTitle(g)}</span>
                                      {g.empty && g.diff === 0 && <span className="fap-r2-count muted">Empty</span>}
                                      {g.diff > 0 && (
                                        <span className="fap-r2-count diff">{g.diff} {g.diff === 1 ? 'difference' : 'differences'}</span>
                                      )}
                                    </button>
                                  </td>
                                </tr>
                              )}
                              {groupOpen &&
                                shown.map(({row, short}) => {
                                  const sysDisplay = row.systemValue;
                                  const ocrDisplay = row.ocrValue;
                                  return (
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
                                        {sysDisplay ? (
                                          <span className="fap-r2-sys-val" style={longText(sysDisplay)}>{sysDisplay}</span>
                                        ) : (
                                          <span className="fap-r2-empty-val">Empty</span>
                                        )}
                                      </td>
                                      <td title={row.ocrValue || undefined}>
                                        {row.status === 'match' ? (
                                          ocrDisplay ? (
                                            <span className="fap-r2-sys-val" style={longText(ocrDisplay)}>{ocrDisplay}</span>
                                          ) : (
                                            <span className="fap-r2-empty-val">Empty</span>
                                          )
                                        ) : ocrDisplay ? (
                                          <span className="fap-r2-ocr-chip diff" style={longText(ocrDisplay)}>{ocrDisplay}</span>
                                        ) : (
                                          <span className="fap-r2-empty-val">Empty</span>
                                        )}
                                      </td>
                                      <td style={{textAlign: 'right'}}>
                                        <span className="fap-r2-status-cell">
                                          <span className={`fap-r2-status-pill ${row.status}`}>
                                            {row.status === 'noted' ? 'Noted' : row.status === 'match' ? 'Match' : 'Different'}
                                          </span>
                                          <span className="fap-r2-view-btn">
                                            <Columns2 size={13} /> View on document
                                          </span>
                                        </span>
                                      </td>
                                    </tr>
                                  );
                                })}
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

      {/* Remarks & approval actions (kept cleanly below the table so existing review workflow works unchanged) */}
      {fapComparison && (
        <div className="fap-r2-review-footer">
          <FapVerificationRemarks />
          <FapDiffActions />
        </div>
      )}
    </div>
  );
}
