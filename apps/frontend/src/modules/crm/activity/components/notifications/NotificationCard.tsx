/** One notification row: unread blue dot, circular semantic icon, title/subtitle, clock time and single crisp CTA button. */
import {NotificationGlyph} from '@/modules/crm/activity/components/notifications/NotificationGlyph';
import {
  formatNotificationClock,
  formatNotificationSubtitle,
  getNotificationVisual,
  resolveNotificationTab,
} from '@/modules/crm/activity/lib/notification-meta';
import type {SystemNotificationItem} from '@/modules/crm/activity/lib/types';

export function NotificationCard({
  onOpen,
  onMarkRead,
  item,
  isUnread,
  isLast = false,
}: {
  onOpen: (applicationId: string, tabIndex?: number) => void;
  onMarkRead: (id: string) => void;
  item: SystemNotificationItem;
  isUnread: boolean;
  isLast?: boolean;
}) {
  const visual = getNotificationVisual(item);
  const subtitle = formatNotificationSubtitle(item);
  const clock = formatNotificationClock(item.createdAt);
  const targetTab = item.tabIndex ?? resolveNotificationTab(item);

  const handleOpen = () => {
    if (isUnread && !item.isLiveAction) onMarkRead(item.id);
    if (item.applicationId) onOpen(item.applicationId, targetTab);
  };

  return (
    <article
      onClick={handleOpen}
      style={{
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'space-between',
        gap: 16,
        padding: '15px 20px',
        background: '#ffffff',
        borderBottom: isLast ? 'none' : '1px solid #f1f5f9',
        cursor: item.applicationId ? 'pointer' : 'default',
        transition: 'background-color 0.12s ease',
      }}
      onMouseEnter={e => {
        e.currentTarget.style.backgroundColor = '#f8fafc';
      }}
      onMouseLeave={e => {
        e.currentTarget.style.backgroundColor = '#ffffff';
      }}
    >
      <div style={{display: 'flex', alignItems: 'center', gap: 12, minWidth: 0, flex: 1}}>
        {/* Unread blue dot spacer keeps all circular icons aligned cleanly */}
        <span
          style={{
            width: 7,
            height: 7,
            borderRadius: '50%',
            background: isUnread ? '#2563eb' : 'transparent',
            flexShrink: 0,
          }}
          aria-hidden="true"
        />

        <NotificationGlyph visual={visual} size={36} />

        <div style={{minWidth: 0, flex: 1}}>
          <div
            style={{
              display: 'flex',
              alignItems: 'center',
              flexWrap: 'wrap',
              gap: 8,
            }}
          >
            <span
              style={{
                fontSize: 14,
                fontWeight: 600,
                color: '#0f172a',
                lineHeight: 1.35,
              }}
            >
              {item.title}
            </span>
            {item.authorityName && (
              <span
                style={{
                  fontSize: 11,
                  fontWeight: 600,
                  color: '#92400e',
                  background: '#fef3c7',
                  border: '1px solid #fde68a',
                  borderRadius: 999,
                  padding: '2px 8px',
                  lineHeight: 1.3,
                  whiteSpace: 'nowrap',
                }}
              >
                {item.authorityName}
              </span>
            )}
            {item.targetRecipient && (
              <span
                style={{
                  fontSize: 11,
                  fontWeight: 600,
                  color: '#1e40af',
                  background: '#eff6ff',
                  border: '1px solid #bfdbfe',
                  borderRadius: 999,
                  padding: '2px 8px',
                  lineHeight: 1.3,
                  whiteSpace: 'nowrap',
                }}
                title={`Targeted to: ${item.targetRecipient}`}
              >
                To: {item.targetRecipient}
              </span>
            )}
          </div>
          {subtitle && (
            <div
              style={{
                marginTop: 2,
                fontSize: 12.5,
                color: '#64748b',
                lineHeight: 1.4,
                overflow: 'hidden',
                textOverflow: 'ellipsis',
              }}
            >
              {subtitle}
            </div>
          )}
        </div>
      </div>

      <div
        style={{
          display: 'flex',
          flexDirection: 'column',
          alignItems: 'flex-end',
          gap: 6,
          flexShrink: 0,
        }}
      >
        {clock && (
          <span style={{fontSize: 11.5, color: '#94a3b8', fontWeight: 500, lineHeight: 1}}>
            {clock}
          </span>
        )}

        {item.applicationId ? (
          <button
            type="button"
            onClick={e => {
              e.stopPropagation();
              handleOpen();
            }}
            style={{
              background: '#ffffff',
              color: '#1e293b',
              border: '1px solid #cbd5e1',
              borderRadius: 6,
              padding: '4px 12px',
              fontSize: 12,
              fontWeight: 600,
              cursor: 'pointer',
              whiteSpace: 'nowrap',
            }}
          >
            {visual.actionLabel}
          </button>
        ) : (
          isUnread && (
            <button
              type="button"
              onClick={e => {
                e.stopPropagation();
                onMarkRead(item.id);
              }}
              style={{
                background: '#ffffff',
                color: '#475569',
                border: '1px solid #cbd5e1',
                borderRadius: 6,
                padding: '4px 10px',
                fontSize: 12,
                fontWeight: 600,
                cursor: 'pointer',
                whiteSpace: 'nowrap',
              }}
            >
              Mark read
            </button>
          )
        )}
      </div>
    </article>
  );
}
