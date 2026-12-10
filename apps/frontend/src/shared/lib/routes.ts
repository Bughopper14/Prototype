/** Route map of the CRM workspace. Every page is a real Next.js route under /crm-dashboard. */

import {hasAnyAuthority, hasAuthority} from './auth';

export const CRM_BASE = '/crm-dashboard';

export type InboxTabKind = 'documents' | 'submit' | 'approvals';

export interface InboxTarget {
  tab?: InboxTabKind;
  appId?: string;
  doc?: string;
  checklistId?: string;
  stage?: string;
  stepId?: string;
  hint?: string;
  appTab?: number;
}

export type CrmPageName =
  | 'Overview'
  | 'Applications'
  | 'Document desk'
  | 'Customers'
  | 'Customize master data'
  | 'Workflow'
  | 'Notifications'
  | 'Activity';

export type CrmPageDef = {
  name: CrmPageName;
  href: string;
  authority: string;
  anyOf?: readonly string[];
};

export const CRM_PAGES: CrmPageDef[] = [
  {name: 'Overview', href: CRM_BASE, authority: 'CRM_OVERVIEW_VIEW'},
  {
    name: 'Applications',
    href: `${CRM_BASE}/applications`,
    authority: 'CRM_APPLICATION_VIEW',
    anyOf: ['CRM_APPLICATION_VIEW', 'CRM_APPLICATION_VIEW_ALL'],
  },
  {name: 'Document desk', href: `${CRM_BASE}/document-desk`, authority: 'CRM_DOCUMENT-DESK_VIEW'},
  {
    name: 'Customers',
    href: `${CRM_BASE}/customers`,
    authority: 'CRM_CUSTOMER_VIEW',
    anyOf: ['CRM_CUSTOMER_VIEW', 'CRM_CUSTOMER_VIEW_ALL'],
  },
  {name: 'Customize master data', href: `${CRM_BASE}/master-data`, authority: 'CRM_MASTER-DATA_VIEW'},
  // Only administrators: no role holds this authority, so the page is for the Super Admin.
  {name: 'Workflow', href: `${CRM_BASE}/workflows`, authority: 'CRM_WORKFLOW_VIEW'},
  {
    name: 'Notifications',
    href: `${CRM_BASE}/notifications`,
    authority: 'CRM_NOTIFICATION_VIEW',
    anyOf: ['CRM_NOTIFICATION_VIEW', 'CRM_NOTIFICATION_ADMIN_VIEW'],
  },
  {name: 'Activity', href: `${CRM_BASE}/activity`, authority: 'CRM_ACTIVITY_VIEW'},
];

export const canAccessCrmPage = (user: any, page: Pick<CrmPageDef, 'authority' | 'anyOf'>) =>
  page.anyOf ? hasAnyAuthority(user, ...page.anyOf) : hasAuthority(user, page.authority);

export const pageHref = (name: string) => CRM_PAGES.find(page => page.name === name)?.href ?? CRM_BASE;

export const applicationHref = (id: string) => `${CRM_BASE}/applications/${id}`;

export const masterDataHref = (categorySlug?: string, levelSlug?: string) => {
  if (!categorySlug) return `${CRM_BASE}/master-data`;
  if (levelSlug) return `${CRM_BASE}/master-data/${encodeURIComponent(categorySlug)}/${encodeURIComponent(levelSlug)}`;
  return `${CRM_BASE}/master-data/${encodeURIComponent(categorySlug)}`;
};

export const workflowHref = (workflowId?: string) =>
  workflowId ? `${CRM_BASE}/workflows/${encodeURIComponent(workflowId)}` : `${CRM_BASE}/workflows`;

export const inboxHref = (target?: InboxTarget) => {
  const params = new URLSearchParams();
  if (target?.tab) params.set('tab', target.tab);
  if (target?.appId) params.set('appId', target.appId);
  if (target?.doc) params.set('doc', target.doc);
  if (target?.checklistId) params.set('checklistId', target.checklistId);
  if (target?.stage) params.set('stage', target.stage);
  if (target?.stepId) params.set('stepId', target.stepId);
  if (target?.hint) params.set('hint', target.hint);
  if (target?.appTab !== undefined) params.set('appTab', String(target.appTab));
  const qs = params.toString();
  return `${CRM_BASE}/inbox${qs ? `?${qs}` : ''}`;
};
