import {AccessGate} from '@/modules/crm/shell/components/AccessGate';
import {useCrm} from '@/modules/crm/shell/components/CrmProvider';
import {EnhancedNotificationsPage} from '@/modules/crm/shell/components/lazy';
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
    <AccessGate authority="CRM_NOTIFICATION_VIEW">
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
