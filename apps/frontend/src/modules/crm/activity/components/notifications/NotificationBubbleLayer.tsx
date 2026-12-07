/** Floating live notification bubble stack shown across the CRM shell when new notifications arrive. */
import {NotificationGlyph} from '@/modules/crm/activity/components/notifications/NotificationGlyph';
import {
  formatNotificationSubtitle,
  getNotificationVisual,
} from '@/modules/crm/activity/lib/notification-meta';
import type {SystemNotificationItem} from '@/modules/crm/activity/lib/types';
import {useCrm} from '@/modules/crm/shell/components/CrmProvider';
import {X} from 'lucide-react';
import {useEffect, useRef, type CSSProperties} from 'react';
import {createPortal} from 'react-dom';
import './NotificationBubbleLayer.css';

const AUTO_DISMISS_MS = 10_000;

function BubbleCard({
  item,
  variant,
  onOpen,
  onDismiss,
}: {
  item: SystemNotificationItem;
  variant: string;
  onOpen: (item: SystemNotificationItem) => void;
  onDismiss: (id: string) => void;
}) {
  const timerRef = useRef<number | null>(null);
  const remainingRef = useRef<number>(AUTO_DISMISS_MS);
  const resumedAtRef = useRef<number>(Date.now());
  const visual = getNotificationVisual(item);
  const subtitle = formatNotificationSubtitle(item);
  const isCompact = variant === 'compact-chip';

  const clearTimer = () => {
    if (timerRef.current) {
      window.clearTimeout(timerRef.current);
      timerRef.current = null;
    }
  };

  const startTimer = () => {
    clearTimer();
    resumedAtRef.current = Date.now();
    timerRef.current = window.setTimeout(() => {
      remainingRef.current = 0;
      onDismiss(item.id);
    }, Math.max(0, remainingRef.current));
  };

  const pauseTimer = () => {
    if (timerRef.current) {
      const elapsed = Date.now() - resumedAtRef.current;
      remainingRef.current = Math.max(0, remainingRef.current - elapsed);
    }
    clearTimer();
  };

  useEffect(() => {
    remainingRef.current = AUTO_DISMISS_MS;
    startTimer();
    return clearTimer;
  }, [item.id]);

  const styleVars = {
    '--bubble-accent': visual.color,
    '--bubble-tint': visual.bg,
    '--bubble-duration': `${AUTO_DISMISS_MS}ms`,
  } as CSSProperties;
  const clickable = Boolean(item.applicationId);

  return (
    <div
      role="status"
      aria-live="polite"
      className={`notif-bubble notif-bubble--${variant} ${clickable ? 'is-clickable' : ''}`}
      style={styleVars}
      onClick={() => {
        onDismiss(item.id);
        if (clickable) onOpen(item);
      }}
      onMouseEnter={pauseTimer}
      onMouseLeave={startTimer}
    >
      <div className="notif-bubble-icon-wrap">
        <NotificationGlyph visual={visual} size={isCompact ? 30 : 36} />
      </div>

      <div className="notif-bubble-body">
        {!isCompact && (
          <div className="notif-bubble-meta-row">
            <span className="notif-bubble-tag">
              {[item.type, item.action].filter(Boolean).join(' - ') || 'Notification'}
            </span>
            {(item.stageName || item.stageCode) && (
              <span className="notif-bubble-stage">{item.stageName || item.stageCode}</span>
            )}
          </div>
        )}
        <div className="notif-bubble-title">{item.title}</div>
        {subtitle && <div className="notif-bubble-sub">{subtitle}</div>}
      </div>

      <div className="notif-bubble-actions">
        {item.applicationId && (
          <button
            type="button"
            className="notif-bubble-cta"
            onClick={e => {
              e.stopPropagation();
              onDismiss(item.id);
              onOpen(item);
            }}
          >
            {visual.actionLabel}
          </button>
        )}
        <button
          type="button"
          className="notif-bubble-close"
          aria-label="Dismiss notification bubble"
          onClick={e => {
            e.stopPropagation();
            onDismiss(item.id);
          }}
        >
          <X size={15} />
        </button>
      </div>

      <div className="notif-bubble-timer-track" aria-hidden="true">
        <div
          key={item.id}
          className="notif-bubble-timer-bar"
          onAnimationEnd={() => onDismiss(item.id)}
        />
      </div>
    </div>
  );
}

export function NotificationBubbleLayer() {
  const {
    liveBubbles,
    dismissBubble,
    openNotification,
    bubbleVariant,
    bubblePosition,
  } = useCrm();

  if (!liveBubbles.length || typeof document === 'undefined') return null;

  const visible = liveBubbles.slice(0, 3);

  return createPortal(
    <div
      className={`notif-bubble-stack is-${bubblePosition}`}
      aria-label="Live notification alerts"
    >
      {visible.map(item => (
        <BubbleCard
          key={item.id}
          item={item}
          variant={bubbleVariant}
          onOpen={openNotification}
          onDismiss={dismissBubble}
        />
      ))}
    </div>,
    document.body,
  );
}
