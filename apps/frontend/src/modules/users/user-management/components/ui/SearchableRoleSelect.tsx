/** Searchable role dropdown with portal menu for User Management modals. */
import {type Row} from '@/modules/users/user-management/lib/types';
import {useEffect, useMemo, useRef, useState} from 'react';
import {createPortal} from 'react-dom';

export type SearchableRoleSelectProps = {
  name: string;
  roles: Row[];
  value: string | number | null | undefined;
  onChange?: (value: string) => void;
  emptyLabel?: string;
  placeholder?: string;
};

export function SearchableRoleSelect({
  name,
  roles,
  value,
  onChange,
  emptyLabel = '— No Access —',
  placeholder = 'Search role name...',
}: SearchableRoleSelectProps) {
  const stringValue = value === null || value === undefined ? '' : String(value);
  const [selected, setSelected] = useState<string>(stringValue);
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState('');
  const [rect, setRect] = useState<DOMRect | null>(null);
  const triggerRef = useRef<HTMLButtonElement>(null);
  const menuRef = useRef<HTMLDivElement>(null);
  const searchRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    setSelected(stringValue);
  }, [stringValue]);

  const currentRole = useMemo(
    () => roles.find(r => String(r.id) === selected) || null,
    [roles, selected],
  );

  const filteredRoles = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return roles;
    return roles.filter(
      r =>
        String(r.role_name || '').toLowerCase().includes(q) ||
        String(r.description || '').toLowerCase().includes(q),
    );
  }, [roles, query]);

  const showEmptyOption = useMemo(() => {
    const q = query.trim().toLowerCase();
    return !q || 'no access'.includes(q) || emptyLabel.toLowerCase().includes(q);
  }, [query, emptyLabel]);

  const closeMenu = () => {
    setOpen(false);
    setQuery('');
  };

  const toggleMenu = () => {
    if (open) {
      closeMenu();
      return;
    }
    if (triggerRef.current) {
      setRect(triggerRef.current.getBoundingClientRect());
    }
    setOpen(true);
  };

  useEffect(() => {
    if (!open) return;
    const raf = requestAnimationFrame(() => searchRef.current?.focus());

    const handlePointerDown = (e: MouseEvent) => {
      const target = e.target as Node;
      if (triggerRef.current?.contains(target) || menuRef.current?.contains(target)) return;
      closeMenu();
    };
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.stopPropagation();
        closeMenu();
        triggerRef.current?.focus();
      }
    };
    const updatePosition = () => {
      if (triggerRef.current) setRect(triggerRef.current.getBoundingClientRect());
    };

    document.addEventListener('mousedown', handlePointerDown);
    document.addEventListener('keydown', handleKeyDown, true);
    window.addEventListener('resize', updatePosition);
    window.addEventListener('scroll', updatePosition, true);
    return () => {
      cancelAnimationFrame(raf);
      document.removeEventListener('mousedown', handlePointerDown);
      document.removeEventListener('keydown', handleKeyDown, true);
      window.removeEventListener('resize', updatePosition);
      window.removeEventListener('scroll', updatePosition, true);
    };
  }, [open]);

  const pickValue = (nextVal: string) => {
    setSelected(nextVal);
    onChange?.(nextVal);
    closeMenu();
  };

  const spaceBelow = rect ? window.innerHeight - rect.bottom - 12 : 300;
  const spaceAbove = rect ? rect.top - 12 : 0;
  const openAbove = !!rect && spaceBelow < 220 && spaceAbove > spaceBelow;
  const maxListHeight = rect
    ? Math.max(140, Math.min(260, (openAbove ? spaceAbove : spaceBelow) - 62))
    : 240;

  return (
    <div className="pt-role-picker">
      <input type="hidden" name={name} value={selected} />
      <button
        ref={triggerRef}
        type="button"
        className={`pt-role-picker-btn ${open ? 'is-open' : ''}`}
        aria-haspopup="listbox"
        aria-expanded={open}
        onClick={toggleMenu}
      >
        <span className={`pt-role-picker-value ${currentRole ? '' : 'is-empty'}`}>
          {currentRole ? currentRole.role_name : emptyLabel}
        </span>
        <i className={`fas fa-chevron-down pt-role-picker-caret ${open ? 'is-open' : ''}`} />
      </button>

      {open &&
        rect &&
        createPortal(
          <div
            ref={menuRef}
            className="pt-role-picker-menu"
            role="listbox"
            style={{
              left: `${Math.max(12, Math.min(rect.left, window.innerWidth - Math.max(rect.width, 280) - 12))}px`,
              width: `${Math.max(rect.width, 280)}px`,
              ...(openAbove
                ? {bottom: `${Math.max(12, window.innerHeight - rect.top + 6)}px`}
                : {top: `${rect.bottom + 6}px`}),
            }}
            onClick={e => e.stopPropagation()}
          >
            <div className="pt-role-picker-search">
              <i className="fas fa-search pt-auth-search-icon" />
              <input
                name="roleSearch"
                aria-label="Search roles"
                ref={searchRef}
                type="text"
                className="pt-auth-search-input"
                placeholder={placeholder}
                value={query}
                onChange={e => setQuery(e.target.value)}
              />
              {query && (
                <button
                  type="button"
                  className="pt-auth-search-clear"
                  title="Clear search"
                  onClick={() => {
                    setQuery('');
                    searchRef.current?.focus();
                  }}
                >
                  <i className="fas fa-times" />
                </button>
              )}
            </div>

            <div className="pt-role-picker-list" style={{maxHeight: `${maxListHeight}px`}}>
              {showEmptyOption && (
                <button
                  type="button"
                  role="option"
                  aria-selected={selected === ''}
                  className={`pt-role-picker-opt is-empty-opt ${selected === '' ? 'is-selected' : ''}`}
                  onClick={() => pickValue('')}
                >
                  <span>{emptyLabel}</span>
                  {selected === '' && <i className="fas fa-check pt-role-picker-check" />}
                </button>
              )}

              {filteredRoles.map(r => {
                const rid = String(r.id);
                const isSelected = selected === rid;
                return (
                  <button
                    key={r.id}
                    type="button"
                    role="option"
                    aria-selected={isSelected}
                    className={`pt-role-picker-opt ${isSelected ? 'is-selected' : ''}`}
                    onClick={() => pickValue(rid)}
                  >
                    <span className="pt-role-picker-opt-text">{r.role_name}</span>
                    {isSelected && <i className="fas fa-check pt-role-picker-check" />}
                  </button>
                );
              })}

              {!showEmptyOption && filteredRoles.length === 0 && (
                <div className="pt-role-picker-empty">No roles match &ldquo;{query.trim()}&rdquo;</div>
              )}
            </div>
          </div>,
          document.body,
        )}
    </div>
  );
}
