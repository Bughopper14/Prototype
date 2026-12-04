import {Download} from 'lucide-react';

/** Shared selection badge + Export selected / Export CSV buttons for all Master Data & Approval tables. */
export function MasterExportActions({
  selectedCount,
  totalVisibleCount,
  onClearSelection,
  onExportSelected,
  onExportAll,
}: {
  selectedCount: number;
  totalVisibleCount: number;
  onClearSelection: () => void;
  onExportSelected: () => void;
  onExportAll: () => void;
}) {
  return (
    <div className="master-export-actions">
      {selectedCount > 0 && (
        <>
          <span className="master-selection-pill">
            <span>{selectedCount} selected</span>
            <button type="button" className="master-selection-clear" onClick={onClearSelection}>
              Clear
            </button>
          </span>

          <button
            type="button"
            className="master-export-btn master-export-selected-btn has-selection"
            onClick={onExportSelected}
            title={`Export ${selectedCount} selected rows`}
          >
            <Download size={14} />
            <span>{`Export selected (${selectedCount})`}</span>
          </button>
        </>
      )}

      <button
        type="button"
        className="master-export-btn"
        onClick={onExportAll}
        disabled={totalVisibleCount === 0}
        title="Export all visible rows"
      >
        <Download size={14} />
        <span>Export</span>
      </button>
    </div>
  );
}
