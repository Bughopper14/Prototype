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

interface EnhancedNotificationsPageProps {
  notifications: SystemNotificationItem[];
  currentUser?: NotificationOwnerRef;
  currentUserId?: number | string | null;
  isAdmin?: boolean;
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
  isAdmin = false,
  onOpen,
  onMarkRead,
  onMarkAllRead,
}: EnhancedNotificationsPageProps) {
  const [filter, setFilter] = useState<NotificationFilter>('all');
  const [search, setSearch] = useState('');
  const [recipient, setRecipient] = useState('ALL');

  const ownerRef = currentUser ?? currentUserId;

  const recipientOptions = useMemo<NotificationRecipientOption[]>(() => {
    if (!isAdmin) return [];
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
  }, [isAdmin, notifications]);

  const activeRecipient =
    isAdmin && recipient !== 'ALL' && recipientOptions.some(o => o.key === recipient) ? recipient : 'ALL';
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
  const dayGroups = groupNotificationsByDay(displayList);

  return (
    <section className="notifications-page" style={{width: '100%'}}>
      <NotificationsHeader
        unreadList={headerUnreadList}
        onMarkAllRead={onMarkAllRead}
      />
      <NotificationsFilters
        filter={filter}
        setFilter={setFilter}
        search={search}
        setSearch={setSearch}
        unreadCount={unreadList.length}
        totalCount={scopedList.length}
        isAdmin={isAdmin}
        recipient={activeRecipient}
        setRecipient={setRecipient}
        recipientOptions={recipientOptions}
      />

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

        <NotificationsEmptyState filter={filter} displayList={displayList} notifications={notifications} />
      </div>
    </section>
  );
}
