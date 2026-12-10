/**
 * Pagination: "Rows per page" selector plus previous / numbered / next buttons (same look as the application list).
 * Replaces the copies in ApplicationTable, CustomerDirectory and ChecklistTable.
 *
 * Props:
 *  - total: number of rows
 *  - page: current page, 0 based (ChecklistTable uses 1 based: pass page - 1 and add 1 in onPage)
 *  - pageSize: number, or 'ALL' (then include 'ALL' in pageSizes; it shows as "All" and there is one page)
 *  - pageSizes: choices, default [10, 25, 50, 100]
 *  - onPage(page0), onPageSize(size): the page is NOT reset here; the caller resets to the first page in onPageSize
 *  - className: extra class on the root
 *  - hidePagesWhenSingle: hide the page buttons when there is only one page (ChecklistTable behaviour)
 *  - showPageSize: false hides the selector
 */
import {ChevronLeft, ChevronRight} from 'lucide-react';
import './pagination.css';

export type PageSize = number | 'ALL';

/** Number of pages for a total and a page size (at least 1). Pure. */
export function pageCount(total: number, pageSize: PageSize): number {
  if (pageSize === 'ALL' || pageSize <= 0) return 1;
  return Math.max(1, Math.ceil(total / pageSize));
}

/** Page numbers to show (0 based): all when 5 or fewer, else first, last and the neighbours of the current one. Pure. */
export function visiblePages(pages: number, current: number): number[] {
  return Array.from({length: pages}, (_, i) => i).filter(p => pages <= 5 || p === 0 || p === pages - 1 || Math.abs(p - current) <= 1);
}

export function Pagination({
  total,
  page,
  pageSize,
  pageSizes = [10, 25, 50, 100],
  onPage,
  onPageSize,
  className = '',
  hidePagesWhenSingle = false,
  showPageSize = true,
}: {
  total: number;
  page: number;
  pageSize: PageSize;
  pageSizes?: PageSize[];
  onPage: (page: number) => void;
  onPageSize: (size: PageSize) => void;
  className?: string;
  hidePagesWhenSingle?: boolean;
  showPageSize?: boolean;
}) {
  const pages = pageCount(total, pageSize);
  const current = Math.min(Math.max(0, page), pages - 1);
  const list = visiblePages(pages, current);

  return (
    <div className={`app-table-pagination ${className}`.trim()}>
      {showPageSize && (
        <div className="app-table-rows-per-page">
          <span>Rows per page</span>
          <select
            className="app-table-rows-select"
            name="rowsPerPage"
            aria-label="Rows per page"
            value={String(pageSize)}
            onChange={e => onPageSize(e.target.value === 'ALL' ? 'ALL' : Number(e.target.value))}
          >
            {pageSizes.map(s => (
              <option key={String(s)} value={String(s)}>
                {s === 'ALL' ? 'All' : s}
              </option>
            ))}
          </select>
        </div>
      )}

      {!(hidePagesWhenSingle && pages <= 1) && (
        <div className="app-table-page-nav">
          <button type="button" className="app-table-page-btn" disabled={current === 0} onClick={() => onPage(current - 1)} aria-label="Previous page">
            <ChevronLeft size={14} />
          </button>
          {list.map((p, idx) => {
            const prev = list[idx - 1];
            return (
              <span key={p} style={{display: 'inline-flex', alignItems: 'center'}}>
                {prev !== undefined && p - prev > 1 && <span style={{padding: '0 4px', color: '#94a3b8'}}>…</span>}
                <button
                  type="button"
                  className={`app-table-page-btn ${p === current ? 'active' : ''}`}
                  aria-current={p === current ? 'page' : undefined}
                  onClick={() => onPage(p)}
                >
                  {p + 1}
                </button>
              </span>
            );
          })}
          <button type="button" className="app-table-page-btn" disabled={current >= pages - 1} onClick={() => onPage(current + 1)} aria-label="Next page">
            <ChevronRight size={14} />
          </button>
        </div>
      )}
    </div>
  );
}
