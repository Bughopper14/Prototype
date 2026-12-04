/**
 * One filter of the activity toolbar, looking like the filters of the application list (same classes): a button that opens a list with
 * checkboxes, applied with Apply. Nothing ticked means everything.
 */
import '@/modules/crm/applications/components/ApplicationTable.css';
import {Search} from 'lucide-react';
import {useEffect, useRef, useState} from 'react';

export interface FilterOption {
  value: string;
  label: string;
  /** How many entries this option has under the other filters. */
  count: number;
}

/** A list this long gets its own search box. */
const SEARCH_FROM = 6;

interface FilterDropdownProps {
  /** "Stage", shown on the button as "Stage: All". */
  label: string;
  /** "stages", for the heading of the list. */
  plural: string;
  /** What the button says when nothing is ticked. */
  all?: string;
  options: FilterOption[];
  selected: string[];
  onApply: (values: string[]) => void;
  /** A wider list, for long option names. */
  wide?: boolean;
}

export function FilterDropdown({label, plural, all = 'All', options, selected, onApply, wide}: FilterDropdownProps) {
  const [open, setOpen] = useState(false);
  const [ticked, setTicked] = useState<Set<string>>(new Set());
  const [search, setSearch] = useState('');
  const ref = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    const close = (event: MouseEvent) => {
      if (ref.current && !ref.current.contains(event.target as Node)) setOpen(false);
    };
    document.addEventListener('mousedown', close);
    return () => document.removeEventListener('mousedown', close);
  }, [open]);

  const toggleOpen = () => {
    setTicked(new Set(selected));
    setSearch('');
    setOpen(value => !value);
  };
  const flip = (value: string) =>
    setTicked(previous => {
      const next = new Set(previous);
      if (!next.delete(value)) next.add(value);
      return next;
    });
  const apply = (values: string[]) => {
    onApply(values);
    setOpen(false);
  };

  const chosen = selected.length === 0 ? all : selected.length === 1 ? options.find(o => o.value === selected[0])?.label || selected[0] : `${selected.length} selected`;
  const listed = options.filter(o => o.label.toLowerCase().includes(search.trim().toLowerCase()));

  return (
    <div className="app-table-select-wrapper" ref={ref}>
      <button type="button" className={`app-table-filter-select af-filter-button${selected.length ? ' is-active' : ''}`} aria-expanded={open} onClick={toggleOpen}>
        <span>
          {label}: {chosen}
        </span>
      </button>

      {open && (
        <div className={`app-branch-dropdown-popover${wide ? ' af-popover-wide' : ''}`}>
          {options.length >= SEARCH_FROM && (
            <div className="app-branch-search">
              <Search size={13} className="app-branch-search-icon" />
              <input type="text" placeholder={`Search ${label.toLowerCase()}...`} value={search} onChange={e => setSearch(e.target.value)} autoFocus />
            </div>
          )}

          <div className="app-branch-popover-header">
            <span className="app-branch-header-title">Select {plural}</span>
            <button type="button" className="app-branch-header-select-all" onClick={() => setTicked(new Set(options.map(o => o.value)))}>
              Select all
            </button>
          </div>

          <div className="app-branch-list">
            {listed.map(o => (
              <div key={o.value} className={`app-branch-item${ticked.has(o.value) ? ' checked' : ''}`} onClick={() => flip(o.value)}>
                <input type="checkbox" className="app-table-checkbox" checked={ticked.has(o.value)} readOnly style={{margin: 0}} />
                <span className="af-option-name">{o.label}</span>
                <span className="af-option-count">{o.count}</span>
              </div>
            ))}
            {!listed.length && <div className="af-option-none">Nothing found</div>}
          </div>

          <div className="app-branch-popover-footer">
            <span className="app-branch-count">{ticked.size} selected</span>
            <div className="app-branch-actions">
              <button type="button" className="app-branch-clear-btn" onClick={() => apply([])}>
                Clear
              </button>
              {/* everything ticked is the same as no filter */}
              <button type="button" className="app-branch-apply-btn" onClick={() => apply(ticked.size === options.length ? [] : [...ticked])}>
                Apply
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
