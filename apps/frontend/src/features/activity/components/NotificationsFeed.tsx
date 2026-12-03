/** Notifications page body: filters, day-grouped cards (TODAY / YESTERDAY / date) and jump-to-application. */
import {NotificationCard} from '@/features/activity/components/notifications/NotificationCard';
import {NotificationsEmptyState} from '@/features/activity/components/notifications/NotificationsEmptyState';
import {NotificationsFilters} from '@/features/activity/components/notifications/NotificationsFilters';
import {NotificationsHeader} from '@/features/activity/components/notifications/NotificationsHeader';
import {filterNotifications} from '@/features/activity/lib/activity-format';
import {groupNotificationsByDay} from '@/features/activity/lib/notification-meta';
import {type SystemNotificationItem} from '@/features/activity/lib/types';
import {useState} from 'react';

interface EnhancedNotificationsPageProps {
  notifications: SystemNotificationItem[];
  readNotificationIds: Set<string>;
  onOpen: (applicationId: string, tabIndex?: number) => void;
  onMarkRead: (id: string) => void;
  onMarkAllRead: () => void;
}

export function EnhancedNotificationsPage({
  notifications,
  readNotificationIds,
  onOpen,
  onMarkRead,
  onMarkAllRead,
}: EnhancedNotificationsPageProps) {
  const [filter, setFilter] = useState<'all' | 'unread'>('all');
  const [search, setSearch] = useState('');

  const unreadList = notifications.filter(n => !n.readAt && !readNotificationIds.has(n.id));
  const displayList = filterNotifications(filter === 'unread' ? unreadList : notifications, search);
  const dayGroups = groupNotificationsByDay(displayList);

  return (
    <section style={{maxWidth: 1120, margin: '4px auto 0'}}>
      <NotificationsHeader unreadList={unreadList} onMarkAllRead={onMarkAllRead} />
      <NotificationsFilters
        filter={filter}
        setFilter={setFilter}
        search={search}
        setSearch={setSearch}
        unreadList={unreadList}
        notifications={notifications}
      />

      <div style={{display: 'flex', flexDirection: 'column', gap: 18}}>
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
                  isUnread={!item.readAt && !readNotificationIds.has(item.id)}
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
