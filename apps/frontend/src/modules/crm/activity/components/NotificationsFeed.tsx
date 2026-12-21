/** Notifications page body: filters, day-grouped cards (TODAY / YESTERDAY / date) and jump-to-application. */
import {NotificationCard} from '@/modules/crm/activity/components/notifications/NotificationCard';
import {NotificationsEmptyState} from '@/modules/crm/activity/components/notifications/NotificationsEmptyState';
import {
  NotificationsFilters,
  type NotificationFilter,
  type NotificationRecipientOption,
} from '@/modules/crm/activity/components/notifications/NotificationsFilters';
import {NotificationsHeader} from '@/modules/crm/activity/components/notifications/NotificationsHeader';
import {filterNotifications} from '@/modules/crm/activity/lib/activity-format';
import {
  groupNotificationsByDay,
  isNotificationUnread,
  isOwnNotification,
  type NotificationOwnerRef,
} from '@/modules/crm/activity/lib/notification-meta';
import {type SystemNotificationItem} from '@/modules/crm/activity/lib/types';
import {useMemo, useState} from 'react';

const PAGE_SIZE = 50;

interface EnhancedNotificationsPageProps {
  notifications: SystemNotificationItem[];
  currentUser?: NotificationOwnerRef;
  currentUserId?: number | string | null;
  seesAllRecipients?: boolean;
  onOpen: (item: SystemNotificationItem) => void;
  onMarkRead: (id: string) => void;
  onMarkAllRead: () => void;
}

type RecipientEntry = {key: string; label: string};

function recipientEntriesOf(n: SystemNotificationItem): RecipientEntry[] {
  if (Array.isArray(n.targetRecipients) && n.targetRecipients.length) {
    return n.targetRecipients.map(t => ({
      key: `u:${t.userId}`,
      label: String(t.name || `User #${t.userId}`),
    }));
  }
  if (n.recipientUserId != null) {
    return [{key: `u:${n.recipientUserId}`, label: String(n.targetRecipient || `User #${n.recipientUserId}`)}];
  }
  if (n.authorityName) {
    return [{key: `a:${n.authorityName}`, label: String(n.targetRecipient || n.authorityName)}];
  }
  if (n.targetRecipient) {
    return [{key: `n:${n.targetRecipient.toLowerCase()}`, label: String(n.targetRecipient)}];
  }
  return [];
}

export function EnhancedNotificationsPage({
  notifications,
  currentUser,
  currentUserId,
  seesAllRecipients = false,
  onOpen,
  onMarkRead,
  onMarkAllRead,
}: EnhancedNotificationsPageProps) {
  const [filter, setFilter] = useState<NotificationFilter>('all');
  const [search, setSearch] = useState('');
  const [recipient, setRecipient] = useState('ALL');
  const [visibleCount, setVisibleCount] = useState(PAGE_SIZE);

  const ownerRef = currentUser ?? currentUserId;

  const recipientOptions = useMemo<NotificationRecipientOption[]>(() => {
    if (!seesAllRecipients) return [];
    const byKey = new Map<string, NotificationRecipientOption>();
    for (const n of notifications) {
      for (const entry of recipientEntriesOf(n)) {
        const existing = byKey.get(entry.key);
        if (existing) {
          existing.count += 1;
        } else {
          byKey.set(entry.key, {key: entry.key, label: entry.label, count: 1});
        }
      }
    }
    return [...byKey.values()].sort((a, b) => a.label.localeCompare(b.label));
  }, [seesAllRecipients, notifications]);

  const activeRecipient =
    seesAllRecipients && recipient !== 'ALL' && recipientOptions.some(o => o.key === recipient) ? recipient : 'ALL';
  const scopedList =
    activeRecipient === 'ALL'
      ? notifications
      : notifications.filter(n => recipientEntriesOf(n).some(e => e.key === activeRecipient));

  const ownUnreadList = notifications.filter(
    n => isOwnNotification(n, ownerRef) && isNotificationUnread(n),
  );
  const canMarkAllHere =
    activeRecipient === 'ALL' || activeRecipient === `u:${currentUserId ?? ''}`;
  const headerUnreadList = canMarkAllHere ? ownUnreadList : [];
  const unreadList = scopedList.filter(isNotificationUnread);
  const displayList = filterNotifications(filter === 'unread' ? unreadList : scopedList, search);
  const visibleList = displayList.slice(0, visibleCount);
  const dayGroups = groupNotificationsByDay(visibleList);
  const coversOthers = seesAllRecipients && activeRecipient === 'ALL';
  const resetPaging = () => setVisibleCount(PAGE_SIZE);

  return (
    <section className="notifications-page" style={{width: '100%'}}>
      <NotificationsHeader
        unreadList={headerUnreadList}
        onMarkAllRead={onMarkAllRead}
      />
      <NotificationsFilters
        filter={filter}
        setFilter={f => {
          setFilter(f);
          resetPaging();
        }}
        search={search}
        setSearch={s => {
          setSearch(s);
          resetPaging();
        }}
        unreadCount={unreadList.length}
        totalCount={scopedList.length}
        seesAllRecipients={seesAllRecipients}
        recipient={activeRecipient}
        setRecipient={r => {
          setRecipient(r);
          resetPaging();
        }}
        recipientOptions={recipientOptions}
      />

      {coversOthers && (
        <p style={{margin: '0 0 12px', fontSize: 12, color: '#64748b'}}>
          Showing notifications of all recipients. The bell in the header counts only your own unread notifications.
        </p>
      )}

      <div style={{display: 'flex', flexDirection: 'column', gap: 22}}>
        {dayGroups.map(group => (
          <div key={group.key}>
            <div
              style={{
                fontSize: 11,
                fontWeight: 700,
                color: '#94a3b8',
                letterSpacing: '0.06em',
                marginBottom: 8,
                paddingLeft: 2,
              }}
            >
              {group.label}
            </div>
            <div
              style={{
                background: '#ffffff',
                border: '1px solid #e2e8f0',
                borderRadius: 10,
                overflow: 'hidden',
                boxShadow: '0 1px 3px rgba(15, 23, 42, 0.04)',
              }}
            >
              {group.items.map((item, idx) => (
                <NotificationCard
                  key={item.id}
                  item={item}
                  isUnread={isNotificationUnread(item)}
                  onOpen={onOpen}
                  onMarkRead={onMarkRead}
                  isLast={idx === group.items.length - 1}
                />
              ))}
            </div>
          </div>
        ))}

        {displayList.length > visibleList.length && (
          <button
            type="button"
            onClick={() => setVisibleCount(c => c + PAGE_SIZE)}
            style={{
              alignSelf: 'center',
              padding: '8px 18px',
              fontSize: 13,
              fontWeight: 600,
              borderRadius: 8,
              border: '1px solid #cbd5e1',
              background: '#ffffff',
              color: '#0f172a',
              cursor: 'pointer',
            }}
          >
            Show more ({displayList.length - visibleList.length} remaining)
          </button>
        )}

        <NotificationsEmptyState filter={filter} displayList={displayList} notifications={notifications} />
      </div>
    </section>
  );
}
