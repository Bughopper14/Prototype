import {
  ACTIVITY_EVENT,
  fetchActivities,
  getReadNotificationIds,
  saveReadNotificationIds,
} from '@/features/activity/lib/activity-store';
import {resolveNotificationTab} from '@/features/activity/lib/notification-meta';
import {type SystemActivity, type SystemNotificationItem} from '@/features/activity/lib/types';
import {type CreatedApplicationInfo} from '@/features/applications/NewApplicationStart';
import {api} from '@/shared/lib/api';
import {hasAuthority} from '@/shared/lib/auth';
import {applicationHref, CRM_BASE, CRM_PAGES, inboxHref, pageHref, type InboxTarget} from '@/shared/lib/routes';
import {refreshMasterData, setMasterData} from '@/shared/master-data';
import {useConfirm, type ConfirmAsk} from '@/features/workflow/ConfirmDialog';
import {createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode} from 'react';
import {useLocation, useNavigate, useNavigationType} from 'react-router';

const NOTIFICATION_POLL_MS = 15_000;
const TOAST_MS = 4_500;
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

export type ToastState = {message: string; tone: 'info' | 'error'};

type CrmContextValue = {
  user: any;
  rows: any[];
  customers: any[];
  addCustomer: (customer: any) => void;
  loading: boolean;
  error: string;
  reload: () => Promise<void>;
  notify: (message: string, tone?: 'info' | 'error') => void;
  dismissToast: () => void;
  toast: ToastState | null;
  confirm: (ask: ConfirmAsk) => Promise<boolean>;
  openApplication: (id: string, tab?: number, stage?: string) => void;
  openInbox: (target?: InboxTarget) => void;
  startNewApplication: (customerId?: string) => void;
  newAppModal: {open: boolean; customerId?: string};
  closeNewApplication: () => void;
  completeNewApplication: (created: CreatedApplicationInfo) => Promise<void>;
  createdAppBanner: CreatedApplicationInfo | null;
  dismissCreatedAppBanner: () => void;
  recentlyCreatedAppId: string | null;
  goTo: (pageName: string) => void;
  goBack: (fallback?: string) => void;
  inboxCount: number;
  refreshInboxCount: () => Promise<void>;
  notifications: SystemNotificationItem[];
  readNotificationIds: Set<string>;
  unreadNotifications: number;
  markNotificationRead: (id: string) => Promise<void>;
  markAllNotificationsRead: () => Promise<void>;
  activities: SystemActivity[];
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
  const [serverNotifications, setServerNotifications] = useState<any[]>([]);
  const [activities, setActivities] = useState<SystemActivity[]>([]);
  const [readNotificationIds, setReadNotificationIds] = useState(() => getReadNotificationIds(user?.portalUserId));
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [toast, setToast] = useState<ToastState | null>(null);
  const toastTimer = useRef<number | null>(null);
  const [confirm, confirmDialog] = useConfirm();
  const [newAppModal, setNewAppModal] = useState<{open: boolean; customerId?: string}>({open: false});
  const [createdAppBanner, setCreatedAppBanner] = useState<CreatedApplicationInfo | null>(null);
  const [recentlyCreatedAppId, setRecentlyCreatedAppId] = useState<string | null>(null);
  const [inboxCount, setInboxCount] = useState<number>(0);

  const refreshNotifications = useCallback(() => {
    if (!hasAuthority(user, 'CRM_NOTIFICATION_VIEW')) return Promise.resolve();
    return api('/notifications')
      .then(list => setServerNotifications(Array.isArray(list) ? list : []))
      .catch(() => {});
  }, [user]);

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

  const dismissToast = useCallback(() => {
    if (toastTimer.current) window.clearTimeout(toastTimer.current);
    toastTimer.current = null;
    setToast(null);
  }, []);

  const notify = useCallback((message: string, tone?: 'info' | 'error') => {
    if (toastTimer.current) window.clearTimeout(toastTimer.current);
    const resolvedTone = tone ?? (/^(failed|could not|error|cannot|gagal)/i.test(message.trim()) ? 'error' : 'info');
    setToast({message, tone: resolvedTone});
    toastTimer.current = window.setTimeout(() => {
      toastTimer.current = null;
      setToast(null);
    }, resolvedTone === 'error' ? 6_000 : TOAST_MS);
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
        can('CRM_NOTIFICATION_VIEW') ? api('/notifications') : [],
      ]);
      setServerNotifications(notifications);
      setMasterData(masterData);
      setRows(applications);
      setCustomers(customerList);
      if (can('CRM_ACTIVITY_VIEW')) fetchActivities().then(setActivities).catch(() => {});
      if (can('CRM_APPLICATION_VIEW')) {
        api('/inbox')
          .then(res => setInboxCount(Number(res?.counts?.total || 0)))
          .catch(() => {});
      }
      setError('');
    } catch (e: any) {
      if (!e?.message?.toLowerCase().includes('session') && !e?.message?.toLowerCase().includes('sesi')) {
        setError(e?.message || 'Gagal memuat data');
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

  // Keep the notification badge fresh.
  useEffect(() => {
    let live = true;
    const refresh = () =>
      (hasAuthority(user, 'CRM_NOTIFICATION_VIEW') ? api('/notifications') : Promise.resolve([]))
        .then(list => live && setServerNotifications(Array.isArray(list) ? list : []))
        .catch(() => {});
    const timer = setInterval(refresh, NOTIFICATION_POLL_MS);
    window.addEventListener('storage', refresh);
    return () => {
      live = false;
      clearInterval(timer);
      window.removeEventListener('storage', refresh);
    };
  }, [user]);

  // New activity and the read-state of notifications are announced through browser events (see activity-store.ts).
  useEffect(() => {
    setReadNotificationIds(getReadNotificationIds(user?.portalUserId));
    const sync = () => {
      if (hasAuthority(user, 'CRM_ACTIVITY_VIEW')) fetchActivities().then(setActivities).catch(() => {});
      void refreshNotifications();
      setReadNotificationIds(getReadNotificationIds(user?.portalUserId));
    };
    window.addEventListener(ACTIVITY_EVENT, sync);
    window.addEventListener('crm-notification-state-change', sync);
    return () => {
      window.removeEventListener(ACTIVITY_EVENT, sync);
      window.removeEventListener('crm-notification-state-change', sync);
    };
  }, [user, refreshNotifications]);

  const notifications = useMemo<SystemNotificationItem[]>(() => {
    const list: SystemNotificationItem[] = serverNotifications.map((n: any) => {
      const deed = n.type === 'DEED_APPROVAL' || n.type === 'DEED_APPROVED' || n.type === 'DEED_REJECTED';
      return {
        id: n.id,
        applicationId: n.applicationId,
        applicationNumber: n.applicationNumber,
        deedId: n.deedId ?? null,
        type: n.type,
        companyName: n.companyName || '',
        section: deed ? 'Legal' : 'Workflow',
        tabIndex: resolveNotificationTab({type: n.type, actionUrl: n.actionUrl, title: n.title, deedId: n.deedId}),
        actionUrl: n.actionUrl ?? null,
        authorityName: n.authorityName ?? null,
        recipientUserId: n.recipientUserId ?? null,
        targetRecipient: n.targetRecipient ?? null,
        scopeType: n.scopeType ?? null,
        stageCode: n.stageCode ?? null,
        documentCode: n.documentCode ?? null,
        levelNo: n.levelNo ?? null,
        isLiveAction: false,
        title: n.title,
        message: n.message,
        priority: String(n.type || '').includes('REJECTED') ? 'high' : 'normal',
        taskType: deed ? 'Deed Review' : 'Workflow',
        createdAt: n.createdAt,
        readAt: n.readAt,
      };
    });
    return list.sort(
      (a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime(),
    );
  }, [serverNotifications]);

  const markNotificationRead = async (id: string) => {
    const next = new Set(readNotificationIds).add(id);
    setReadNotificationIds(next);
    saveReadNotificationIds(next, user?.portalUserId);
    setServerNotifications(prev =>
      prev.map(n => (n.id === id && !n.readAt ? {...n, isRead: true, readAt: new Date().toISOString()} : n)),
    );
    await api(`/notifications/${id}/read`, 'PATCH', {}).catch(() => {});
  };

  const markAllNotificationsRead = async () => {
    const all = new Set(notifications.map(n => n.id));
    setReadNotificationIds(all);
    saveReadNotificationIds(all, user?.portalUserId);
    const now = new Date().toISOString();
    setServerNotifications(prev =>
      prev.map(n => (n.readAt ? n : {...n, isRead: true, readAt: now})),
    );
    await api('/notifications/read-all', 'PATCH', {}).catch(() => {});
  };

  const startNewApplication = useCallback(
    (customerId?: string) => {
      if (!hasAuthority(user, 'CRM_APPLICATION_CREATE')) {
        notify('Your role is not allowed to create applications.');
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
      setCreatedAppBanner(created);
      // Ensure the user lands on All Applications without pre-selecting any stage
      if (pathname !== CRM_PAGES[1].href) {
        navigate(CRM_PAGES[1].href);
      }
      setTimeout(() => {
        setCreatedAppBanner(prev => (prev?.id === created.id ? null : prev));
        setRecentlyCreatedAppId(prev => (prev === created.id ? null : prev));
      }, CREATED_APP_MS);
    },
    [reload, pathname, navigate],
  );

  const dismissCreatedAppBanner = useCallback(() => {
    setCreatedAppBanner(null);
  }, []);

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
    dismissToast,
    toast,
    confirm,
    openApplication: (id, tab, stage) => {
      setCreatedAppBanner(null);
      navigate(applicationHref(id, tab, stage), {state: {from: currentUrl}});
    },
    openInbox: target => {
      setCreatedAppBanner(null);
      navigate(inboxHref(target), {state: {from: currentUrl}});
    },
    startNewApplication,
    newAppModal,
    closeNewApplication,
    completeNewApplication,
    createdAppBanner,
    dismissCreatedAppBanner,
    recentlyCreatedAppId,
    goTo: name => navigate(pageHref(name)),
    goBack,
    inboxCount,
    refreshInboxCount,
    notifications,
    readNotificationIds,
    unreadNotifications: notifications.filter(n => !n.readAt && !readNotificationIds.has(n.id)).length,
    markNotificationRead,
    markAllNotificationsRead,
    activities,
  };

  return (
    <CrmContext.Provider value={value}>
      {children}
      {confirmDialog}
    </CrmContext.Provider>
  );
}
