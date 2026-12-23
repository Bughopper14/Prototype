/** Select dropdown with blank initial display, no empty option in the menu, and double-click to clear. */
import {keyOfDataField} from '@/shared/lib/data-field';
import {ChevronDown, Search} from 'lucide-react';
import {useEffect, useId, useLayoutEffect, useMemo, useRef, useState, type CSSProperties} from 'react';
import {createPortal} from 'react-dom';

export type ClearableSelectOption = {
  value: string;
  label: string;
};

export function ClearableSelect({
  id,
  name,
  ariaLabel,
  dataField,
  className,
  style,
  value,
  options,
  disabled = false,
  required,
  ariaInvalid,
  maxVisibleOptions,
  searchable = false,
  onChange,
  onFocus,
}: {
  id?: string;
  name?: string;
  /** Accessible name when there is no visible label around the select. */
  ariaLabel?: string;
  /** data-field: the field code (form.section.field), or a screen name for a part with no code. */
  dataField?: string;
  className?: string;
  style?: CSSProperties;
  value: string;
  options: ReadonlyArray<ClearableSelectOption>;
  disabled?: boolean;
  required?: boolean;
  ariaInvalid?: boolean;
  maxVisibleOptions?: number;
  searchable?: boolean;
  onChange: (value: string) => void;
  onFocus?: () => void;
}) {
  const autoId = useId();
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState('');
  const [activeIdx, setActiveIdx] = useState(-1);
  const [menuStyle, setMenuStyle] = useState<CSSProperties>({});
  const triggerRef = useRef<HTMLButtonElement | null>(null);
  const menuRef = useRef<HTMLDivElement | null>(null);
  const searchInputRef = useRef<HTMLInputElement | null>(null);

  const cleanOptions = useMemo(
    () => options.filter(opt => opt.value !== ''),
    [options],
  );
  const visibleOptions = useMemo(() => {
    if (!searchable) return cleanOptions;
    const q = query.trim().toLowerCase();
    if (!q) return cleanOptions;
    return cleanOptions.filter(opt => opt.label.toLowerCase().includes(q));
  }, [cleanOptions, query, searchable]);
  const selected = useMemo(
    () => (value ? cleanOptions.find(opt => opt.value === value) : undefined),
    [cleanOptions, value],
  );
  const displayLabel = selected ? selected.label : value || '';

  const updateMenuPosition = () => {
    const el = triggerRef.current;
    if (!el) return;
    const rect = el.getBoundingClientRect();
    const inOverlay = Boolean(
      el.closest('.modal-scrim, .modal-overlay, .modal-backdrop, .r1-modal-backdrop, .r1-drawer-backdrop, .wf-scrim, [role="dialog"]'),
    );

    let boundsTop = 0;
    let boundsBottom = window.innerHeight;
    if (!inOverlay) {
      const navbar = document.querySelector('.crm-top-navbar');
      if (navbar) boundsTop = Math.max(boundsTop, navbar.getBoundingClientRect().bottom);
      const bottomBar = document.querySelector('.form-bottom-actions') || document.querySelector('footer');
      if (bottomBar) boundsBottom = Math.min(boundsBottom, bottomBar.getBoundingClientRect().top);
    }

    let parent: HTMLElement | null = el.parentElement;
    while (parent && parent !== document.body && parent !== document.documentElement) {
      const oy = getComputedStyle(parent).overflowY;
      if (oy === 'auto' || oy === 'scroll' || oy === 'hidden') {
        const pRect = parent.getBoundingClientRect();
        boundsTop = Math.max(boundsTop, pRect.top);
        boundsBottom = Math.min(boundsBottom, pRect.bottom);
      }
      parent = parent.parentElement;
    }

    const baseTop = rect.bottom + 1;
    let maxH = 260;
    if (maxVisibleOptions && maxVisibleOptions > 0 && menuRef.current) {
      const opts = menuRef.current.querySelectorAll<HTMLElement>('[role="option"]');
      const searchWrap = menuRef.current.querySelector<HTMLElement>('[data-search-wrap]');
      if (opts.length > 0) {
        const cs = getComputedStyle(menuRef.current);
        const padY =
          (parseFloat(cs.paddingTop) || 0) +
          (parseFloat(cs.paddingBottom) || 0) +
          (parseFloat(cs.borderTopWidth) || 0) +
          (parseFloat(cs.borderBottomWidth) || 0);
        let h = padY + (searchWrap?.offsetHeight || 0);
        const count = Math.min(maxVisibleOptions, opts.length);
        for (let i = 0; i < count; i++) h += opts[i].offsetHeight;
        if (h > 0) maxH = Math.min(260, Math.ceil(h));
      }
    }
    const menuH = Math.min(maxH, menuRef.current?.offsetHeight || menuRef.current?.scrollHeight || maxH);
    const triggerOutOfView = rect.bottom <= boundsTop || rect.top >= boundsBottom;
    const spaceBelow = boundsBottom - baseTop;
    const spaceAbove = rect.top - 1 - boundsTop;
    const openUp = !triggerOutOfView && spaceBelow < menuH && spaceAbove > spaceBelow;
    const availableSpace = openUp ? spaceAbove : spaceBelow;
    const effectiveMaxH = availableSpace > 0 ? Math.min(maxH, Math.floor(availableSpace)) : maxH;
    const renderedH = Math.min(effectiveMaxH, menuRef.current?.offsetHeight || menuRef.current?.scrollHeight || effectiveMaxH);
    const top = openUp ? rect.top - 1 - renderedH : baseTop;
    const clipTop = Math.max(0, boundsTop - top);
    const clipBottom = Math.max(0, top + renderedH - boundsBottom);
    const hidden = triggerOutOfView || top >= boundsBottom || top + renderedH <= boundsTop || clipTop + clipBottom >= renderedH;

    setMenuStyle({
      position: 'fixed',
      left: rect.left,
      width: rect.width,
      maxHeight: effectiveMaxH,
      top,
      clipPath: `inset(${clipTop}px 0px ${clipBottom}px 0px)`,
      ...(hidden ? {opacity: 0, pointerEvents: 'none'} : {}),
      ...(inOverlay ? {zIndex: 99999} : {}),
    });
  };

  useLayoutEffect(() => {
    if (!open) {
      setQuery('');
      return;
    }
    updateMenuPosition();
    const idx = visibleOptions.findIndex(opt => opt.value === value);
    setActiveIdx(idx >= 0 ? idx : visibleOptions.length > 0 ? 0 : -1);
  }, [open, visibleOptions, value]);

  useEffect(() => {
    if (!open || !searchable) return;
    const raf = requestAnimationFrame(() => searchInputRef.current?.focus());
    return () => cancelAnimationFrame(raf);
  }, [open, searchable]);

  useEffect(() => {
    if (!open) return;
    const onPointerDown = (e: MouseEvent) => {
      const target = e.target as Node | null;
      if (triggerRef.current?.contains(target) || menuRef.current?.contains(target)) return;
      setOpen(false);
    };
    const onFocusIn = (e: FocusEvent) => {
      const target = e.target as Node | null;
      if (triggerRef.current?.contains(target) || menuRef.current?.contains(target)) return;
      setOpen(false);
    };
    const onScroll = (e: Event) => {
      if (menuRef.current && (e.target === menuRef.current || menuRef.current.contains(e.target as Node))) return;
      updateMenuPosition();
    };
    const onResize = () => updateMenuPosition();
    document.addEventListener('mousedown', onPointerDown, true);
    document.addEventListener('focusin', onFocusIn, true);
    window.addEventListener('scroll', onScroll, true);
    window.addEventListener('resize', onResize);
    return () => {
      document.removeEventListener('mousedown', onPointerDown, true);
      document.removeEventListener('focusin', onFocusIn, true);
      window.removeEventListener('scroll', onScroll, true);
      window.removeEventListener('resize', onResize);
    };
  }, [open]);

  const choose = (val: string) => {
    if (val !== value) onChange(val);
    setOpen(false);
    triggerRef.current?.focus();
  };

  const clearSelection = () => {
    setOpen(false);
    if (value !== '') onChange('');
  };

  return (
    <>
      <button
        ref={triggerRef}
        id={id ?? `select-${autoId}`}
        name={name ?? (dataField ? keyOfDataField(dataField) : id) ?? `select-${autoId}`}
        aria-label={ariaLabel}
        type="button"
        role="combobox"
        aria-expanded={open}
        aria-haspopup="listbox"
        aria-required={required || undefined}
        aria-invalid={ariaInvalid || undefined}
        data-field={dataField}
        disabled={disabled}
        title={!disabled && displayLabel ? 'Double-click to clear selection' : undefined}
        className={`crm-clearable-select${open ? ' is-open' : ''}${className ? ` ${className}` : ''}`}
        style={style}
        onFocus={onFocus}
        onClick={() => {
          if (disabled) return;
          onFocus?.();
          if (cleanOptions.length === 0) return;
          setOpen(prev => !prev);
        }}
        onDoubleClick={e => {
          if (disabled) return;
          e.preventDefault();
          e.stopPropagation();
          clearSelection();
        }}
        onKeyDown={e => {
          if (disabled) return;
          if (e.key === 'Tab') {
            if (open) setOpen(false);
            return;
          }
          if ((e.key === 'Backspace' || e.key === 'Delete') && value !== '') {
            e.preventDefault();
            clearSelection();
            return;
          }
          if (e.key === 'Escape') {
            if (open) {
              e.preventDefault();
              setOpen(false);
            }
            return;
          }
          if (e.key === 'ArrowDown') {
            e.preventDefault();
            if (!open) {
              if (cleanOptions.length > 0) setOpen(true);
            } else if (visibleOptions.length > 0) {
              setActiveIdx(i => (i + 1) % visibleOptions.length);
            }
            return;
          }
          if (e.key === 'ArrowUp') {
            e.preventDefault();
            if (!open) {
              if (cleanOptions.length > 0) setOpen(true);
            } else if (visibleOptions.length > 0) {
              setActiveIdx(i => (i <= 0 ? visibleOptions.length - 1 : i - 1));
            }
            return;
          }
          if (e.key === 'Enter' || e.key === ' ') {
            e.preventDefault();
            if (!open) {
              if (cleanOptions.length > 0) setOpen(true);
            } else if (activeIdx >= 0 && activeIdx < visibleOptions.length) {
              choose(visibleOptions[activeIdx].value);
            }
          }
        }}
      >
        <span className="crm-clearable-select-value">{displayLabel || '\u00A0'}</span>
        <ChevronDown size={15} className="crm-clearable-select-chevron" aria-hidden="true" />
      </button>
      {open &&
        !disabled &&
        cleanOptions.length > 0 &&
        createPortal(
          <div ref={menuRef} role="listbox" className="crm-clearable-select-menu" style={menuStyle}>
            {searchable && (
              <div
                data-search-wrap="true"
                className="crm-clearable-select-search-wrap"
                onMouseDown={e => e.stopPropagation()}
              >
                <Search size={13} className="crm-clearable-select-search-icon" aria-hidden="true" />
                <input
                  ref={searchInputRef}
                  type="text"
                  className="crm-clearable-select-search"
                  placeholder="Search..."
                  aria-label={ariaLabel ? `Search ${ariaLabel}` : 'Search options'}
                  value={query}
                  onChange={e => setQuery(e.target.value)}
                  onKeyDown={e => {
                    if (e.key === 'Tab') {
                      setOpen(false);
                      return;
                    }
                    if (e.key === 'Escape') {
                      e.preventDefault();
                      setOpen(false);
                      triggerRef.current?.focus();
                      return;
                    }
                    if (e.key === 'ArrowDown') {
                      e.preventDefault();
                      if (visibleOptions.length > 0) setActiveIdx(i => (i + 1) % visibleOptions.length);
                      return;
                    }
                    if (e.key === 'ArrowUp') {
                      e.preventDefault();
                      if (visibleOptions.length > 0) setActiveIdx(i => (i <= 0 ? visibleOptions.length - 1 : i - 1));
                      return;
                    }
                    if (e.key === 'Enter') {
                      e.preventDefault();
                      if (activeIdx >= 0 && activeIdx < visibleOptions.length) {
                        choose(visibleOptions[activeIdx].value);
                      }
                    }
                  }}
                />
              </div>
            )}
            {visibleOptions.length === 0 ? (
              <div className="crm-clearable-select-empty">No matches</div>
            ) : (
              visibleOptions.map((opt, idx) => {
                const isSelected = opt.value === value;
                const isActive = idx === activeIdx;
                return (
                  <div
                    key={opt.value}
                    role="option"
                    aria-selected={isSelected}
                    className={`crm-clearable-select-option${isSelected ? ' is-selected' : ''}${isActive ? ' is-active' : ''}`}
                    onMouseEnter={() => setActiveIdx(idx)}
                    onMouseDown={e => {
                      // Prevent trigger blur before option click runs
                      e.preventDefault();
                    }}
                    onClick={e => {
                      e.stopPropagation();
                      choose(opt.value);
                    }}
                  >
                    {opt.label}
                  </div>
                );
              })
            )}
          </div>,
          document.body,
        )}
    </>
  );
}
