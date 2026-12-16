/**
 * Select: one choice from a list, with the same list look as the filters (checked row, hover, rounded popover) instead of the
 * browser's own list. Use it for a plain "pick one" input; the value is the option's `value`, '' means nothing chosen.
 */
import {ChevronDown} from 'lucide-react';
import {Fragment, useEffect, useId, useRef, useState} from 'react';
import {useClickOutside} from '@/shared/lib/useClickOutside';
import {useEscapeKey} from '@/shared/lib/useEscapeKey';

/** `group`: options with the same group (next to each other) are listed under a heading when there is more than one group. */
export type SelectOption = {value: string; label: string; hint?: string; group?: string};

export function Select({
  value,
  options,
  onChange,
  placeholder = 'Choose',
  id,
  name,
  disabled,
  invalid,
  'aria-label': ariaLabel,
}: {
  value: string;
  options: SelectOption[];
  onChange: (value: string) => void;
  placeholder?: string;
  id?: string;
  name?: string;
  disabled?: boolean;
  invalid?: boolean;
  'aria-label'?: string;
}) {
  const [open, setOpen] = useState(false);
  // the list opens upward when there is not enough room below the button (the drawer footer and the screen edge)
  const [up, setUp] = useState(false);
  const [room, setRoom] = useState(440);
  const ref = useRef<HTMLDivElement>(null);
  const list = useRef<HTMLDivElement>(null);
  const listId = useId();
  useClickOutside(ref, () => setOpen(false), open);
  useEscapeKey(() => setOpen(false), open);

  useEffect(() => {
    if (!open) return;
    const onFocusIn = (e: FocusEvent) => {
      if (ref.current?.contains(e.target as Node)) return;
      setOpen(false);
    };
    document.addEventListener('focusin', onFocusIn, true);
    return () => document.removeEventListener('focusin', onFocusIn, true);
  }, [open]);
  const chosen = options.find(o => o.value === value);
  // the chosen row is scrolled into view when the list opens
  useEffect(() => {
    if (open && ref.current) {
      // room below and above the button inside the nearest scrolling parent (the drawer body), else the window
      let box: {top: number; bottom: number} = {top: 0, bottom: window.innerHeight};
      for (let n = ref.current.parentElement; n; n = n.parentElement) {
        const o = getComputedStyle(n).overflowY;
        if (o === 'auto' || o === 'scroll') {
          const r = n.getBoundingClientRect();
          box = {top: r.top, bottom: r.bottom};
          break;
        }
      }
      const r = ref.current.getBoundingClientRect();
      const below = box.bottom - r.bottom - 12;
      const above = r.top - box.top - 12;
      const need = Math.min(440, options.length * 40 + 24);
      const goUp = below < need && above > below;
      setUp(goUp);
      setRoom(Math.max(140, Math.min(440, goUp ? above : below)));
    }
    if (open) list.current?.querySelector('[aria-selected="true"]')?.scrollIntoView({block: 'nearest'});
  }, [open]);

  const move = (step: number) => {
    const at = options.findIndex(o => o.value === value);
    const next = options[Math.min(options.length - 1, Math.max(0, at + step))];
    if (next) onChange(next.value);
  };

  return (
    <div className="ui-select" ref={ref}>
      <button
        type="button"
        id={id}
        name={name}
        className={`ui-select-button${open ? ' is-open' : ''}${invalid ? ' is-invalid' : ''}${chosen ? '' : ' is-empty'}`}
        disabled={disabled}
        aria-haspopup="listbox"
        aria-expanded={open}
        aria-controls={open ? listId : undefined}
        aria-label={ariaLabel}
        onClick={() => setOpen(o => !o)}
        onKeyDown={e => {
          if (e.key === 'Tab') {
            if (open) setOpen(false);
            return;
          }
          if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
            e.preventDefault();
            move(e.key === 'ArrowDown' ? 1 : -1);
          }
        }}
      >
        <span>{chosen?.label ?? placeholder}</span>
        <ChevronDown size={16} aria-hidden />
      </button>
      {open && (
        <div
          className={`ui-select-list${up ? ' is-up' : ''}`}
          id={listId}
          role="listbox"
          ref={list}
          style={{maxHeight: room}}
          // a press on an option keeps the focus on the button: inside a dialog the focus would move to the dialog box,
          // the focusin check above would close the list and the click would never reach the option
          onMouseDown={e => e.preventDefault()}
        >
          {options.map((o, i) => (
            <Fragment key={o.value}>
              {o.group && o.group !== options[i - 1]?.group && options.some(x => x.group !== o.group) && (
                <div className="ui-select-group" role="presentation">
                  {o.group}
                </div>
              )}
            <div
              role="option"
              aria-selected={o.value === value}
              className={`ui-select-option${o.value === value ? ' is-chosen' : ''}`}
              onClick={() => {
                onChange(o.value);
                setOpen(false);
              }}
            >
              <span className="ui-select-text">
                {o.label}
                {o.hint && <small>{o.hint}</small>}
              </span>
            </div>
            </Fragment>
          ))}
        </div>
      )}
    </div>
  );
}
