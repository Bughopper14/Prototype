/** Route map of the CRM workspace. Every page is a real Next.js route under /crm-dashboard. */

export const CRM_BASE = '/crm-dashboard';

export type InboxTabKind = 'documents' | 'submit' | 'approvals';

export interface InboxTarget {
  tab?: InboxTabKind;
  appId?: string;
  doc?: string;
  checklistId?: string;
  deedId?: string;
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

export const CRM_PAGES: {name: CrmPageName; href: string; authority: string}[] = [
  {name: 'Overview', href: CRM_BASE, authority: 'CRM_OVERVIEW_VIEW'},
  {name: 'Applications', href: `${CRM_BASE}/applications`, authority: 'CRM_APPLICATION_VIEW'},
  {name: 'Document desk', href: `${CRM_BASE}/document-desk`, authority: 'CRM_DOCUMENT-DESK_VIEW'},
  {name: 'Customers', href: `${CRM_BASE}/customers`, authority: 'CRM_CUSTOMER_VIEW'},
  {name: 'Customize master data', href: `${CRM_BASE}/master-data`, authority: 'CRM_MASTER-DATA_VIEW'},
  // Only administrators: no role holds this authority, so the page is for the Super Admin.
  {name: 'Workflow', href: `${CRM_BASE}/workflows`, authority: 'CRM_WORKFLOW_VIEW'},
  {name: 'Notifications', href: `${CRM_BASE}/notifications`, authority: 'CRM_NOTIFICATION_VIEW'},
  {name: 'Activity', href: `${CRM_BASE}/activity`, authority: 'CRM_ACTIVITY_VIEW'},
];

export const pageHref = (name: string) => CRM_PAGES.find(page => page.name === name)?.href ?? CRM_BASE;

export const applicationHref = (id: string, tab?: number, stage?: string) => {
  const params = new URLSearchParams();
  if (tab !== undefined) params.set('tab', String(tab));
  if (stage) params.set('stage', stage);
  const qs = params.toString();
  return `${CRM_BASE}/applications/${id}${qs ? `?${qs}` : ''}`;
};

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
  if (target?.deedId) params.set('deedId', target.deedId);
  if (target?.stage) params.set('stage', target.stage);
  if (target?.stepId) params.set('stepId', target.stepId);
  if (target?.hint) params.set('hint', target.hint);
  if (target?.appTab !== undefined) params.set('appTab', String(target.appTab));
  const qs = params.toString();
  return `${CRM_BASE}/inbox${qs ? `?${qs}` : ''}`;
};
