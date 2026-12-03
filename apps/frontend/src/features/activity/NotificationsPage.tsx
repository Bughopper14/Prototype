import {AccessGate} from '@/features/crm/components/AccessGate';
import {useCrm} from '@/features/crm/components/CrmProvider';
import {EnhancedNotificationsPage} from '@/features/crm/components/lazy';

export default function NotificationsPage() {
  const {
    notifications,
    readNotificationIds,
    openApplication,
    markNotificationRead,
    markAllNotificationsRead,
  } = useCrm();
  return (
    <AccessGate authority="CRM_NOTIFICATION_VIEW" page="Notifications">
      <EnhancedNotificationsPage
        notifications={notifications}
        readNotificationIds={readNotificationIds}
        onOpen={openApplication}
        onMarkRead={markNotificationRead}
        onMarkAllRead={markAllNotificationsRead}
      />
    </AccessGate>
  );
}
