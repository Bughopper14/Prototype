/** Title bar of the notifications page with clean typography and Mark all as read button. */
import {Check} from 'lucide-react';
import type {SystemNotificationItem} from '@/modules/crm/activity/lib/types';

export function NotificationsHeader({
  unreadList,
  onMarkAllRead,
}: {
  unreadList: SystemNotificationItem[];
  onMarkAllRead: () => void;
}) {
  return (
    <div
      style={{
        display: 'flex',
        justifyContent: 'space-between',
        alignItems: 'flex-start',
        flexWrap: 'wrap',
        gap: 16,
        marginBottom: 18,
      }}
    >
      <div>
        <h2 style={{margin: 0, fontSize: 22, fontWeight: 700, color: '#0f172a', letterSpacing: '-0.01em'}}>
          Notifications
        </h2>
        <p style={{margin: '4px 0 0', fontSize: 13.5, color: '#64748b'}}>
          Updates about your applications: approvals, rejections and changes. Your tasks are in Inbox.
        </p>
      </div>

      {(() => {
        const hasUnread = unreadList.length > 0;
        return (
          <button
            type="button"
            disabled={!hasUnread}
            onClick={onMarkAllRead}
            style={{
              display: 'inline-flex',
              alignItems: 'center',
              gap: 6,
              padding: '7px 14px',
              fontSize: 13,
              fontWeight: 600,
              color: hasUnread ? '#1e293b' : '#94a3b8',
              background: '#ffffff',
              border: '1px solid #cbd5e1',
              borderRadius: 8,
              cursor: hasUnread ? 'pointer' : 'not-allowed',
              opacity: hasUnread ? 1 : 0.65,
              boxShadow: '0 1px 2px rgba(15, 23, 42, 0.04)',
            }}
            title={hasUnread ? 'Mark all your notifications as read' : 'No unread notifications for your account'}
          >
            <Check size={15} strokeWidth={2.2} style={{color: hasUnread ? '#475569' : '#94a3b8'}} />
            <span>Mark all as read</span>
          </button>
        );
      })()}
    </div>
  );
}
