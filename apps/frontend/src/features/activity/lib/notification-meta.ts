/** Shared formatting, day grouping, semantic icon mapping, and routing helpers for notifications. */
import type {SystemNotificationItem} from '@/features/activity/lib/types';
import type {InboxTabKind, InboxTarget} from '@/shared/lib/routes';

export type NotificationIconKind = 'rejected' | 'waiting' | 'deed-approved' | 'approved' | 'overdue' | 'assigned';

/** Normalizes a raw backend notification record into `SystemNotificationItem`. */
export function normalizeNotificationItem(n: any): SystemNotificationItem {
  const upperType = String(n.type || '').toUpperCase();
  const upperAction = String(n.action || '').toUpperCase();
  const deed =
    upperType === 'DEED' ||
    upperType === 'DEED_APPROVAL' ||
    upperType === 'DEED_APPROVED' ||
    upperType === 'DEED_REJECTED';
  return {
    id: n.id,
    applicationId: n.applicationId,
    applicationNumber: n.applicationNumber,
    stageId: n.stageId ?? null,
    stageCode: n.stageCode ?? null,
    stageName: n.stageName ?? null,
    type: n.type ?? null,
    action: n.action ?? null,
    companyName: n.companyName || '',
    section: deed ? 'Legal' : upperType === 'DOCUMENT' ? 'Documents' : upperType === 'COMPARISON' ? 'Comparison' : 'Workflow',
    tabIndex: n.tabIndex ?? resolveNotificationTab({
      type: n.type,
      action: n.action,
      title: n.title,
      scopeType: n.scopeType,
      documentCode: n.documentCode,
    }),
    inboxTab: n.inboxTab,
    authorityName: n.authorityName ?? null,
    recipientUserId: n.recipientUserId ?? null,
    targetRecipient: n.targetRecipient ?? null,
    targetRecipients: Array.isArray(n.targetRecipients) ? n.targetRecipients : null,
    scopeType: n.scopeType ?? null,
    documentCode: n.documentCode ?? null,
    checklistId: n.checklistId ?? null,
    stepId: n.stepId ?? null,
    levelNo: n.levelNo ?? null,
    isLiveAction: Boolean(n.isLiveAction),
    title: n.title,
    message: n.message,
    priority: upperAction === 'REJECTED' || upperType.includes('REJECTED') ? 'high' : 'normal',
    taskType: deed ? 'Deed Review' : 'Workflow',
    createdAt: n.createdAt,
    isRead: Boolean(n.isRead || n.readAt),
    readAt: n.readAt ?? null,
  };
}

/** Database-backed unread state: only notifications with isRead/readAt unset are unread. */
export function isNotificationUnread(item: Pick<SystemNotificationItem, 'isRead' | 'readAt'>): boolean {
  return !item.isRead && !item.readAt;
}

export type NotificationOwnerRef =
  | number
  | string
  | {portalUserId?: number | string | null; authorities?: string[]}
  | null
  | undefined;

/** By-user ownership check: true when addressed directly to the user OR to an authority held by the user. */
export function isOwnNotification(
  item: Pick<SystemNotificationItem, 'recipientUserId' | 'authorityName'> | null | undefined,
  currentUser?: NotificationOwnerRef,
): boolean {
  if (!item || currentUser === undefined || currentUser === null || currentUser === '') return false;
  const userId = typeof currentUser === 'object' ? currentUser.portalUserId : currentUser;
  const authorities =
    typeof currentUser === 'object' && Array.isArray(currentUser.authorities) ? currentUser.authorities : [];

  if (
    item.recipientUserId !== undefined &&
    item.recipientUserId !== null &&
    userId !== undefined &&
    userId !== null &&
    userId !== '' &&
    Number(item.recipientUserId) === Number(userId)
  ) {
    return true;
  }

  if (item.authorityName && authorities.length) {
    const target = String(item.authorityName).toLowerCase().trim();
    return authorities.some(a => String(a).toLowerCase().trim() === target);
  }

  return false;
}

