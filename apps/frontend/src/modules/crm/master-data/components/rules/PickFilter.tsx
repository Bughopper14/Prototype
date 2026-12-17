/**
 * PickFilter: a filter button where several can be ticked (nothing ticked: all) for Master Data lists (Form Field Rules > input kind). It looks like ScopeFilter: the same button,
 * the same popover and list rows, so the two filters match (a native select cannot be styled like that).
 */
import {Check} from 'lucide-react';
import {useRef, useState} from 'react';
import {useClickOutside, useExclusivePopover} from '@/shared/lib/useClickOutside';
import {useEscapeKey} from '@/shared/lib/useEscapeKey';
import {useViewportPopoverPosition} from '@/shared/lib/useViewportPopoverPosition';
import '@/shared/ui/filters.css';

export type PickOption = {value: string; label: string};

export function PickFilter({values, options, allLabel, label, onChange}: {values: string[]; options: PickOption[]; allLabel: string; label: string; onChange: (values: string[]) => void}) {
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);
  const panelRef = useRef<HTMLDivElement>(null);
  const popoverStyle = useViewportPopoverPosition(open, ref, panelRef, {
    fallbackWidth: 260,
    fallbackHeight: 260,
    minHeight: 160,
  });
  useClickOutside(ref, () => setOpen(false), open);
  useEscapeKey(() => setOpen(false), open);
  useExclusivePopover(open, () => setOpen(false));
  // nothing ticked means everything; ticking the last one off goes back to everything
  const toggle = (v: string) => onChange(values.includes(v) ? values.filter(x => x !== v) : [...values, v]);
  const shown = !values.length ? allLabel : values.length === 1 ? options.find(o => o.value === values[0])?.label ?? allLabel : `${values.length} kinds`;
  const row = (key: string, text: string, on: boolean, click: () => void) => (
    <div key={key} role="option" aria-selected={on} className={`app-branch-item${on ? ' checked scope-in' : ''}`} onClick={click}>
      <span className="app-table-checkbox" aria-hidden style={{display: 'inline-flex', alignItems: 'center', justifyContent: 'center'}}>
        {on ? <Check size={12} /> : null}
      </span>
      <span className="msf-option-name">{text}</span>
    </div>
  );

  return (
    <div className="app-table-select-wrapper" ref={ref}>
      <button
        type="button"
        className={`master-rules-filter msf-button${values.length ? ' is-active' : ''}`}
        aria-expanded={open}
        aria-haspopup="listbox"
        aria-label={label}
        onClick={() => setOpen(o => !o)}
      >
        {shown}
      </button>
      {open && (
        <div ref={panelRef} className="app-branch-dropdown-popover" role="listbox" aria-multiselectable="true" aria-label={label} style={popoverStyle}>
          <div className="app-branch-list">
            {row('all', allLabel, !values.length, () => onChange([]))}
            {options.map(o => row(o.value, o.label, values.includes(o.value), () => toggle(o.value)))}
          </div>
        </div>
      )}
    </div>
  );
}
