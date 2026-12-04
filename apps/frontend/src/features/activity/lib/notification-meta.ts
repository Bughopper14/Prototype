/** Shared formatting, day grouping, semantic icon mapping, and routing helpers for notifications. */
import type {SystemNotificationItem} from '@/features/activity/lib/types';
import type {InboxTabKind, InboxTarget} from '@/shared/lib/routes';

export type NotificationIconKind = 'rejected' | 'waiting' | 'deed-approved' | 'approved' | 'overdue' | 'assigned';

export interface NotificationVisual {
  kind: NotificationIconKind;
  bg: string;
  color: string;
  actionLabel: string;
}

/** Extracts the target workspace tab index: Legal notifications open tab 5 (in FAP stage); Review actions open Document Checklist (tab 9). */
export function resolveNotificationTab(raw: {
  type?: string;
  actionUrl?: string | null;
  title?: string;
  deedId?: string | null;
}): number | undefined {
  const m = raw.actionUrl ? String(raw.actionUrl).match(/[?&]tab=(\d+)/) : null;
  const urlTab = m ? Number(m[1]) : undefined;
  const type = String(raw.type || '').toUpperCase();
  const t = String(raw.title || '').toLowerCase();
  const isLegal =
    Boolean(raw.deedId) ||
    urlTab === 5 ||
    type === 'DEED_APPROVAL' ||
    type === 'DEED_APPROVED' ||
    type === 'DEED_REJECTED' ||
    /\b(deed|akta)\b/i.test(t);
  if (isLegal) return 5;

  const isReview =
    type === 'WORKFLOW_ACTION' ||
    t.includes('waiting for your approval') ||
    t.includes('needs your approval');
  if (isReview) return 9;

  if (urlTab !== undefined) return urlTab;
  if (type === 'DOCUMENT_REJECTED') return 9;
  if (type === 'PIC_ASSIGNED') return 0;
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

/** Maps any notification item to its target Inbox tab, applicationId, and specific document/deed/stage/step highlight params. */
export function resolveNotificationInboxTarget(item: SystemNotificationItem): InboxTarget {
  const rawUrl = item.actionUrl ? String(item.actionUrl) : '';
  const qIndex = rawUrl.indexOf('?');
  const params = new URLSearchParams(qIndex >= 0 ? rawUrl.slice(qIndex + 1) : rawUrl.replace(/^\?/, ''));

  const urlInboxTab = params.get('inboxTab');
  const urlDoc = params.get('doc') || undefined;
  const urlChecklistId = params.get('checklistId') || undefined;
  const urlDeedId = params.get('deedId') || undefined;
  const urlStage = params.get('stage') || undefined;
  const urlStepId = params.get('stepId') || undefined;

  const appTab = item.tabIndex ?? resolveNotificationTab(item);
  const type = String(item.type || '').toUpperCase();
  const title = String(item.title || '');
  const lowerTitle = title.toLowerCase();

  const deedId = urlDeedId || item.deedId || undefined;
  const checklistId = urlChecklistId || undefined;
  const stage = urlStage || item.stageCode || undefined;

  const isPendingApproval =
    type === 'WORKFLOW_ACTION' ||
    lowerTitle.includes('waiting for your approval') ||
    lowerTitle.includes('waiting for approval') ||
    lowerTitle.includes('needs your approval');

  const isLegalDeed =
    Boolean(deedId) ||
    type === 'DEED_REJECTED' ||
    type === 'DEED_APPROVED' ||
    type === 'DEED_APPROVAL' ||
    appTab === 5 ||
    /\b(deed|akta)\b/i.test(title);

  const isComparisonDoc =
    appTab === 6 ||
    /document comparison/i.test(title) ||
    (urlDoc?.toUpperCase() === 'FAP') ||
    (/\bfap\b/i.test(title) && !/\bfap\s+stage\b/i.test(title));

  const doc =
    urlDoc ||
    item.documentCode ||
    (isLegalDeed ? 'DEED' : isComparisonDoc ? 'FAP' : undefined);

  const stepId =
    urlStepId ||
    (String(item.id || '').startsWith('approval:') ? String(item.id).slice('approval:'.length) : undefined);

  let tab: InboxTabKind = 'documents';
  if (isPendingApproval || urlInboxTab === 'approvals') {
    tab = 'approvals';
  } else if (
    type === 'DOCUMENT_REJECTED' ||
    isLegalDeed ||
    isComparisonDoc ||
    Boolean(doc) ||
    Boolean(checklistId) ||
    appTab === 9 ||
    urlInboxTab === 'documents'
  ) {
    tab = 'documents';
  } else if (type === 'WORKFLOW_REJECTED' || urlInboxTab === 'submit') {
    tab = 'submit';
  }

  const hint = !doc && !checklistId && !deedId && !stepId ? subjectHintFromTitle(title) : undefined;

  return {
    tab,
    appId: item.applicationId || undefined,
    doc,
    checklistId,
    deedId,
    stage,
    stepId,
    hint,
    appTab: appTab ?? (isLegalDeed ? 5 : isComparisonDoc ? 6 : undefined),
  };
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
        : 'Open';
    return {kind: 'rejected', bg: '#fee2e2', color: '#dc2626', actionLabel};
  }

  if (type === 'WORKFLOW_ACTION' || title.includes('waiting for your approval') || title.includes('waiting for approval') || title.includes('needs your approval')) {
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
      actionLabel: 'Open',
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