export interface NotificationVisual {
  kind: NotificationIconKind;
  bg: string;
  color: string;
  actionLabel: string;
}

/** Extracts the target workspace tab index from `type`, `action`, structured metadata, and fallback hints. */
export function resolveNotificationTab(raw: {
  type?: string | null;
  action?: string | null;
  tabIndex?: number;
  title?: string;
  scopeType?: string | null;
  documentCode?: string | null;
}): number | undefined {
  if (raw.tabIndex !== undefined) return raw.tabIndex;

  const type = String(raw.type || '').toUpperCase();
  const action = String(raw.action || '').toUpperCase();
  const t = String(raw.title || '').toLowerCase();
  const scope = String(raw.scopeType || '').toUpperCase();
  const docCode = String(raw.documentCode || '').toUpperCase();

  if (type === 'PIC' || type === 'PIC_ASSIGNED') return 0;

  if (
    type === 'DEED' ||
    docCode === 'DEED' ||
    type.startsWith('DEED_') ||
    /\b(deed|akta)\b/i.test(t)
  ) {
    return 5;
  }

  if (type === 'COMPARISON' || (type !== 'DOCUMENT' && docCode === 'FAP') || /document comparison/i.test(t)) {
    return 6;
  }

  if (
    type === 'DOCUMENT' ||
    type === 'DOCUMENT_REJECTED' ||
    (docCode && docCode !== 'DEED' && docCode !== 'FAP')
  ) {
    return 9;
  }

  if (type === 'WORKFLOW' || scope === 'STAGE' || scope === 'GROUP') return 10;

  if (
    action === 'ACTION' ||
    type === 'WORKFLOW_ACTION' ||
    t.includes('waiting for your approval') ||
    t.includes('needs your approval')
  ) {
    return /\b(stage|committee|group|pre-analysis|iclf|fap)\b/i.test(t) ? 10 : 9;
  }

  return undefined;
}

/** Extracts clean subject text from a notification title to help match old notifications without explicit doc/deed params. */
function subjectHintFromTitle(title: string): string | undefined {
  const cleaned = title
    .replace(/^Waiting for (?:your )?approval:\s*/i, '')
    .replace(/^Legal approved\s+/i, '')
    .replace(/\s*·\s*level\s+\d+.*$/i, '')
    .replace(/\s+was\s+(?:rejected|approved).*$/i, '')
    .replace(/\s+(?:approved|rejected)(?:\s*—.*)?$/i, '')
    .replace(/\s+stage$/i, '')
    .trim();
  return cleaned.length >= 2 ? cleaned : undefined;
}

export type NotificationDestination =
  | {kind: 'inbox'; target: InboxTarget}
  | {kind: 'application'; appId: string; tab?: number; stage?: string}
  | {kind: 'notifications'};

