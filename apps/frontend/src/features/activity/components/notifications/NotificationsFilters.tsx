/** Segmented All / Unread tabs and search input matching the redesigned notifications bar. */
import type {SystemNotificationItem} from '@/features/activity/lib/types';
import {Search} from 'lucide-react';

export function NotificationsFilters({
  filter,
  setFilter,
  search,
  setSearch,
  unreadList,
  notifications,
}: {
  filter: 'all' | 'unread';
  setFilter: (v: 'all' | 'unread') => void;
  search: string;
  setSearch: (v: string) => void;
  unreadList: SystemNotificationItem[];
  notifications: SystemNotificationItem[];
}) {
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
        <button
          type="button"
          onClick={() => setFilter('all')}
          style={{
            padding: '5px 12px',
            fontSize: 13,
            fontWeight: 600,
            borderRadius: 6,
            border: 'none',
            background: filter === 'all' ? '#ffffff' : 'transparent',
            color: filter === 'all' ? '#0f172a' : '#64748b',
            boxShadow: filter === 'all' ? '0 1px 2px rgba(15, 23, 42, 0.08)' : 'none',
            cursor: 'pointer',
            display: 'inline-flex',
            alignItems: 'center',
            gap: 6,
          }}
        >
          <span>All</span>
          <span style={{fontSize: 12.5, fontWeight: 600, color: filter === 'all' ? '#334155' : '#94a3b8'}}>
            {notifications.length}
          </span>
        </button>

        <button
          type="button"
          onClick={() => setFilter('unread')}
          style={{
            padding: '5px 12px',
            fontSize: 13,
            fontWeight: 600,
            borderRadius: 6,
            border: 'none',
            background: filter === 'unread' ? '#ffffff' : 'transparent',
            color: filter === 'unread' ? '#0f172a' : '#64748b',
            boxShadow: filter === 'unread' ? '0 1px 2px rgba(15, 23, 42, 0.08)' : 'none',
            cursor: 'pointer',
            display: 'inline-flex',
            alignItems: 'center',
            gap: 6,
          }}
        >
          <span>Unread</span>
          <span style={{fontSize: 12.5, fontWeight: 600, color: filter === 'unread' ? '#2563eb' : '#94a3b8'}}>
            {unreadList.length}
          </span>
        </button>
      </div>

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
            width: 240,
            outline: 'none',
          }}
        />
      </div>
    </div>
  );
}
