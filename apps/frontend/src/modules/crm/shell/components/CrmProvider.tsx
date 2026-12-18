import {SESSION_REASON_OF_CODE, type ErrorCode} from '@liugong/shared';
import {ACTIVITY_EVENT, fetchActivities} from '@/modules/crm/activity/lib/activity-store';
import {
  isNotificationUnread,
  isOwnNotification,
  normalizeNotificationItem,
  resolveNotificationDestination,
} from '@/modules/crm/activity/lib/notification-meta';
import {type SystemActivity, type SystemNotificationItem} from '@/modules/crm/activity/lib/types';
import {type CreatedApplicationInfo} from '@/modules/crm/applications/NewApplicationStart';
import {api} from '@/shared/lib/api';
import {hasAnyAuthority, hasAuthority} from '@/shared/lib/auth';
import {claimBottomToastSlot, releaseBottomToastSlot} from '@/shared/lib/toast-order';
import {applicationHref, CRM_BASE, CRM_PAGES, inboxHref, pageHref, type InboxTarget} from '@/shared/lib/routes';
import {refreshAttachedRulesOnReturn, refreshMasterData, useRuleCharFilter} from '@/shared/master-data';
import {useConfirm, type ConfirmAsk} from '@/shared/ui/ConfirmDialog';
import {usePdfPassword, type AskPdfPassword} from '@/shared/ui/PdfPasswordDialog';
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
  /** True once the first load of applications and customers has finished, also when it failed (see loadError). */
  dataLoaded: boolean;
  error: string;
  /** What the last load failed with, or null: a screen can then tell "could not be loaded" from "not found". */
  loadError: unknown;
  /** The same, but only while nothing was ever loaded: the screens have no data to show (see CrmDataGate). */
  firstLoadError: unknown;
  actionError: {id: number; message: string} | null;
  clearActionError: () => void;
  reload: () => Promise<void>;
  notify: (message: string, tone?: 'info' | 'error') => void;
  confirm: (ask: ConfirmAsk) => Promise<boolean>;
  /** Asks the password of a password-protected PDF and tries it (see PdfPasswordDialog). */
  askPdfPassword: AskPdfPassword;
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
  openNotification: (item: SystemNotificationItem) => void;
  markNotificationRead: (id: string) => Promise<void>;
  markNotificationsRead: (ids: string[]) => Promise<void>;
  markAllNotificationsRead: () => Promise<void>;
  activities: SystemActivity[];
  /** False until the first read of the activity feed has finished (so the Activity screen does not show "No activity yet" while it loads). */
  activitiesLoaded: boolean;
  /** What the read of the activity feed failed with, or null. */
  activitiesError: unknown;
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
  // special characters rules also keep refused characters out while typing
  useRuleCharFilter();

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
  const serverNotificationsRef = useRef<SystemNotificationItem[]>([]);
  serverNotificationsRef.current = serverNotifications;
  const pendingReadRef = useRef<Map<string, string>>(new Map());
  const [liveBubbles, setLiveBubbles] = useState<SystemNotificationItem[]>([]);
  const seenNotifUserRef = useRef<number | string | null>(null);
  const seenNotifIdsRef = useRef<Set<string>>(new Set());
  const [activities, setActivities] = useState<SystemActivity[]>([]);
  const [activitiesLoaded, setActivitiesLoaded] = useState(false);
  const [loading, setLoading] = useState(false);
  const [dataLoaded, setDataLoaded] = useState(false);
  const [error, setError] = useState('');
  const [loadError, setLoadError] = useState<unknown>(null);
  const [hasData, setHasData] = useState(false);
  const [activitiesError, setActivitiesError] = useState<unknown>(null);
  const [actionError, setActionError] = useState<{id: number; message: string} | null>(null);
  const [confirm, confirmDialog] = useConfirm();
  const [askPdfPassword, pdfPasswordDialog] = usePdfPassword();
  const [newAppModal, setNewAppModal] = useState<{open: boolean; customerId?: string}>({open: false});
  const [recentlyCreatedAppId, setRecentlyCreatedAppId] = useState<string | null>(null);
  const [inboxCount, setInboxCount] = useState<number>(0);

  const dismissBubble = useCallback((id: string) => {
    setLiveBubbles(prev => prev.filter(item => item.id !== id));
  }, []);

  const applyFetchedNotifications = useCallback(
    (rawList: any) => {
      const normalized = (Array.isArray(rawList) ? rawList : []).map(normalizeNotificationItem).map(item => {
        const pendingReadAt = pendingReadRef.current.get(item.id);
        return pendingReadAt && isNotificationUnread(item)
          ? {...item, isRead: true, readAt: item.readAt || pendingReadAt}
          : item;
      });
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
          isOwnNotification(n, user) &&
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
    [user],
  );

  const refreshNotifications = useCallback(() => {
    if (!hasAnyAuthority(user, 'CRM_NOTIFICATION_VIEW', 'CRM_NOTIFICATION_ADMIN_VIEW')) return Promise.resolve();
    return api('/notifications')
      .then(list => applyFetchedNotifications(list))
      .catch(() => {});
  }, [user, applyFetchedNotifications]);

  const refreshInboxCount = useCallback(async () => {
    if (hasAnyAuthority(user, 'CRM_APPLICATION_VIEW', 'CRM_APPLICATION_VIEW_ALL')) {
      try {
        const res = await api('/inbox');
        setInboxCount(Number(res?.counts?.total || 0));
      } catch {
        // ignore background badge refresh errors
      }
    }
    void refreshNotifications();
  }, [user, refreshNotifications]);

  const clearActionError = useCallback(() => {
    setActionError(null);
    releaseBottomToastSlot(clearActionError);
  }, []);

  useEffect(() => {
    if (!actionError) return;
    const timer = window.setTimeout(clearActionError, 8000);
    return () => window.clearTimeout(timer);
  }, [actionError, clearActionError]);

  const notify = useCallback(
    (message: string, tone?: 'info' | 'error') => {
      const resolvedTone = tone ?? (/^(failed|could not|error|cannot)/i.test(message.trim()) ? 'error' : 'info');
      // Only notifications saved in crm_application_notifications appear as notification bubbles; local actions stay quiet unless an error needs attention.
      if (resolvedTone !== 'error') return;
      claimBottomToastSlot(clearActionError);
      setActionError({id: Date.now(), message});
    },
    [clearActionError],
  );

  const reload = useCallback(async () => {
    setLoading(true);
    try {
      // Only ask for what the user's role may read; the API refuses the rest.
      const can = (authority: string) => hasAuthority(user, authority);
      const canViewApps = hasAnyAuthority(user, 'CRM_APPLICATION_VIEW', 'CRM_APPLICATION_VIEW_ALL');
      const [applications, customerList, , notifications] = await Promise.all([
        canViewApps ? api('/applications') : [],
        hasAnyAuthority(user, 'CRM_CUSTOMER_VIEW', 'CRM_CUSTOMER_VIEW_ALL', 'CRM_APPLICATION_CREATE') ? api('/customers') : [],
        // through the shared loader: a page that asks for the catalog at the same time (application page, focus) waits for this one request
        refreshMasterData(true),
        hasAnyAuthority(user, 'CRM_NOTIFICATION_VIEW', 'CRM_NOTIFICATION_ADMIN_VIEW') ? api('/notifications') : [],
      ]);
      applyFetchedNotifications(notifications);
      setRows(applications);
      setCustomers(customerList);
      setHasData(true);
      if (can('CRM_ACTIVITY_VIEW')) {
        fetchActivities()
          .then(list => {
            setActivities(list);
            setActivitiesError(null);
          })
          .catch(setActivitiesError)
          .finally(() => setActivitiesLoaded(true));
      } else setActivitiesLoaded(true);
      if (canViewApps) {
        api('/inbox')
          .then(res => setInboxCount(Number(res?.counts?.total || 0)))
          .catch(() => {});
      }
      setError('');
      setLoadError(null);
    } catch (e: any) {
      if (!SESSION_REASON_OF_CODE[e?.code as ErrorCode]) {
        setError(e?.message || 'Could not load the data');
        setLoadError(e);
      }
    } finally {
      setLoading(false);
      setDataLoaded(true);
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
      refreshAttachedRulesOnReturn();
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
      if (!hasAnyAuthority(user, 'CRM_NOTIFICATION_VIEW', 'CRM_NOTIFICATION_ADMIN_VIEW')) return;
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

  const markNotificationRead = useCallback(
    async (id: string) => {
      setLiveBubbles(prev => prev.filter(n => n.id !== id));
      if (pendingReadRef.current.has(id)) return;
      const target = serverNotificationsRef.current.find(n => n.id === id);
      if (!target || !isOwnNotification(target, user)) return;
      if (!isNotificationUnread(target)) return;
      const prevState = {isRead: target.isRead, readAt: target.readAt};
      const now = new Date().toISOString();
      pendingReadRef.current.set(id, now);
      setServerNotifications(prev =>
        prev.map(n => (n.id === id && isNotificationUnread(n) ? {...n, isRead: true, readAt: now} : n)),
      );
      try {
        await api(`/notifications/${id}/read`, 'PATCH', {});
      } catch {
        setServerNotifications(prev =>
          prev.map(n => (n.id === id ? {...n, isRead: prevState.isRead, readAt: prevState.readAt} : n)),
        );
      } finally {
        pendingReadRef.current.delete(id);
      }
    },
    [user],
  );

  const markNotificationsRead = useCallback(
    async (ids: string[]) => {
      const idSet = new Set(ids.filter(Boolean));
      setLiveBubbles(prev => prev.filter(n => !idSet.has(n.id)));
      const ownTargets = serverNotificationsRef.current.filter(
        n => idSet.has(n.id) && isOwnNotification(n, user) && isNotificationUnread(n),
      );
      const ownIds = ownTargets.map(n => n.id);
      if (!ownIds.length) return;
      const prevMap = new Map(ownTargets.map(n => [n.id, {isRead: n.isRead, readAt: n.readAt}]));
      const ownSet = new Set(ownIds);
      const now = new Date().toISOString();
      for (const id of ownIds) pendingReadRef.current.set(id, now);
      setServerNotifications(prev =>
        prev.map(n => (ownSet.has(n.id) ? {...n, isRead: true, readAt: now} : n)),
      );
      try {
        await api('/notifications/read-batch', 'PATCH', {ids: ownIds});
      } catch {
        setServerNotifications(prev =>
          prev.map(n => {
            const old = prevMap.get(n.id);
            return old ? {...n, isRead: old.isRead, readAt: old.readAt} : n;
          }),
        );
      } finally {
        for (const id of ownIds) pendingReadRef.current.delete(id);
      }
    },
    [user],
  );

  const markAllNotificationsRead = useCallback(async () => {
    setLiveBubbles(prev => prev.filter(n => !isOwnNotification(n, user)));
    const ownTargets = serverNotificationsRef.current.filter(
      n => isOwnNotification(n, user) && isNotificationUnread(n),
    );
    if (!ownTargets.length) return;
    const prevMap = new Map(ownTargets.map(n => [n.id, {isRead: n.isRead, readAt: n.readAt}]));
    const ownIds = ownTargets.map(n => n.id);
    const ownSet = new Set(ownIds);
    const now = new Date().toISOString();
    for (const id of ownIds) pendingReadRef.current.set(id, now);
    setServerNotifications(prev =>
      prev.map(n => (ownSet.has(n.id) ? {...n, isRead: true, readAt: now} : n)),
    );
    try {
      await api('/notifications/read-all', 'PATCH', {});
    } catch {
      setServerNotifications(prev =>
        prev.map(n => {
          const old = prevMap.get(n.id);
          return old ? {...n, isRead: old.isRead, readAt: old.readAt} : n;
        }),
      );
    } finally {
      for (const id of ownIds) pendingReadRef.current.delete(id);
    }
  }, [user]);

  const openNotification = useCallback(
    (item: SystemNotificationItem) => {
      if (isNotificationUnread(item)) {
        void markNotificationRead(item.id);
      } else {
        dismissBubble(item.id);
      }
      if (!item.applicationId && (item.type === 'SYSTEM' || item.type === 'ALERT')) return;
      const dest = resolveNotificationDestination(item, user);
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
    [user, navigate, currentUrl, dismissBubble, markNotificationRead],
  );

  const startNewApplication = useCallback(
    (customerId?: string) => {
      if (!hasAuthority(user, 'CRM_APPLICATION_CREATE')) return;
      setNewAppModal({open: true, customerId});
    },
    [user],
  );

  const closeNewApplication = useCallback(() => {
    setNewAppModal({open: false});
  }, []);

  const completeNewApplication = useCallback(
    async (created: CreatedApplicationInfo) => {
      setNewAppModal({open: false});
      await reload();
      setRecentlyCreatedAppId(created.id);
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
    dataLoaded,
    error,
    loadError,
    firstLoadError: hasData ? null : loadError,
    actionError,
    clearActionError,
    reload,
    notify,
    confirm,
    askPdfPassword,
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
      n => isOwnNotification(n, user) && isNotificationUnread(n),
    ).length,
    liveBubbles,
    dismissBubble,
    openNotification,
    markNotificationRead,
    markNotificationsRead,
    markAllNotificationsRead,
    activities,
    activitiesLoaded,
    activitiesError,
  };

  return (
    <CrmContext.Provider value={value}>
      {children}
      {confirmDialog}
      {pdfPasswordDialog}
    </CrmContext.Provider>
  );
}