/** Maps any notification item to its target Inbox tab, applicationId, and specific document/deed/stage/step highlight params. */
export function resolveNotificationInboxTarget(item: SystemNotificationItem): InboxTarget {
  const appTab = item.tabIndex ?? resolveNotificationTab(item);
  const type = String(item.type || '').toUpperCase();
  const action = String(item.action || '').toUpperCase();
  const title = String(item.title || '');
  const lowerTitle = title.toLowerCase();

  const checklistId = item.checklistId || undefined;
  const stage = item.stageCode || undefined;

  const isPendingApproval =
    action === 'ACTION' ||
    type === 'WORKFLOW_ACTION' ||
    lowerTitle.includes('waiting for your approval') ||
    lowerTitle.includes('waiting for approval') ||
    lowerTitle.includes('needs your approval');

  const isRejected =
    action === 'REJECTED' ||
    type.includes('REJECTED') ||
    lowerTitle.includes('rejected');

  const isLegalDeed =
    type === 'DEED' ||
    type.startsWith('DEED_') ||
    appTab === 5 ||
    /\b(deed|akta)\b/i.test(title);

  const isComparisonDoc =
    type === 'COMPARISON' ||
    appTab === 6 ||
    /document comparison/i.test(title) ||
    (type !== 'DOCUMENT' && String(item.documentCode || '').toUpperCase() === 'FAP') ||
    (type !== 'DOCUMENT' && /\bfap\b/i.test(title) && !/\bfap\s+stage\b/i.test(title));

  const doc =
    item.documentCode ||
    (isLegalDeed ? 'DEED' : isComparisonDoc ? 'FAP' : undefined);

  const stepId =
    item.stepId ||
    (String(item.id || '').startsWith('approval:') ? String(item.id).slice('approval:'.length) : undefined);

  let tab: InboxTabKind = 'documents';
  if (isPendingApproval || item.inboxTab === 'approvals') {
    tab = 'approvals';
  } else if (item.inboxTab === 'submit' || (type === 'WORKFLOW' && isRejected) || type === 'WORKFLOW_REJECTED') {
    tab = 'submit';
  } else if (
    type === 'DOCUMENT' ||
    type === 'DOCUMENT_REJECTED' ||
    isLegalDeed ||
    isComparisonDoc ||
    Boolean(doc) ||
    Boolean(checklistId) ||
    appTab === 9 ||
    item.inboxTab === 'documents'
  ) {
    tab = 'documents';
  }

  const hint = !doc && !checklistId && !stepId ? subjectHintFromTitle(title) : undefined;

  return {
    tab,
    appId: item.applicationId || undefined,
    doc,
    checklistId,
    stage,
    stepId,
    hint,
    appTab: appTab ?? (isLegalDeed ? 5 : isComparisonDoc ? 6 : undefined),
  };
}

/**
 * Resolves where clicking a notification should navigate based on `type`, `action`, `stageCode`, and ownership:
 * - Actionable items (`ACTION` / `REJECTED`) belonging to the signed-in user open Inbox deep-linked to the item.
 * - Approved items (`APPROVED`), PIC assignments (`PIC` / `ASSIGNED`), or admin-inspected notifications for other users
 *   open the exact Application Workspace tab (`tabIndex`) and workflow stage (`stageCode`).
 */
export function resolveNotificationDestination(
  item: SystemNotificationItem,
  currentUser?: NotificationOwnerRef,
): NotificationDestination {
  const appId = item.applicationId || undefined;
  if (!appId) return {kind: 'notifications'};

  const type = String(item.type || '').toUpperCase();
  const action = String(item.action || '').toUpperCase();
  const lowerTitle = String(item.title || '').toLowerCase();
  const appTab = item.tabIndex ?? resolveNotificationTab(item);
  const stage = item.stageCode || undefined;

  const isActionable =
    action === 'ACTION' ||
    action === 'REJECTED' ||
    type === 'WORKFLOW_ACTION' ||
    type.includes('REJECTED') ||
    lowerTitle.includes('waiting for your approval') ||
    lowerTitle.includes('needs your approval');

  const isOwn = isOwnNotification(item, currentUser);
  if (isActionable && (isOwn || Boolean(item.isLiveAction))) {
    return {kind: 'inbox', target: resolveNotificationInboxTarget(item)};
  }

  return {
    kind: 'application',
    appId,
    tab: appTab,
    stage,
  };
}

