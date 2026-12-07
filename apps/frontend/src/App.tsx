import {lazy, Suspense} from 'react';
import {Navigate, Route, Routes, useLocation} from 'react-router';
import {RequireSession} from '@/shared/lib/session';
import {ErrorBoundary} from '@/shared/ui/ErrorBoundary';
import {ErrorPage} from '@/shared/ui/ErrorPage';

// Each area is its own chunk, downloaded the first time the user opens it.
const LoginPage = lazy(() => import('@/modules/users/auth/LoginPage'));
const GalleryPage = lazy(() => import('@/modules/users/portal/GalleryPage'));
const UserManagementPage = lazy(() => import('@/modules/users/user-management/UserManagementPage'));
const CrmLayout = lazy(() => import('@/modules/crm/shell/CrmLayout'));
const OverviewPage = lazy(() => import('@/modules/crm/overview/OverviewPage'));
const ApplicationsPage = lazy(() => import('@/modules/crm/applications/ApplicationsPage'));
const NewApplicationPage = lazy(() => import('@/modules/crm/applications/NewApplicationPage'));
const ApplicationPage = lazy(() => import('@/modules/crm/applications/ApplicationPage'));
const DocumentDeskPage = lazy(() => import('@/modules/crm/documents/DocumentDeskPage'));
const CustomersPage = lazy(() => import('@/modules/crm/customers/CustomersPage'));
const MasterDataPage = lazy(() => import('@/modules/crm/master-data/MasterDataPage'));
const WorkflowPage = lazy(() => import('@/modules/crm/workflow/WorkflowPage'));
const NotificationsPage = lazy(() => import('@/modules/crm/activity/NotificationsPage'));
const ActivityPage = lazy(() => import('@/modules/crm/activity/ActivityPage'));
const InboxPage = lazy(() => import('@/modules/crm/inbox/InboxPage'));

export function App() {
  const location = useLocation();
  return (
    <ErrorBoundary resetKey={location.key}>
    <Suspense fallback={<div className="loading-strip" />}>
      <Routes>
        <Route path="/" element={<Navigate to="/gallery" replace />} />
        <Route path="/login" element={<LoginPage />} />
        <Route
          path="/gallery"
          element={
            <RequireSession>
              <GalleryPage />
            </RequireSession>
          }
        />
        <Route
          path="/user-management"
          element={
            <RequireSession>
              <UserManagementPage />
            </RequireSession>
          }
        />
        <Route
          path="/crm-dashboard"
          element={
            <RequireSession>
              <CrmLayout />
            </RequireSession>
          }
        >
          <Route index element={<OverviewPage />} />
          <Route path="applications" element={<ApplicationsPage />} />
          <Route path="applications/new" element={<NewApplicationPage />} />
          <Route path="applications/:id" element={<ApplicationPage />} />
          <Route path="document-desk" element={<DocumentDeskPage />} />
          <Route path="customers" element={<CustomersPage />} />
          <Route path="customers/:customerKey" element={<CustomersPage />} />
          <Route path="master-data" element={<MasterDataPage />} />
          <Route path="master-data/:category" element={<MasterDataPage />} />
          <Route path="master-data/:category/:level" element={<MasterDataPage />} />
          <Route path="workflows" element={<WorkflowPage />} />
          <Route path="workflows/:workflowId" element={<WorkflowPage />} />
          <Route path="workflow-pipeline" element={<Navigate to="/crm-dashboard/workflows" replace />} />
          <Route path="notifications" element={<NotificationsPage />} />
          <Route path="activity" element={<ActivityPage />} />
          <Route path="inbox" element={<InboxPage />} />
          <Route path="*" element={<ErrorPage kind="page-not-found" homeHref="/crm-dashboard" homeLabel="Back to dashboard" embedded />} />
        </Route>
        <Route path="*" element={<ErrorPage kind="page-not-found" />} />
      </Routes>
    </Suspense>
    </ErrorBoundary>
  );
}
