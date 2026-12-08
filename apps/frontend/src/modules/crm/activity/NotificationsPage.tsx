import {AccessGate} from '@/modules/crm/shell/components/AccessGate';
import {useCrm} from '@/modules/crm/shell/components/CrmProvider';
import {EnhancedNotificationsPage} from '@/modules/crm/shell/components/lazy';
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
    <AccessGate authority={['CRM_NOTIFICATION_VIEW', 'CRM_NOTIFICATION_ADMIN_VIEW']}>
      <EnhancedNotificationsPage
        notifications={notifications}
        currentUser={user}
        currentUserId={user?.portalUserId}
        isAdmin={hasAuthority(user, 'CRM_NOTIFICATION_ADMIN_VIEW')}
        onOpen={openNotification}
        onMarkRead={markNotificationRead}
        onMarkAllRead={markAllNotificationsRead}
      />
    </AccessGate>
  );
}
