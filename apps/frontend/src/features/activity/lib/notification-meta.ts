/** Shared formatting, day grouping, semantic icon mapping, and routing helpers for notifications. */
import type {SystemNotificationItem} from '@/features/activity/lib/types';

export type NotificationIconKind = 'rejected' | 'waiting' | 'deed-approved' | 'approved' | 'overdue' | 'assigned';

export interface NotificationVisual {
  kind: NotificationIconKind;
  bg: string;
  color: string;
  actionLabel: string;
}

/** Extracts the numeric workspace tab index from actionUrl or derives a sensible fallback from the notification type. */
export function resolveNotificationTab(raw: {type?: string; actionUrl?: string | null; title?: string}): number | undefined {
  if (raw.actionUrl) {
    const m = String(raw.actionUrl).match(/[?&]tab=(\d+)/);
    if (m) return Number(m[1]);
  }
  const type = String(raw.type || '').toUpperCase();
  if (type === 'DEED_APPROVAL' || type === 'DEED_APPROVED' || type === 'DEED_REJECTED') return 5;
  if (type === 'DOCUMENT_REJECTED') return 9;
  if (type === 'WORKFLOW_ACTION') return 10;
  if (type === 'PIC_ASSIGNED') return 0;
  const t = String(raw.title || '').toLowerCase();
  if (t.includes('deed')) return 5;
  return undefined;
}

/** Maps a notification item to its circular badge style and primary CTA label (matching the redesigned notification cards). */
export function getNotificationVisual(item: Pick<SystemNotificationItem, 'type' | 'title' | 'tabIndex' | 'actionUrl'>): NotificationVisual {
  const type = String(item.type || '').toUpperCase();
  const title = String(item.title || '').toLowerCase();
  const tab = item.tabIndex ?? resolveNotificationTab(item);

  if (type.includes('REJECTED') || title.includes('rejected')) {
    const actionLabel =
      type === 'DOCUMENT_REJECTED' || tab === 9
        ? 'Re-upload'
        : type === 'DEED_REJECTED' || tab === 5
          ? 'Open Legal'
          : 'Open';
    return {kind: 'rejected', bg: '#fee2e2', color: '#dc2626', actionLabel};
  }

  if (type === 'WORKFLOW_ACTION' || title.includes('waiting for your approval') || title.includes('needs your approval')) {
    return {
      kind: 'waiting',
      bg: '#fef3c7',
      color: '#b45309',
      actionLabel: 'Review',
    };
  }

  if (type === 'DEED_APPROVED' || type === 'DEED_APPROVAL' || (title.includes('deed') && title.includes('approved'))) {
    return {
      kind: 'deed-approved',
      bg: '#dbeafe',
      color: '#2563eb',
      actionLabel: 'Open Legal',
    };
  }

  if (type === 'WORKFLOW_APPROVED' || type === 'APPLICATION_APPROVED' || title.includes('approved')) {
    return {
      kind: 'approved',
      bg: '#dcfce7',
      color: '#16a34a',
      actionLabel: 'Open',
    };
  }

  if (type === 'OVERDUE' || type === 'SLA_OVERDUE' || title.includes('overdue')) {
    return {
      kind: 'overdue',
      bg: '#ffedd5',
      color: '#ea580c',
      actionLabel: 'Open',
    };
  }

  if (type === 'PIC_ASSIGNED' || title.includes('pic marketing')) {
    return {
      kind: 'assigned',
      bg: '#e0e7ff',
      color: '#2563eb',
      actionLabel: 'Open',
    };
  }

  return {
    kind: 'waiting',
    bg: '#f1f5f9',
    color: '#475569',
    actionLabel: tab === 5 ? 'Open Legal' : 'Open',
  };
}

/** Ensures company name and detail line are joined once with a middle dot ("PT X · Credit Analyst: ..."). */
export function formatNotificationSubtitle(item: Pick<SystemNotificationItem, 'companyName' | 'message'>): string {
  const company = String(item.companyName || '').trim();
  const msg = String(item.message || '').trim();
  if (!company) return msg;
  if (!msg) return company;
  if (msg.toLowerCase().startsWith(company.toLowerCase())) return msg;
  return `${company} · ${msg}`;
}

/** Local HH:mm timestamp shown on the right of each notification card. */
export function formatNotificationClock(isoString: string): string {
  const d = new Date(isoString);
  if (Number.isNaN(d.getTime())) return '';
  return d.toLocaleTimeString('en-GB', {hour: '2-digit', minute: '2-digit'});
}

function localDayKey(d: Date): string {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

function dayGroupLabel(d: Date, todayKey: string, yesterdayKey: string): string {
  const key = localDayKey(d);
  if (key === todayKey) return 'TODAY';
  if (key === yesterdayKey) return 'YESTERDAY';
  return d
    .toLocaleDateString('en-GB', {day: '2-digit', month: 'short', year: 'numeric'})
    .toUpperCase();
}

export interface NotificationDayGroup<T = SystemNotificationItem> {
  key: string;
  label: string;
  items: T[];
}

/** Groups already-sorted notifications into TODAY, YESTERDAY, and older date buckets. */
export function groupNotificationsByDay<T extends {createdAt: string}>(items: T[]): NotificationDayGroup<T>[] {
  const now = new Date();
  const todayKey = localDayKey(now);
  const yest = new Date(now.getFullYear(), now.getMonth(), now.getDate() - 1);
  const yesterdayKey = localDayKey(yest);

  const groups: NotificationDayGroup<T>[] = [];
  const byKey = new Map<string, NotificationDayGroup<T>>();

  for (const item of items) {
    const d = new Date(item.createdAt);
    const valid = !Number.isNaN(d.getTime());
    const key = valid ? localDayKey(d) : 'earlier';
    let group = byKey.get(key);
    if (!group) {
      group = {
        key,
        label: valid ? dayGroupLabel(d, todayKey, yesterdayKey) : 'EARLIER',
        items: [],
      };
      byKey.set(key, group);
      groups.push(group);
    }
    group.items.push(item);
  }
  return groups;
}
