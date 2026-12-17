/** Navbar bell button with red unread counter and quick-notifications dropdown popover. */
import {NotificationGlyph} from '@/modules/crm/activity/components/notifications/NotificationGlyph';
import {
  formatNotificationClock,
  formatNotificationSubtitle,
  getNotificationVisual,
  groupNotificationsByDay,
  isNotificationUnread,
  isOwnNotification,
} from '@/modules/crm/activity/lib/notification-meta';
import type {SystemNotificationItem} from '@/modules/crm/activity/lib/types';
import {useCrm} from '@/modules/crm/shell/components/CrmProvider';
import {CRM_BASE} from '@/shared/lib/routes';
import {useClickOutside, useExclusivePopover} from '@/shared/lib/useClickOutside';
import {useEscapeKey} from '@/shared/lib/useEscapeKey';
import {useViewportPopoverPosition} from '@/shared/lib/useViewportPopoverPosition';
import {Bell, CheckCircle2} from 'lucide-react';
import {useMemo, useRef, useState} from 'react';
import {useNavigate} from 'react-router';

export function NotificationBellPopover() {
  const {
    user,
    notifications,
    unreadNotifications,
    openNotification,
    markNotificationsRead,
  } = useCrm();
  const navigate = useNavigate();
  const [open, setOpen] = useState(false);
  const containerRef = useRef<HTMLDivElement>(null);
  const panelRef = useRef<HTMLDivElement>(null);

  const unreadList = useMemo(
    () =>
      notifications.filter(
        n => isOwnNotification(n, user) && isNotificationUnread(n),
      ),
    [notifications, user],
  );
  const topUnreadList = useMemo(() => unreadList.slice(0, 5), [unreadList]);
  const dayGroups = useMemo(() => groupNotificationsByDay(topUnreadList), [topUnreadList]);

  useClickOutside(containerRef, () => setOpen(false), open);
  useEscapeKey(() => setOpen(false), open);
  useExclusivePopover(open, () => setOpen(false));
  const popoverStyle = useViewportPopoverPosition(open, containerRef, panelRef, {
    fallbackWidth: 410,
    fallbackHeight: 460,
    minHeight: 220,
    margin: 12,
    gap: 10,
    align: 'right',
  });

  const openItem = (item: SystemNotificationItem) => {
    setOpen(false);
    openNotification(item);
  };

  const renderItemRow = (item: SystemNotificationItem) => {
    const visual = getNotificationVisual(item);
    const subtitle = formatNotificationSubtitle(item);
    const clock = formatNotificationClock(item.createdAt);

    return (
      <button
        key={item.id}
        type="button"
        className="nav-notif-item"
        onClick={() => openItem(item)}
      >
        <span className="nav-notif-dot" aria-hidden="true" />
        <NotificationGlyph visual={visual} size={32} />
        <div className="nav-notif-item-content">
          <div className="nav-notif-item-top">
            <span className="nav-notif-item-title">{item.title}</span>
            {clock && <span className="nav-notif-item-time">{clock}</span>}
          </div>
          {subtitle && <div className="nav-notif-item-sub">{subtitle}</div>}
          {item.targetRecipient && (
            <div style={{marginTop: 3, fontSize: 11, fontWeight: 600, color: '#1e40af'}}>
              To: {item.targetRecipient}
            </div>
          )}
        </div>
      </button>
    );
  };

  const badgeLabel = unreadNotifications > 99 ? '99+' : String(unreadNotifications);

  return (
    <div ref={containerRef} className="nav-notif-wrap">
      <button
        type="button"
        className={`btn-nav-bell ${open ? 'is-open' : ''}`}
        onClick={() => setOpen(v => !v)}
        aria-label={`Notifications${unreadNotifications > 0 ? ` (${unreadNotifications} unread)` : ''}`}
        aria-expanded={open}
        title="Notifications"
      >
        <Bell size={17} strokeWidth={2} />
        {unreadNotifications > 0 && <span className="btn-nav-bell-badge">{badgeLabel}</span>}
      </button>

      {open && (
        <div
          ref={panelRef}
          className="nav-notif-popover"
          style={popoverStyle}
          role="dialog"
          aria-label="Quick notifications"
        >
          <div className="nav-notif-popover-head">
            <span className="nav-notif-popover-title">Notifications</span>
            {topUnreadList.length > 0 && (
              <button
                type="button"
                className="nav-notif-mark-all"
                onClick={() => void markNotificationsRead(topUnreadList.map(item => item.id))}
              >
                Mark top 5 as read
              </button>
            )}
          </div>

          <div className="nav-notif-popover-body">
            {unreadList.length === 0 ? (
              <div className="nav-notif-empty">
                <CheckCircle2 size={24} style={{color: '#16a34a', marginBottom: 6}} />
                <div className="nav-notif-empty-title">All caught up!</div>
                <div className="nav-notif-empty-sub">No unread notifications right now.</div>
              </div>
            ) : (
              dayGroups.map(group => (
                <div key={group.key} className="nav-notif-day-group">
                  <div className="nav-notif-day-label">{group.label}</div>
                  <div className="nav-notif-day-list">{group.items.map(renderItemRow)}</div>
                </div>
              ))
            )}
          </div>

          <div className="nav-notif-popover-foot">
            <button
              type="button"
              className="nav-notif-see-all"
              onClick={() => {
                setOpen(false);
                navigate(`${CRM_BASE}/notifications`);
              }}
            >
              See all notifications
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
