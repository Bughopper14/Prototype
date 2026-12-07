import {AccessGate} from '@/features/crm/components/AccessGate';
import {useCrm} from '@/features/crm/components/CrmProvider';
import {EnhancedNotificationsPage} from '@/features/crm/components/lazy';
import {hasAuthority} from '@/shared/lib/auth';

export default function NotificationsPage() {
  const {
    user,
    notifications,
    openNotification,
    markNotificationRead,
    markAllNotificationsRead,
  } = useCrm();

  return (
    <AccessGate authority={['CRM_NOTIFICATION_VIEW', 'CRM_NOTIFICATION_ADMIN']} page="Notifications">
      <EnhancedNotificationsPage
        notifications={notifications}
        currentUser={user}
        currentUserId={user?.portalUserId}
        isAdmin={hasAuthority(user, 'CRM_NOTIFICATION_ADMIN')}
        onOpen={openNotification}
        onMarkRead={markNotificationRead}
        onMarkAllRead={markAllNotificationsRead}
      />
    </AccessGate>
  );
}
