/** A multi-select filter of a list toolbar: a button that opens a checkbox list, looking like the application list's. */
import '@/modules/crm/applications/components/ApplicationTable.css';
import {Search} from 'lucide-react';
import {useEffect, useRef, useState} from 'react';

interface MultiSelectFilterProps {
  /** The button label, as in "Branch: All". */
  label: string;
  /** What is counted at the foot of the list: ["branch", "branches"]. */
  noun: [one: string, many: string];
  /** The values to choose from. */
  options: string[];
  /** The chosen values; empty means all. */
  selected: string[];
  onChange: (selected: string[]) => void;
  /** Adds a search box on top, for long lists. */
  searchable?: boolean;
}

export function MultiSelectFilter({label, noun: [one, many], options, selected, onChange, searchable}: MultiSelectFilterProps) {
  const [open, setOpen] = useState(false);
  const [search, setSearch] = useState('');
  const popoverRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    const onDocClick = (e: MouseEvent) => {
      if (popoverRef.current && !popoverRef.current.contains(e.target as Node)) {
        setOpen(false);
      }
    };
    document.addEventListener('mousedown', onDocClick);
    return () => document.removeEventListener('mousedown', onDocClick);
  }, [open]);

  const q = search.trim().toLowerCase();
  const displayed = q ? options.filter(option => option.toLowerCase().includes(q)) : options;
  const buttonLabel =
    selected.length === 0
      ? `${label}: All`
      : selected.length === 1
        ? `${label}: ${selected[0]}`
        : `${label}: ${selected.length} selected`;

  const toggle = (option: string) =>
    onChange(selected.includes(option) ? selected.filter(s => s !== option) : [...selected, option]);

  return (
    <div className="app-table-select-wrapper" ref={popoverRef}>
      <button
        type="button"
        className={`app-table-filter-select ${selected.length > 0 ? 'is-active' : ''}`}
        onClick={() => {
          setSearch('');
          setOpen(o => !o);
        }}
      >
        <span>{buttonLabel}</span>
      </button>

      {open && (
        <div className="app-branch-dropdown-popover">
          {searchable && (
            <div className="app-branch-search">
              <Search size={13} className="app-branch-search-icon" />
              <input
                type="text"
                placeholder={`Search ${one}...`}
                value={search}
                onChange={e => setSearch(e.target.value)}
                autoFocus
              />
            </div>
          )}

          <div className="app-branch-popover-header">
            <span className="app-branch-header-title">SELECT {many.toUpperCase()}</span>
            <button type="button" className="app-branch-header-select-all" onClick={() => onChange(options)}>
              Select all
            </button>
          </div>

          <div className="app-branch-list">
            {displayed.map(option => {
              const isChecked = selected.includes(option);
              return (
                <div
                  key={option}
                  className={`app-branch-item ${isChecked ? 'checked' : ''}`}
                  onClick={() => toggle(option)}
                >
                  <input
                    type="checkbox"
                    className="app-table-checkbox"
                    checked={isChecked}
                    onChange={() => {}}
                    style={{margin: 0}}
                  />
                  <span>{option}</span>
                </div>
              );
            })}
            {!displayed.length && (
              <div style={{fontSize: '11px', color: '#94a3b8', padding: '8px 0', textAlign: 'center'}}>
                No {many} found
              </div>
            )}
          </div>

          <div className="app-branch-popover-footer">
            <span className="app-branch-count">
              {selected.length} {selected.length === 1 ? one : many} selected
            </span>
            <div className="app-branch-actions">
              <button type="button" className="app-branch-clear-btn" onClick={() => onChange([])}>
                Clear
              </button>
              <button type="button" className="app-branch-apply-btn" onClick={() => setOpen(false)}>
                Apply
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
