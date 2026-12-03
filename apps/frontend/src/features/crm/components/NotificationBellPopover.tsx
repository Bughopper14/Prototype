/** Navbar bell button with red unread counter and quick-notifications dropdown popover. */
import {NotificationGlyph} from '@/features/activity/components/notifications/NotificationGlyph';
import {
  formatNotificationClock,
  formatNotificationSubtitle,
  getNotificationVisual,
  groupNotificationsByDay,
  resolveNotificationTab,
} from '@/features/activity/lib/notification-meta';
import {useCrm} from '@/features/crm/components/CrmProvider';
import {CRM_BASE} from '@/shared/lib/routes';
import {Bell, CheckCircle2} from 'lucide-react';
import {useEffect, useMemo, useRef, useState} from 'react';
import {useNavigate} from 'react-router';

export function NotificationBellPopover() {
  const {
    notifications,
    readNotificationIds,
    unreadNotifications,
    openApplication,
    markNotificationRead,
    markAllNotificationsRead,
  } = useCrm();
  const navigate = useNavigate();
  const [open, setOpen] = useState(false);
  const containerRef = useRef<HTMLDivElement>(null);

  const unreadList = useMemo(
    () => notifications.filter(n => !n.readAt && !readNotificationIds.has(n.id)),
    [notifications, readNotificationIds],
  );
  const dayGroups = useMemo(() => groupNotificationsByDay(unreadList), [unreadList]);

  useEffect(() => {
    if (!open) return;
    const onPointerDown = (e: MouseEvent) => {
      if (containerRef.current && !containerRef.current.contains(e.target as Node)) {
        setOpen(false);
      }
    };
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setOpen(false);
    };
    document.addEventListener('mousedown', onPointerDown);
    document.addEventListener('keydown', onKeyDown);
    return () => {
      document.removeEventListener('mousedown', onPointerDown);
      document.removeEventListener('keydown', onKeyDown);
    };
  }, [open]);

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
        <div className="nav-notif-popover" role="dialog" aria-label="Quick notifications">
          <div className="nav-notif-popover-head">
            <span className="nav-notif-popover-title">Notifications</span>
            {unreadList.length > 0 && (
              <button
                type="button"
                className="nav-notif-mark-all"
                onClick={() => void markAllNotificationsRead()}
              >
                Mark all as read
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
                  <div className="nav-notif-day-list">
                    {group.items.map(item => {
                      const visual = getNotificationVisual(item);
                      const subtitle = formatNotificationSubtitle(item);
                      const clock = formatNotificationClock(item.createdAt);
                      const targetTab = item.tabIndex ?? resolveNotificationTab(item);

                      return (
                        <button
                          key={item.id}
                          type="button"
                          className="nav-notif-item"
                          onClick={() => {
                            setOpen(false);
                            void markNotificationRead(item.id);
                            if (item.applicationId) {
                              openApplication(item.applicationId, targetTab);
                            } else {
                              navigate(`${CRM_BASE}/notifications`);
                            }
                          }}
                        >
                          <span className="nav-notif-dot" aria-hidden="true" />
                          <NotificationGlyph visual={visual} size={32} />
                          <div className="nav-notif-item-content">
                            <div className="nav-notif-item-top">
                              <span className="nav-notif-item-title">{item.title}</span>
                              {clock && <span className="nav-notif-item-time">{clock}</span>}
                            </div>
                            {subtitle && <div className="nav-notif-item-sub">{subtitle}</div>}
                          </div>
                        </button>
                      );
                    })}
                  </div>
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
