/** Activity feed and notification shapes. */

/**
 * Unified Activity & Notification Tracker for Liugong CRM Dashboard
 * Supports real-time logging, persistent unread state, section linking, and WhatsApp-like dismissal.
 * NOTE: Strictly records genuine user actions — NO dummy or placeholder template data.
 */

export interface ActivityChangeItem {
  section?: string; // Bagian (e.g. "Customer & PIC", "Pre Analysis form")
  subSection?: string; // Sub Section (e.g. "Registration Office & Company Domicile")
  field?: string; // Column field key (e.g. "companyAddress")
  label: string; // Column label (e.g. "Company Address")
  oldValue?: string; // Previous value
  newValue?: string; // New value
}

export interface SystemActivity {
  id: string;
  applicationId?: string;
  applicationNumber?: string | null;
  companyName: string;
  section: string;
  tabIndex: number;
  /** The stage the entry belongs to (none for a decision about a whole group), with its name and place in the workflow. */
  stage?: string | null;
  stageName?: string | null;
  stageOrder?: number | null;
  actionType: 'CREATE' | 'UPDATE' | 'APPROVE' | 'SUBMIT' | 'VERIFY' | 'LOCK' | 'REJECT' | 'OCR_SCAN';
  title: string;
  details: string;
  changes?: ActivityChangeItem[];
  actionBy: string;
  userRole: string;
  timestamp: string;
}

export interface SystemNotificationItem {
  id: string;
  applicationId?: string;
  applicationNumber?: string | null;
  stageId?: string | null;
  stageCode?: string | null;
  stageName?: string | null;
  type?: string | null;
  action?: string | null;
  companyName: string;
  section?: string;
  tabIndex?: number;
  inboxTab?: 'documents' | 'submit' | 'approvals';
  authorityName?: string | null;
  recipientUserId?: number | null;
  targetRecipient?: string | null;
  targetRecipients?: {userId: number; name: string}[] | null;
  scopeType?: string | null;
  documentCode?: string | null;
  checklistId?: string | null;
  stepId?: string | null;
  levelNo?: number | null;
  isLiveAction?: boolean;
  title: string;
  message: string;
  priority?: 'high' | 'normal';
  taskType?: string;
  createdAt: string;
  isRead?: boolean;
  readAt?: string | null;
}