/** Maps a notification item to its circular badge style and primary CTA label (matching the redesigned notification cards). */
export function getNotificationVisual(
  item: Pick<SystemNotificationItem, 'type' | 'action' | 'title' | 'tabIndex' | 'scopeType' | 'documentCode'>,
): NotificationVisual {
  const type = String(item.type || '').toUpperCase();
  const action = String(item.action || '').toUpperCase();
  const title = String(item.title || '').toLowerCase();
  const tab = item.tabIndex ?? resolveNotificationTab(item);

  if (
    type === 'ALERT' ||
    action === 'ERROR' ||
    action === 'REJECTED' ||
    type.includes('REJECTED') ||
    title.includes('rejected')
  ) {
    const actionLabel =
      type === 'DOCUMENT' || type === 'DOCUMENT_REJECTED' || tab === 9
        ? 'Re-upload'
        : 'Open Application';
    return {kind: 'rejected', bg: '#fee2e2', color: '#dc2626', actionLabel};
  }

  if (
    action === 'ACTION' ||
    type === 'WORKFLOW_ACTION' ||
    title.includes('waiting for your approval') ||
    title.includes('waiting for approval') ||
    title.includes('needs your approval')
  ) {
    return {
      kind: 'waiting',
      bg: '#fef3c7',
      color: '#b45309',
      actionLabel: 'Open Inbox',
    };
  }

  if (
    (type === 'DEED' && (action === 'APPROVED' || title.includes('approved'))) ||
    type === 'DEED_APPROVED' ||
    type === 'DEED_APPROVAL' ||
    (title.includes('deed') && title.includes('approved'))
  ) {
    return {
      kind: 'deed-approved',
      bg: '#dbeafe',
      color: '#2563eb',
      actionLabel: 'Open Application',
    };
  }

  if (
    type === 'SYSTEM' ||
    type === 'APPLICATION' ||
    action === 'SAVED' ||
    action === 'INFO' ||
    action === 'CREATED' ||
    action === 'APPROVED' ||
    type === 'WORKFLOW_APPROVED' ||
    type === 'APPLICATION_APPROVED' ||
    title.includes('approved')
  ) {
    return {
      kind: 'approved',
      bg: '#dcfce7',
      color: '#16a34a',
      actionLabel: 'Open Application',
    };
  }

  if (type === 'OVERDUE' || type === 'SLA_OVERDUE' || title.includes('overdue')) {
    return {
      kind: 'overdue',
      bg: '#ffedd5',
      color: '#ea580c',
      actionLabel: 'Open Application',
    };
  }

  if (type === 'PIC' || action === 'ASSIGNED' || type === 'PIC_ASSIGNED' || title.includes('pic marketing')) {
    return {
      kind: 'assigned',
      bg: '#e0e7ff',
      color: '#2563eb',
      actionLabel: 'Open Application',
    };
  }

  return {
    kind: 'waiting',
    bg: '#f1f5f9',
    color: '#475569',
    actionLabel: tab === 5 ? 'Open Legal' : 'Open Application',
  };
}

/** Ensures application number, company name, and detail line are joined with middle dots ("A-001 · PT X · Credit Analyst: ..."). */
export function formatNotificationSubtitle(
  item: Pick<SystemNotificationItem, 'applicationNumber' | 'companyName' | 'message'>,
): string {
  const appNo = String(item.applicationNumber || '').trim();
  const company = String(item.companyName || '').trim();
  const msg = String(item.message || '').trim();
  const prefix = [appNo, company].filter(Boolean).join(' · ');

  if (!prefix) return msg;
  if (!msg) return prefix;

  const lowerMsg = msg.toLowerCase();
  if (appNo && lowerMsg.startsWith(appNo.toLowerCase())) return msg;
  if (company && lowerMsg.startsWith(company.toLowerCase())) {
    return appNo && !lowerMsg.includes(appNo.toLowerCase()) ? `${appNo} · ${msg}` : msg;
  }
  return `${prefix} · ${msg}`;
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

export interface NotificationAppGroup<T = SystemNotificationItem> {
  applicationId: string;
  applicationNumber: string | null;
  companyName: string;
  items: T[];
}

/** Groups notifications by application while preserving newest-application-first order. */
export function groupNotificationsByApplication<
  T extends {applicationId?: string; applicationNumber?: string | null; companyName: string},
>(items: T[]): NotificationAppGroup<T>[] {
  const groups: NotificationAppGroup<T>[] = [];
  const byApp = new Map<string, NotificationAppGroup<T>>();

  for (const item of items) {
    const key = item.applicationId || 'general';
    let group = byApp.get(key);
    if (!group) {
      group = {
        applicationId: item.applicationId || '',
        applicationNumber: item.applicationNumber ?? null,
        companyName: item.companyName || item.applicationNumber || 'Application',
        items: [],
      };
      byApp.set(key, group);
      groups.push(group);
    }
    group.items.push(item);
  }
  return groups;
}
