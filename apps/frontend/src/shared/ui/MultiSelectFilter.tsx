/**
 * MultiSelectFilter: a filter button that opens a popover with a checkbox list, optional search, Select all / Clear / Apply.
 * Replaces customers/components/MultiSelectFilter and activity/components/FilterDropdown.
 *
 * Props:
 *  - label: "Branch" (button reads "Branch: All" / "Branch: <one>" / "Branch: 3 selected")
 *  - noun: [one, many] for the list heading and counts, e.g. ['branch', 'branches']
 *  - options: string[] or {value, label?, count?}[] (count shown on the right when given)
 *  - selected: chosen values; empty means all
 *  - onChange(values): see applyMode
 *  - applyMode: 'live' (default, each click calls onChange) or 'draft' (clicks are collected and onChange is called on Apply/Clear; everything ticked counts as no filter)
 *  - searchable: true | false | number (show search when the list has at least that many options); default false
 *  - allLabel: text when nothing is chosen (default 'All')
 *  - wide: wider popover for long names
 *  - upperHeading: heading in capitals ("SELECT BRANCHES") instead of "Select branches"
 */
import {Search} from 'lucide-react';
import {useRef, useState} from 'react';
import {useClickOutside, useExclusivePopover} from '@/shared/lib/useClickOutside';
import {useEscapeKey} from '@/shared/lib/useEscapeKey';
import {useViewportPopoverPosition} from '@/shared/lib/useViewportPopoverPosition';
import './filters.css';

export type FilterOption = {value: string; label?: string; count?: number};

export function MultiSelectFilter({
  label,
  noun: [one, many],
  options,
  selected,
  onChange,
  applyMode = 'live',
  searchable = false,
  allLabel = 'All',
  wide,
  upperHeading,
}: {
  label: string;
  noun: [one: string, many: string];
  options: (string | FilterOption)[];
  selected: string[];
  onChange: (selected: string[]) => void;
  applyMode?: 'live' | 'draft';
  searchable?: boolean | number;
  allLabel?: string;
  wide?: boolean;
  upperHeading?: boolean;
}) {
  const [open, setOpen] = useState(false);
  const [search, setSearch] = useState('');
  const [draft, setDraft] = useState<string[]>([]);
  const ref = useRef<HTMLDivElement>(null);
  const panelRef = useRef<HTMLDivElement>(null);
  const popoverStyle = useViewportPopoverPosition(open, ref, panelRef, {
    fallbackWidth: wide ? 340 : 260,
    fallbackHeight: 340,
    minHeight: 200,
  });
  useClickOutside(ref, () => setOpen(false), open);
  useEscapeKey(() => setOpen(false), open);
  useExclusivePopover(open, () => setOpen(false));

  const opts: {value: string; label: string; count?: number}[] = options.map(o =>
    typeof o === 'string' ? {value: o, label: o} : {value: o.value, label: o.label ?? o.value, count: o.count},
  );
  const live = applyMode === 'live';
  const ticked = live ? selected : draft;
  const showSearch = searchable === true || (typeof searchable === 'number' && opts.length >= searchable);
  const q = search.trim().toLowerCase();
  const shown = q ? opts.filter(o => o.label.toLowerCase().includes(q)) : opts;

  const buttonText =
    selected.length === 0 ? allLabel : selected.length === 1 ? (opts.find(o => o.value === selected[0])?.label ?? selected[0]) : `${selected.length} selected`;

  const setTicked = (next: string[]) => (live ? onChange(next) : setDraft(next));
  const toggle = (value: string) => setTicked(ticked.includes(value) ? ticked.filter(v => v !== value) : [...ticked, value]);
  const finish = (values: string[]) => {
    onChange(values);
    setOpen(false);
  };

  return (
    <div className="app-table-select-wrapper" ref={ref}>
      <button
        type="button"
        className={`app-table-filter-select msf-button${selected.length ? ' is-active' : ''}`}
        aria-expanded={open}
        aria-haspopup="true"
        onClick={() => {
          setDraft(selected);
          setSearch('');
          setOpen(o => !o);
        }}
      >
        <span>
          {label}: {buttonText}
        </span>
      </button>

      {open && (
        <div ref={panelRef} className={`app-branch-dropdown-popover${wide ? ' msf-popover-wide' : ''}`} style={popoverStyle}>
          {showSearch && (
            <div className="app-branch-search">
              <Search size={13} className="app-branch-search-icon" />
              <input type="text" name="filterSearch" aria-label={`Search ${one}`} placeholder={`Search ${one}...`} value={search} onChange={e => setSearch(e.target.value)} autoFocus />
            </div>
          )}

          <div className="app-branch-popover-header">
            <span className="app-branch-header-title">{upperHeading ? `SELECT ${many.toUpperCase()}` : `Select ${many}`}</span>
            <button type="button" className="app-branch-header-select-all" onClick={() => setTicked(opts.map(o => o.value))}>
              Select all
            </button>
          </div>

          <div className="app-branch-list">
            {shown.map(o => {
              const checked = ticked.includes(o.value);
              return (
                <div key={o.value} className={`app-branch-item${checked ? ' checked' : ''}`} onClick={() => toggle(o.value)}>
                  <input type="checkbox" className="app-table-checkbox" checked={checked} readOnly tabIndex={-1} style={{margin: 0}} />
                  <span className="msf-option-name">{o.label}</span>
                  {o.count !== undefined && <span className="msf-option-count">{o.count}</span>}
                </div>
              );
            })}
            {!shown.length && <div className="msf-none">No {many} found</div>}
          </div>

          <div className="app-branch-popover-footer">
            <span className="app-branch-count">
              {ticked.length} {ticked.length === 1 ? one : many} selected
            </span>
            <div className="app-branch-actions">
              <button type="button" className="app-branch-clear-btn" onClick={() => (live ? onChange([]) : finish([]))}>
                Clear
              </button>
              <button
                type="button"
                className="app-branch-apply-btn"
                onClick={() => (live ? setOpen(false) : finish(draft.length === opts.length ? [] : draft))}
              >
                Apply
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
