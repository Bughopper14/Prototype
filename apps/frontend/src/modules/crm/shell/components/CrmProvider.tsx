import {ACTIVITY_EVENT, fetchActivities} from '@/modules/crm/activity/lib/activity-store';
import {
  isNotificationUnread,
  isOwnNotification,
  normalizeNotificationItem,
  resolveNotificationDestination,
} from '@/modules/crm/activity/lib/notification-meta';
import {
  loadBubblePosition,
  loadBubbleVariant,
  saveBubblePosition,
  saveBubbleVariant,
  type BubblePosition,
  type BubbleVariant,
} from '@/modules/crm/activity/components/notifications/bubble-config';
import {type SystemActivity, type SystemNotificationItem} from '@/modules/crm/activity/lib/types';
import {type CreatedApplicationInfo} from '@/modules/crm/applications/NewApplicationStart';
import {api} from '@/shared/lib/api';
import {hasAnyAuthority, hasAuthority} from '@/shared/lib/auth';
import {applicationHref, CRM_BASE, CRM_PAGES, inboxHref, pageHref, type InboxTarget} from '@/shared/lib/routes';
import {refreshMasterData, setMasterData} from '@/shared/master-data';
import {useConfirm, type ConfirmAsk} from '@/shared/ui/ConfirmDialog';
import {createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode} from 'react';
import {useLocation, useNavigate, useNavigationType} from 'react-router';

const NOTIFICATION_POLL_MS = 15_000;
const CREATED_APP_MS = 8_000;
const ROUTE_HISTORY_KEY = 'crm.routeHistory';
const MAX_ROUTE_HISTORY = 25;

function loadRouteHistory(): string[] {
  try {
    const raw = window.sessionStorage.getItem(ROUTE_HISTORY_KEY);
    const parsed = raw ? JSON.parse(raw) : [];
    return Array.isArray(parsed) ? parsed.filter((x): x is string => typeof x === 'string') : [];
  } catch {
    return [];
  }
}

function saveRouteHistory(entries: string[]) {
  try {
    window.sessionStorage.setItem(ROUTE_HISTORY_KEY, JSON.stringify(entries.slice(-MAX_ROUTE_HISTORY)));
  } catch {
    // ignore storage quota errors
  }
}

type CrmContextValue = {
  user: any;
  rows: any[];
  customers: any[];
  addCustomer: (customer: any) => void;
  loading: boolean;
  error: string;
  reload: () => Promise<void>;
  notify: (message: string, tone?: 'info' | 'error') => void;
  confirm: (ask: ConfirmAsk) => Promise<boolean>;
  openApplication: (id: string, tab?: number, stage?: string) => void;
  openInbox: (target?: InboxTarget) => void;
  startNewApplication: (customerId?: string) => void;
  newAppModal: {open: boolean; customerId?: string};
  closeNewApplication: () => void;
  completeNewApplication: (created: CreatedApplicationInfo) => Promise<void>;
  recentlyCreatedAppId: string | null;
  goTo: (pageName: string) => void;
  goBack: (fallback?: string) => void;
  inboxCount: number;
  refreshInboxCount: () => Promise<void>;
  notifications: SystemNotificationItem[];
  unreadNotifications: number;
  liveBubbles: SystemNotificationItem[];
  dismissBubble: (id: string) => void;
  pushTestBubble: (item: SystemNotificationItem) => void;
  bubbleVariant: BubbleVariant;
  setBubbleVariant: (variant: BubbleVariant) => void;
  bubblePosition: BubblePosition;
  setBubblePosition: (position: BubblePosition) => void;
  openNotification: (item: SystemNotificationItem) => void;
  markNotificationRead: (id: string) => Promise<void>;
  markNotificationsRead: (ids: string[]) => Promise<void>;
  markAllNotificationsRead: () => Promise<void>;
  activities: SystemActivity[];
  /** False until the first read of the activity feed has finished (so the Activity screen does not show "No activity yet" while it loads). */
  activitiesLoaded: boolean;
};

const CrmContext = createContext<CrmContextValue | null>(null);

export function useCrm() {
  const value = useContext(CrmContext);
  if (!value) throw new Error('useCrm must be used inside <CrmProvider>');
  return value;
}

