import {lazy, Suspense, type ComponentProps, type ComponentType} from 'react';

/**
 * Heavy, rarely-opened screens are code-split: their JavaScript (and dependencies such as the 5,000-line FAP
 * template) is downloaded only when the user first opens them.
 */
const Loading = () => <div className="loading-screen">Loading…</div>;

function lazyComponent<T extends ComponentType<any>>(load: () => Promise<T>) {
  const Lazy = lazy(async () => ({default: await load()}));
  return (props: ComponentProps<T>) => (
    <Suspense fallback={<Loading />}>
      <Lazy {...(props as any)} />
    </Suspense>
  );
}

export const PreAnalysisForm = lazyComponent(() =>
  import('@/modules/crm/preanalysis/components/PreAnalysisForm').then(m => m.PreAnalysisForm),
);

export const NibOcrModal = lazyComponent(() =>
  import('@/modules/crm/ocr/components/NibOcrModal').then(m => m.NibOcrModal),
);

export const NpwpOcrModal = lazyComponent(() =>
  import('@/modules/crm/ocr/components/NpwpOcrModal').then(m => m.NpwpOcrModal),
);

export const FapSheetPreview = lazyComponent(() =>
  import('@/modules/crm/fap/components/FapSheetPreview').then(m => m.FapSheetPreview),
);

export const ActivityPage = lazyComponent(() =>
  import('@/modules/crm/activity/components/ActivityFeed').then(m => m.ActivityPage),
);

export const EnhancedNotificationsPage = lazyComponent(() =>
  import('@/modules/crm/activity/components/NotificationsFeed').then(m => m.EnhancedNotificationsPage),
);
