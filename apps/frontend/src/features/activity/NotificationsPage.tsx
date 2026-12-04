import {AccessGate} from '@/features/crm/components/AccessGate';
import {useCrm} from '@/features/crm/components/CrmProvider';
import {EnhancedNotificationsPage} from '@/features/crm/components/lazy';
import {checkIsAdmin} from '@/shared/lib/auth';

export default function NotificationsPage() {
  const {
    user,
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
        isAdmin={checkIsAdmin(user)}
        onOpen={openApplication}
        onMarkRead={markNotificationRead}
        onMarkAllRead={markAllNotificationsRead}
      />
    </AccessGate>
  );
}
