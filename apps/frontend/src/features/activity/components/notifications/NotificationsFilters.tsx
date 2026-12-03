/** Segmented All / Unread tabs, optional admin recipient filter, and search input matching the redesigned notifications bar. */
import {Search, UserCheck} from 'lucide-react';

export type NotificationFilter = 'all' | 'unread';

export interface NotificationRecipientOption {
  key: string;
  label: string;
  count: number;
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
          <div style={{position: 'relative', display: 'inline-flex', alignItems: 'center'}}>
            <UserCheck
              size={15}
              style={{
                position: 'absolute',
                left: 11,
                top: '50%',
                transform: 'translateY(-50%)',
                color: '#1e40af',
                pointerEvents: 'none',
              }}
            />
            <select
              aria-label="Filter notifications by recipient"
              value={recipient}
              onChange={e => setRecipient(e.target.value)}
              style={{
                padding: '7px 12px 7px 32px',
                fontSize: 13,
                fontWeight: 500,
                borderRadius: 8,
                border: '1px solid #cbd5e1',
                background: '#ffffff',
                color: '#0f172a',
                minWidth: 200,
                maxWidth: 280,
                cursor: 'pointer',
                outline: 'none',
              }}
            >
              <option value="ALL">All recipients</option>
              {recipientOptions.map(opt => (
                <option key={opt.key} value={opt.key}>
                  To: {opt.label} ({opt.count})
                </option>
              ))}
            </select>
          </div>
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
          <input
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
