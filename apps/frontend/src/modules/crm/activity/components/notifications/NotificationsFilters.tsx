/** Segmented All / Unread tabs, optional searchable admin recipient filter, and search input matching the redesigned notifications bar. */
import {Check, ChevronDown, Search, UserCheck, X} from 'lucide-react';
import {useEffect, useMemo, useRef, useState} from 'react';
import {useViewportPopoverPosition} from '@/shared/lib/useViewportPopoverPosition';

export type NotificationFilter = 'all' | 'unread';

export interface NotificationRecipientOption {
  key: string;
  label: string;
  count: number;
}

function RecipientDropdown({
  value,
  options,
  onChange,
}: {
  value: string;
  options: NotificationRecipientOption[];
  onChange: (v: string) => void;
}) {
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState('');
  const wrapRef = useRef<HTMLDivElement>(null);
  const panelRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const popoverStyle = useViewportPopoverPosition(open, wrapRef, panelRef, {
    fallbackWidth: 260,
    fallbackHeight: 320,
    minHeight: 180,
    matchTriggerMinWidth: true,
  });

  useEffect(() => {
    if (!open) return;
    const id = setTimeout(() => inputRef.current?.focus(), 0);
    const onMouseDown = (e: MouseEvent) => {
      if (wrapRef.current && !wrapRef.current.contains(e.target as Node)) {
        setOpen(false);
        setQuery('');
      }
    };
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setOpen(false);
        setQuery('');
      }
    };
    document.addEventListener('mousedown', onMouseDown);
    document.addEventListener('keydown', onKeyDown);
    return () => {
      clearTimeout(id);
      document.removeEventListener('mousedown', onMouseDown);
      document.removeEventListener('keydown', onKeyDown);
    };
  }, [open]);

  const selectedOption = useMemo(
    () => (value === 'ALL' ? null : options.find(o => o.key === value) || null),
    [value, options],
  );

  const filteredOptions = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return options;
    return options.filter(o => o.label.toLowerCase().includes(q));
  }, [options, query]);

  const showAllItem = !query.trim() || 'all recipients'.includes(query.trim().toLowerCase());

  return (
    <div ref={wrapRef} style={{position: 'relative', display: 'inline-block'}}>
      <button
        type="button"
        aria-label="Filter notifications by recipient"
        aria-haspopup="listbox"
        aria-expanded={open}
        onClick={() => {
          setOpen(prev => {
            if (prev) setQuery('');
            return !prev;
          });
        }}
        style={{
          display: 'inline-flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          gap: 8,
          padding: '7px 12px',
          fontSize: 13,
          fontWeight: 500,
          borderRadius: 8,
          border: `1px solid ${open ? '#002c5f' : '#cbd5e1'}`,
          boxShadow: open ? '0 0 0 3px rgba(0, 44, 95, 0.08)' : 'none',
          background: '#ffffff',
          color: '#0f172a',
          minWidth: 215,
          maxWidth: 290,
          cursor: 'pointer',
          outline: 'none',
        }}
      >
        <span style={{display: 'inline-flex', alignItems: 'center', gap: 7, minWidth: 0}}>
          <UserCheck size={15} style={{color: '#1e40af', flexShrink: 0}} />
          <span style={{overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap'}}>
            {selectedOption ? `${selectedOption.label} (${selectedOption.count})` : 'All recipients'}
          </span>
        </span>
        <ChevronDown
          size={14}
          style={{
            color: '#64748b',
            flexShrink: 0,
            transform: open ? 'rotate(180deg)' : 'none',
            transition: 'transform 0.15s',
          }}
        />
      </button>

      {open && (
        <div
          ref={panelRef}
          role="listbox"
          aria-label="Recipient options"
          style={{
            position: 'absolute',
            top: 'calc(100% + 6px)',
            left: 0,
            minWidth: 260,
            width: 'max-content',
            background: '#ffffff',
            border: '1px solid #cbd5e1',
            borderRadius: 10,
            boxShadow: '0 12px 28px rgba(15, 23, 42, 0.12)',
            zIndex: 60,
            overflow: 'hidden',
            display: 'flex',
            flexDirection: 'column',
            ...popoverStyle,
          }}
        >
          <div style={{padding: 8, borderBottom: '1px solid #e2e8f0', position: 'relative'}}>
            <Search
              size={14}
              style={{
                position: 'absolute',
                left: 17,
                top: '50%',
                transform: 'translateY(-50%)',
                color: '#94a3b8',
                pointerEvents: 'none',
              }}
            />
            <input name="recipientSearch" aria-label="Search recipient"
              ref={inputRef}
              type="text"
              placeholder="Search recipient..."
              value={query}
              onChange={e => setQuery(e.target.value)}
              style={{
                width: '100%',
                padding: '6px 26px 6px 28px',
                fontSize: 12.5,
                borderRadius: 7,
                border: '1px solid #cbd5e1',
                background: '#f8fafc',
                color: '#0f172a',
                outline: 'none',
                boxSizing: 'border-box',
              }}
            />
            {query && (
              <button
                type="button"
                aria-label="Clear recipient search"
                onClick={() => {
                  setQuery('');
                  inputRef.current?.focus();
                }}
                style={{
                  position: 'absolute',
                  right: 14,
                  top: '50%',
                  transform: 'translateY(-50%)',
                  background: 'none',
                  border: 'none',
                  color: '#94a3b8',
                  cursor: 'pointer',
                  padding: 2,
                  display: 'inline-flex',
                }}
              >
                <X size={13} />
              </button>
            )}
          </div>

          <div style={{flex: '1 1 auto', minHeight: 0, maxHeight: 250, overflowY: 'auto', padding: 4}}>
            {showAllItem && (
              <button
                type="button"
                role="option"
                aria-selected={value === 'ALL'}
                onClick={() => {
                  onChange('ALL');
                  setOpen(false);
                  setQuery('');
                }}
                style={{
                  width: '100%',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'space-between',
                  gap: 8,
                  padding: '7px 10px',
                  fontSize: 13,
                  fontWeight: value === 'ALL' ? 600 : 500,
                  borderRadius: 7,
                  border: 'none',
                  background: value === 'ALL' ? '#eff6ff' : 'transparent',
                  color: value === 'ALL' ? '#1e40af' : '#0f172a',
                  cursor: 'pointer',
                  textAlign: 'left',
                }}
              >
                <span>All recipients</span>
                {value === 'ALL' && <Check size={14} />}
              </button>
            )}

            {filteredOptions.map(opt => {
              const isSelected = value === opt.key;
              return (
                <button
                  key={opt.key}
                  type="button"
                  role="option"
                  aria-selected={isSelected}
                  onClick={() => {
                    onChange(opt.key);
                    setOpen(false);
                    setQuery('');
                  }}
                  style={{
                    width: '100%',
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'space-between',
                    gap: 8,
                    padding: '7px 10px',
                    fontSize: 13,
                    fontWeight: isSelected ? 600 : 500,
                    borderRadius: 7,
                    border: 'none',
                    background: isSelected ? '#eff6ff' : 'transparent',
                    color: isSelected ? '#1e40af' : '#0f172a',
                    cursor: 'pointer',
                    textAlign: 'left',
                  }}
                >
                  <span style={{overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap'}}>
                    {opt.label} ({opt.count})
                  </span>
                  {isSelected && <Check size={14} style={{flexShrink: 0}} />}
                </button>
              );
            })}

            {!showAllItem && filteredOptions.length === 0 && (
              <div style={{padding: '12px 10px', fontSize: 12.5, color: '#94a3b8', textAlign: 'center'}}>
                No recipient matches "{query.trim()}"
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
}

export function NotificationsFilters({
  filter,
  setFilter,
  search,
  setSearch,
  unreadCount,
  totalCount,
  isAdmin = false,
  recipient = 'ALL',
  setRecipient,
  recipientOptions = [],
}: {
  filter: NotificationFilter;
  setFilter: (v: NotificationFilter) => void;
  search: string;
  setSearch: (v: string) => void;
  unreadCount: number;
  totalCount: number;
  isAdmin?: boolean;
  recipient?: string;
  setRecipient?: (v: string) => void;
  recipientOptions?: NotificationRecipientOption[];
}) {
  const tabs: {key: NotificationFilter; label: string; count: number; accent: string}[] = [
    {key: 'all', label: 'All', count: totalCount, accent: '#334155'},
    {key: 'unread', label: 'Unread', count: unreadCount, accent: '#2563eb'},
  ];

  return (
    <div
      style={{
        display: 'flex',
        justifyContent: 'space-between',
        alignItems: 'center',
        flexWrap: 'wrap',
        gap: 12,
        marginBottom: 20,
      }}
    >
      <div
        style={{
          display: 'inline-flex',
          alignItems: 'center',
          gap: 2,
          padding: 3,
          background: '#f1f5f9',
          border: '1px solid #e2e8f0',
          borderRadius: 9,
        }}
      >
        {tabs.map(t => (
          <button
            key={t.key}
            type="button"
            onClick={() => setFilter(t.key)}
            style={{
              padding: '5px 12px',
              fontSize: 13,
              fontWeight: 600,
              borderRadius: 6,
              border: 'none',
              background: filter === t.key ? '#ffffff' : 'transparent',
              color: filter === t.key ? '#0f172a' : '#64748b',
              boxShadow: filter === t.key ? '0 1px 2px rgba(15, 23, 42, 0.08)' : 'none',
              cursor: 'pointer',
              display: 'inline-flex',
              alignItems: 'center',
              gap: 6,
            }}
          >
            <span>{t.label}</span>
            <span style={{fontSize: 12.5, fontWeight: 600, color: filter === t.key ? t.accent : '#94a3b8'}}>
              {t.count}
            </span>
          </button>
        ))}
      </div>

      <div style={{display: 'flex', alignItems: 'center', gap: 10, flexWrap: 'wrap'}}>
        {isAdmin && recipientOptions.length > 0 && setRecipient && (
          <RecipientDropdown
            value={recipient}
            options={recipientOptions}
            onChange={setRecipient}
          />
        )}

        <div style={{position: 'relative', minWidth: 230}}>
          <Search
            size={15}
            style={{
              position: 'absolute',
              left: 11,
              top: '50%',
              transform: 'translateY(-50%)',
              color: '#94a3b8',
              pointerEvents: 'none',
            }}
          />
          <input name="notificationSearch" aria-label="Search notifications"
            type="text"
            placeholder="Search notifications"
            value={search}
            onChange={e => setSearch(e.target.value)}
            style={{
              padding: '7px 12px 7px 32px',
              fontSize: 13,
              borderRadius: 8,
              border: '1px solid #cbd5e1',
              background: '#ffffff',
              color: '#0f172a',
              width: 280,
              maxWidth: '100%',
              outline: 'none',
            }}
          />
        </div>
      </div>
    </div>
  );
}
