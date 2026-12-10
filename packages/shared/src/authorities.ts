/** Authorities the application code actually checks. Names are general (never a role name); roles are just sets of these. */
export type AuthorityDef = {name: string; description: string};

export const AUTHORITY_CATALOG = [
  {name: 'manage_system', description: 'Full system management access'},
  {name: 'manage_users', description: 'Manage users, roles and authorities'},
  {name: 'CRM_OVERVIEW_VIEW', description: 'View the CRM Overview tab and its metric summary'},
  {name: 'CRM_APPLICATION_VIEW', description: 'View the Applications menu and the application list'},
  {
    name: 'CRM_APPLICATION_VIEW_ALL',
    description: 'View all financing applications across creators, PICs, and approvers (bypass filter)',
  },
  {name: 'CRM_APPLICATION_CREATE', description: 'Create a new financing application draft (+ New application)'},
  {name: 'CRM_DOCUMENT-DESK_VIEW', description: 'View the Document Desk menu and its file queue'},
  {name: 'CRM_CUSTOMER_VIEW', description: 'View the Customers menu and customers created by the user'},
  {
    name: 'CRM_CUSTOMER_VIEW_ALL',
    description: 'View all customer profiles across all creators (bypass creator filter)',
  },
  {name: 'CRM_CUSTOMER_MANAGE', description: 'Add, edit and manage the Customers database'},
  {name: 'CRM_MASTER-DATA_VIEW', description: 'View the Customize Master Data tab and its lists'},
  {name: 'CRM_MASTER-DATA_MANAGE', description: 'Add, edit, activate and deactivate Customize Master Data'},
  {name: 'CRM_NOTIFICATION_VIEW', description: 'View the Notifications menu and the CRM system notification list'},
  {
    name: 'CRM_NOTIFICATION_ADMIN_VIEW',
    description: 'View all CRM system notifications across users (Admin View)',
  },
  {name: 'CRM_ACTIVITY_VIEW', description: 'View the CRM Activity menu (activity audit trail)'},
  {name: 'CRM_MASTER-DATA_QUICK-ADD', description: 'Add new options directly to master data with the + Add option button'},
  {name: 'CRM_CUSTOMER-PIC_VIEW', description: 'View section 1 (Customer & PIC) of a financing application'},
  {name: 'CRM_LEGAL_VIEW', description: 'View section 2 (Legal & Deeds) of a financing application'},
  {name: 'CRM_STAKEHOLDER_VIEW', description: 'View section 3 (Stakeholders / management structure) of an application'},
  {name: 'CRM_BUSINESS-BANK_VIEW', description: 'View section 4 (Business & Banks / projects and accounts) of an application'},
  {name: 'CRM_FINANCIAL_VIEW', description: 'View section 5 (Financial Statements) of an application'},
  {name: 'CRM_DOCUMENT_CHECKLIST_VIEW', description: 'View section 6 (Documents / checklist files) of an application'},
  {name: 'CRM_DOCUMENT_COMPARISON_VIEW', description: 'View Document Comparison (signed form verification) of an application'},
  {name: 'CRM_FINANCING-UNIT_VIEW', description: 'View the financing details and heavy equipment units (Equipment Units) section'},
  {name: 'CRM_APPLICATION-ACTIVITY_VIEW', description: 'View the audit log and approval history section of an application'},
  {name: 'CRM_CUSTOMER-PIC_EDIT', description: 'Edit and save changes in the Customer & PIC section'},
  {name: 'CRM_LEGAL_EDIT', description: 'Edit and save Legal data (establishment deed, amendments and decrees)'},
  {name: 'CRM_STAKEHOLDER_EDIT', description: 'Edit and save Stakeholders data and share ownership portions'},
  {name: 'CRM_BUSINESS-BANK_EDIT', description: 'Edit and save project contracts and bank loan facilities'},
  {name: 'CRM_FINANCING-UNIT_EDIT', description: 'Edit and save financing terms and equipment units'},
  {name: 'CRM_FINANCIAL_EDIT', description: 'Edit and save the 3-year financial statement spreading (Balance check)'},
  {name: 'CRM_DOCUMENT_MANAGE', description: 'Upload and delete supporting document files for an application'},
  {name: 'CRM_APPLICATION_EDIT', description: 'Edit the data of a financing application that was already created'},
  {name: 'CRM_WORKFLOW_VIEW', description: 'View the Workflow pages (list, stages, groups, documents, approval)'},
  {name: 'CRM_WORKFLOW_EDIT', description: 'Create, change, clone, activate and deactivate a Workflow'},
  {name: 'CRM_MASTER-APPROVAL_VIEW', description: 'View Master Approval (list, steps, history)'},
  {name: 'CRM_MASTER-APPROVAL_EDIT', description: 'Create, change, clone, activate, deactivate and delete Master Approval drafts'},
  {name: 'CRM_WORKFLOW_SUBMIT', description: 'Submit a financing application draft to the file verification stage (Submit)'},
  {name: 'CRM_WORKFLOW_START-REVIEW', description: 'Start the credit analysis and legal review (Start Review)'},
  {
    name: 'CRM_ADMIN_VIEW_ALL',
    description: 'Admin wildcard: view all CRM menus, applications, customers, notifications, and sections without exception',
  },
  {
    name: 'CRM_ADMIN_EDIT_ALL',
    description: 'Admin wildcard: create, edit, manage, upload, delete, and submit any CRM data freely',
  },
] as const satisfies readonly AuthorityDef[];

const VIEW_ALL_SUFFIXES = ['_view', '_view_all', '_admin_view'];
const EDIT_ALL_SUFFIXES = ['_edit', '_manage', '_create', '_quick-add', '_upload', '_delete', '_submit', '_start-review'];

/** Checks exact authority match plus CRM_ADMIN_VIEW_ALL / CRM_ADMIN_EDIT_ALL wildcard grants. */
export function grantsAuthority(held: readonly string[] | undefined | null, authorityName: string): boolean {
  if (!Array.isArray(held) || !authorityName) return false;
  const target = authorityName.toLowerCase().trim();
  const normalized = held.map(a => String(a || '').toLowerCase().trim()).filter(Boolean);
  if (normalized.includes(target)) return true;
  if (!target.startsWith('crm_')) return false;
  if (normalized.includes('crm_admin_view_all') && VIEW_ALL_SUFFIXES.some(s => target.endsWith(s))) return true;
  if (normalized.includes('crm_admin_edit_all') && EDIT_ALL_SUFFIXES.some(s => target.endsWith(s))) return true;
  return false;
}

/** The name of any authority in the catalog, for typed checks. */
export type CrmAuthorityName = (typeof AUTHORITY_CATALOG)[number]['name'];