/** Loads the data every CRM page needs (applications, customers, master data, notifications) once per session. */
export function CrmProvider({user, children}: {user: any; children: ReactNode}) {
  const navigate = useNavigate();
  const location = useLocation();
  const navigationType = useNavigationType();
  const {pathname} = location;
  const currentUrl = `${location.pathname}${location.search}${location.hash}`;
  const routeHistoryRef = useRef<string[]>(loadRouteHistory());

  useEffect(() => {
    if (pathname === `${CRM_BASE}/applications/new`) return;
    const stack = [...routeHistoryRef.current];
    if (navigationType === 'REPLACE') {
      if (stack.length > 0) stack[stack.length - 1] = currentUrl;
      else stack.push(currentUrl);
    } else if (navigationType === 'POP') {
      if (stack.length >= 2 && stack[stack.length - 2] === currentUrl) stack.pop();
      else if (stack[stack.length - 1] !== currentUrl) stack.push(currentUrl);
    } else {
      if (stack[stack.length - 1] !== currentUrl) stack.push(currentUrl);
    }
    const trimmed = stack.slice(-MAX_ROUTE_HISTORY);
    routeHistoryRef.current = trimmed;
    saveRouteHistory(trimmed);
  }, [currentUrl, pathname, navigationType]);
  const [rows, setRows] = useState<any[]>([]);
  const [customers, setCustomers] = useState<any[]>([]);
  const [serverNotifications, setServerNotifications] = useState<SystemNotificationItem[]>([]);
  const [liveBubbles, setLiveBubbles] = useState<SystemNotificationItem[]>([]);
  const [bubbleVariant, setBubbleVariantState] = useState<BubbleVariant>(() => loadBubbleVariant());
  const [bubblePosition, setBubblePositionState] = useState<BubblePosition>(() => loadBubblePosition());
  const seenNotifUserRef = useRef<number | string | null>(null);
  const seenNotifIdsRef = useRef<Set<string>>(new Set());
  const [activities, setActivities] = useState<SystemActivity[]>([]);
  const [activitiesLoaded, setActivitiesLoaded] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [confirm, confirmDialog] = useConfirm();
  const [newAppModal, setNewAppModal] = useState<{open: boolean; customerId?: string}>({open: false});
  const [recentlyCreatedAppId, setRecentlyCreatedAppId] = useState<string | null>(null);
  const [inboxCount, setInboxCount] = useState<number>(0);

  const setBubbleVariant = useCallback((variant: BubbleVariant) => {
    setBubbleVariantState(variant);
    saveBubbleVariant(variant);
  }, []);

  const setBubblePosition = useCallback((position: BubblePosition) => {
    setBubblePositionState(position);
    saveBubblePosition(position);
  }, []);

  const dismissBubble = useCallback((id: string) => {
    setLiveBubbles(prev => prev.filter(item => item.id !== id));
  }, []);

  const pushTestBubble = useCallback((item: SystemNotificationItem) => {
    setLiveBubbles(prev => [item, ...prev.filter(x => x.id !== item.id)].slice(0, 6));
  }, []);

  const applyFetchedNotifications = useCallback(
    (rawList: any) => {
      const normalized = (Array.isArray(rawList) ? rawList : []).map(normalizeNotificationItem);
      setServerNotifications(normalized);

      const currentUserId = user?.portalUserId ?? null;
      if (currentUserId == null || currentUserId === '') {
        seenNotifUserRef.current = null;
        seenNotifIdsRef.current = new Set();
        return;
      }

      if (seenNotifUserRef.current !== currentUserId) {
        seenNotifUserRef.current = currentUserId;
        seenNotifIdsRef.current = new Set(normalized.map(n => n.id));
        return;
      }

      const newlyArrived = normalized.filter(
        n =>
          !seenNotifIdsRef.current.has(n.id) &&
          isOwnNotification(n, currentUserId) &&
          isNotificationUnread(n),
      );
      for (const n of normalized) seenNotifIdsRef.current.add(n.id);

      if (newlyArrived.length) {
        setLiveBubbles(prev => {
          const existingIds = new Set(prev.map(x => x.id));
          const fresh = newlyArrived.filter(n => !existingIds.has(n.id));
          return fresh.length ? [...fresh, ...prev].slice(0, 6) : prev;
        });
      }
    },
    [user?.portalUserId],
  );

  const refreshNotifications = useCallback(() => {
    if (!hasAnyAuthority(user, 'CRM_NOTIFICATION_VIEW', 'CRM_NOTIFICATION_ADMIN')) return Promise.resolve();
    return api('/notifications')
      .then(list => applyFetchedNotifications(list))
      .catch(() => {});
  }, [user, applyFetchedNotifications]);

  const refreshInboxCount = useCallback(async () => {
    if (hasAuthority(user, 'CRM_APPLICATION_VIEW')) {
      try {
        const res = await api('/inbox');
        setInboxCount(Number(res?.counts?.total || 0));
      } catch {
        // ignore background badge refresh errors
      }
    }
    void refreshNotifications();
  }, [user, refreshNotifications]);

  const notify = useCallback((message: string, tone?: 'info' | 'error') => {
    const resolvedTone = tone ?? (/^(failed|could not|error|cannot)/i.test(message.trim()) ? 'error' : 'info');
    const item: SystemNotificationItem = {
      id: `toast:${Date.now()}:${Math.random().toString(36).slice(2, 6)}`,
      companyName: '',
      type: resolvedTone === 'error' ? 'ALERT' : 'SYSTEM',
      action: resolvedTone === 'error' ? 'ERROR' : 'SAVED',
      title: message,
      message: '',
      priority: resolvedTone === 'error' ? 'high' : 'normal',
      createdAt: new Date().toISOString(),
      isLiveAction: true,
      isRead: false,
      readAt: null,
    };
    setLiveBubbles(prev => [item, ...prev].slice(0, 6));
  }, []);

  const reload = useCallback(async () => {
    setLoading(true);
    try {
      // Only ask for what the user's role may read; the API refuses the rest.
      const can = (authority: string) => hasAuthority(user, authority);
      const [applications, customerList, masterData, notifications] = await Promise.all([
        can('CRM_APPLICATION_VIEW') ? api('/applications') : [],
        can('CRM_CUSTOMER_VIEW') || can('CRM_APPLICATION_CREATE') ? api('/customers') : [],
        api('/master-data'),
        hasAnyAuthority(user, 'CRM_NOTIFICATION_VIEW', 'CRM_NOTIFICATION_ADMIN') ? api('/notifications') : [],
      ]);
      applyFetchedNotifications(notifications);
      setMasterData(masterData);
      setRows(applications);
      setCustomers(customerList);
      if (can('CRM_ACTIVITY_VIEW')) {
        fetchActivities()
          .then(setActivities)
          .catch(() => {})
          .finally(() => setActivitiesLoaded(true));
      } else setActivitiesLoaded(true);
      if (can('CRM_APPLICATION_VIEW')) {
        api('/inbox')
          .then(res => setInboxCount(Number(res?.counts?.total || 0)))
          .catch(() => {});
      }
      setError('');
    } catch (e: any) {
      if (!e?.message?.toLowerCase().includes('session')) {
        setError(e?.message || 'Could not load the data');
      }
    } finally {
      setLoading(false);
    }
  }, [user]);

  useEffect(() => {
    reload();
  }, [reload]);

  // Refresh master catalog quietly on window focus/tab return so DB or other-tab is_active edits reflect right away.
  useEffect(() => {
    const syncCatalog = () => {
      if (document.visibilityState === 'hidden') return;
      void refreshMasterData().catch(() => {});
    };
    window.addEventListener('focus', syncCatalog);
    document.addEventListener('visibilitychange', syncCatalog);
    return () => {
      window.removeEventListener('focus', syncCatalog);
      document.removeEventListener('visibilitychange', syncCatalog);
    };
  }, []);

  // Load the OCR models in the background once, so the first scan is fast
  useEffect(() => {
    api('/ocr/warmup', 'POST', {}).catch(() => {});
  }, []);

  // Keep the notification badge and live bubble queue fresh.
  useEffect(() => {
    let live = true;
    const refresh = () => {
      if (!hasAnyAuthority(user, 'CRM_NOTIFICATION_VIEW', 'CRM_NOTIFICATION_ADMIN')) return;
      void api('/notifications')
        .then(list => live && applyFetchedNotifications(list))
        .catch(() => {});
    };
    const onVisibility = () => {
      if (document.visibilityState === 'visible') refresh();
    };
    const timer = setInterval(refresh, NOTIFICATION_POLL_MS);
    window.addEventListener('storage', refresh);
    window.addEventListener('focus', refresh);
    document.addEventListener('visibilitychange', onVisibility);
    return () => {
      live = false;
      clearInterval(timer);
      window.removeEventListener('storage', refresh);
      window.removeEventListener('focus', refresh);
      document.removeEventListener('visibilitychange', onVisibility);
    };
  }, [user, applyFetchedNotifications]);

  useEffect(() => {
    const sync = () => {
      if (hasAuthority(user, 'CRM_ACTIVITY_VIEW')) fetchActivities().then(setActivities).catch(() => {});
      void refreshNotifications();
    };
    window.addEventListener(ACTIVITY_EVENT, sync);
    return () => {
      window.removeEventListener(ACTIVITY_EVENT, sync);
    };
  }, [user, refreshNotifications]);

  const notifications = useMemo<SystemNotificationItem[]>(
    () =>
      [...serverNotifications].sort(
        (a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime(),
      ),
    [serverNotifications],
  );

  const markNotificationRead = async (id: string) => {
    setLiveBubbles(prev => prev.filter(n => n.id !== id));
    const target = serverNotifications.find(n => n.id === id);
    if (!target || !isOwnNotification(target, user?.portalUserId)) return;
    if (!isNotificationUnread(target)) return;
    const now = new Date().toISOString();
    setServerNotifications(prev =>
      prev.map(n => (n.id === id && isNotificationUnread(n) ? {...n, isRead: true, readAt: now} : n)),
    );
    await api(`/notifications/${id}/read`, 'PATCH', {}).catch(() => {});
  };

  const markNotificationsRead = async (ids: string[]) => {
    const idSet = new Set(ids.filter(Boolean));
    setLiveBubbles(prev => prev.filter(n => !idSet.has(n.id)));
    const ownIds = serverNotifications
      .filter(n => idSet.has(n.id) && isOwnNotification(n, user?.portalUserId) && isNotificationUnread(n))
      .map(n => n.id);
    if (!ownIds.length) return;
    const ownSet = new Set(ownIds);
    const now = new Date().toISOString();
    setServerNotifications(prev =>
      prev.map(n => (ownSet.has(n.id) ? {...n, isRead: true, readAt: now} : n)),
    );
    await api('/notifications/read-batch', 'PATCH', {ids: ownIds}).catch(() => {});
  };

  const markAllNotificationsRead = async () => {
    setLiveBubbles(prev => prev.filter(n => !isOwnNotification(n, user?.portalUserId)));
    const hasOwnUnread = serverNotifications.some(
      n => isOwnNotification(n, user?.portalUserId) && isNotificationUnread(n),
    );
    if (!hasOwnUnread) return;
    const now = new Date().toISOString();
    setServerNotifications(prev =>
      prev.map(n =>
        isOwnNotification(n, user?.portalUserId) && isNotificationUnread(n)
          ? {...n, isRead: true, readAt: now}
          : n,
      ),
    );
    await api('/notifications/read-all', 'PATCH', {}).catch(() => {});
  };

  const openNotification = useCallback(
    (item: SystemNotificationItem) => {
      if (isNotificationUnread(item) && !item.isLiveAction) {
        void markNotificationRead(item.id);
      } else {
        dismissBubble(item.id);
      }
      if (!item.applicationId && (item.type === 'SYSTEM' || item.type === 'ALERT')) return;
      const dest = resolveNotificationDestination(item, user?.portalUserId);
      if (dest.kind === 'inbox') {
        navigate(inboxHref(dest.target), {state: {from: currentUrl}});
      } else if (dest.kind === 'application') {
        navigate(applicationHref(dest.appId), {
          state: {
            from: currentUrl,
            ...(dest.tab !== undefined ? {tab: dest.tab} : {}),
            ...(dest.stage ? {stage: dest.stage} : {}),
          },
        });
      } else {
        navigate(`${CRM_BASE}/notifications`);
      }
    },
    [user?.portalUserId, navigate, currentUrl, dismissBubble],
  );

  const startNewApplication = useCallback(
    (customerId?: string) => {
      if (!hasAuthority(user, 'CRM_APPLICATION_CREATE')) {
        notify('Your role is not allowed to create applications.', 'error');
        return;
      }
      setNewAppModal({open: true, customerId});
    },
    [user, notify],
  );

  const closeNewApplication = useCallback(() => {
    setNewAppModal({open: false});
  }, []);

  const completeNewApplication = useCallback(
    async (created: CreatedApplicationInfo) => {
      setNewAppModal({open: false});
      await reload();
      setRecentlyCreatedAppId(created.id);
      const item: SystemNotificationItem = {
        id: `created:${created.id}:${Date.now()}`,
        applicationId: created.id,
        applicationNumber: created.applicationNumber,
        companyName: created.companyName,
        tabIndex: 0,
        type: 'APPLICATION',
        action: 'CREATED',
        title: 'Application created',
        message: 'Choose FAP or Pre-analysis',
        createdAt: new Date().toISOString(),
        isLiveAction: true,
        isRead: false,
        readAt: null,
      };
      setLiveBubbles(prev => [item, ...prev.filter(x => x.id !== item.id)].slice(0, 6));
      // Ensure the user lands on All Applications without pre-selecting any stage
      if (pathname !== CRM_PAGES[1].href) {
        navigate(CRM_PAGES[1].href);
      }
      setTimeout(() => {
        setRecentlyCreatedAppId(prev => (prev === created.id ? null : prev));
      }, CREATED_APP_MS);
    },
    [reload, pathname, navigate],
  );

  const goBack = useCallback(
    (fallback = CRM_PAGES[1].href) => {
      const fromState = typeof (location.state as any)?.from === 'string' ? String((location.state as any).from) : '';
      const newAppHref = `${CRM_BASE}/applications/new`;
      if (fromState && fromState !== currentUrl && fromState !== newAppHref) {
        const stack = routeHistoryRef.current;
        if (stack.length && stack[stack.length - 1] === currentUrl) {
          routeHistoryRef.current = stack.slice(0, -1);
          saveRouteHistory(routeHistoryRef.current);
        }
        navigate(fromState);
        return;
      }
      const stack = routeHistoryRef.current;
      let idx = stack.length - 1;
      while (idx >= 0 && (stack[idx] === currentUrl || stack[idx] === newAppHref)) idx -= 1;
      if (idx >= 0) {
        const target = stack[idx];
        routeHistoryRef.current = stack.slice(0, idx + 1);
        saveRouteHistory(routeHistoryRef.current);
        navigate(target);
        return;
      }
      navigate(fallback);
    },
    [currentUrl, location.state, navigate],
  );

  const value: CrmContextValue = {
    user,
    rows,
    customers,
    addCustomer: customer => setCustomers(previous => [customer, ...previous]),
    loading,
    error,
    reload,
    notify,
    confirm,
    openApplication: (id, tab, stage) => {
      navigate(applicationHref(id), {
        state: {
          from: currentUrl,
          ...(tab !== undefined ? {tab} : {}),
          ...(stage ? {stage} : {}),
        },
      });
    },
    openInbox: target => {
      navigate(inboxHref(target), {state: {from: currentUrl}});
    },
    startNewApplication,
    newAppModal,
    closeNewApplication,
    completeNewApplication,
    recentlyCreatedAppId,
    goTo: name => navigate(pageHref(name)),
    goBack,
    inboxCount,
    refreshInboxCount,
    notifications,
    unreadNotifications: notifications.filter(
      n => isOwnNotification(n, user?.portalUserId) && isNotificationUnread(n),
    ).length,
    liveBubbles,
    dismissBubble,
    pushTestBubble,
    bubbleVariant,
    setBubbleVariant,
    bubblePosition,
    setBubblePosition,
    openNotification,
    markNotificationRead,
    markNotificationsRead,
    markAllNotificationsRead,
    activities,
    activitiesLoaded,
  };

  return (
    <CrmContext.Provider value={value}>
      {children}
      {confirmDialog}
    </CrmContext.Provider>
  );
}
