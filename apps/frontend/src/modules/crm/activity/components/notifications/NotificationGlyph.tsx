/** Circular semantic icon badge for notification items (used in both Notifications page and navbar bell popover). */
import type {NotificationVisual} from '@/modules/crm/activity/lib/notification-meta';
import {AlertCircle, Check, Clock, Trash2, User, X} from 'lucide-react';

export function NotificationGlyph({visual, size = 34}: {visual: NotificationVisual; size?: number}) {
  const iconSize = Math.round(size * 0.48);
  const renderIcon = () => {
    switch (visual.kind) {
      case 'rejected':
        return <X size={iconSize} strokeWidth={2.4} />;
      case 'deleted':
        return <Trash2 size={iconSize} strokeWidth={2.1} />;
      case 'waiting':
        return <Clock size={iconSize} strokeWidth={2.2} />;
      case 'deed-approved':
      case 'approved':
        return <Check size={iconSize} strokeWidth={2.4} />;
      case 'overdue':
        return <AlertCircle size={iconSize} strokeWidth={2.2} />;
      case 'assigned':
        return <User size={iconSize} strokeWidth={2.1} />;
    }
  };

  return (
    <span
      style={{
        width: size,
        height: size,
        borderRadius: '50%',
        background: visual.bg,
        color: visual.color,
        display: 'inline-flex',
        alignItems: 'center',
        justifyContent: 'center',
        flexShrink: 0,
      }}
      aria-hidden="true"
    >
      {renderIcon()}
    </span>
  );
}
