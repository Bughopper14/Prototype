/** Title bar of the notifications page with bubble-preview toggle and Mark all as read button. */
import {Check, Sparkles} from 'lucide-react';
import type {SystemNotificationItem} from '@/modules/crm/activity/lib/types';

export function NotificationsHeader({
  unreadList,
  onMarkAllRead,
  showTester,
  onToggleTester,
}: {
  unreadList: SystemNotificationItem[];
  onMarkAllRead: () => void;
  showTester: boolean;
  onToggleTester: () => void;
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

      <div style={{display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap'}}>
        <button
          type="button"
          onClick={onToggleTester}
          style={{
            display: 'inline-flex',
            alignItems: 'center',
            gap: 6,
            padding: '7px 14px',
            fontSize: 13,
            fontWeight: 600,
            color: showTester ? '#002c5f' : '#334155',
            background: showTester ? '#eef4fc' : '#ffffff',
            border: showTester ? '1px solid #93c5fd' : '1px solid #cbd5e1',
            borderRadius: 8,
            cursor: 'pointer',
            boxShadow: '0 1px 2px rgba(15, 23, 42, 0.04)',
          }}
        >
          <Sparkles size={15} strokeWidth={2.1} style={{color: '#2563eb'}} />
          <span>{showTester ? 'Hide Bubble Preview' : 'Test Bubble Designs'}</span>
        </button>

        {unreadList.length > 0 && (
          <button
            type="button"
            onClick={onMarkAllRead}
            style={{
              display: 'inline-flex',
              alignItems: 'center',
              gap: 6,
              padding: '7px 14px',
              fontSize: 13,
              fontWeight: 600,
              color: '#1e293b',
              background: '#ffffff',
              border: '1px solid #cbd5e1',
              borderRadius: 8,
              cursor: 'pointer',
              boxShadow: '0 1px 2px rgba(15, 23, 42, 0.04)',
            }}
            title="Mark all notifications as read (clears unread badge count)"
          >
            <Check size={15} strokeWidth={2.2} style={{color: '#475569'}} />
            <span>Mark all as read</span>
          </button>
        )}
      </div>
    </div>
  );
}
