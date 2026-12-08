export type StageDocItem = {
  code?: string;
  name: string;
  status: 'Uploaded' | 'Not uploaded' | 'Rejected' | 'Optional' | 'Approved' | 'In approval' | 'Ready to submit' | 'Submitted';
  isUploaded?: boolean;
  isMandatory?: boolean;
};

export type StageItem = {
  code: string;
  name: string;
  fullName?: string;
  groupCode?: string;
  groupOrder?: number;
  status: 'APPROVED' | 'WAITING_APPROVAL' | 'NEEDS_CHANGES' | 'IN_PROGRESS' | 'NOT_STARTED';
  owner?: string;
  approval?: string;
  firstApprover?: string;
  waiting?: string;
  canStart?: string;
  locked?: boolean;
  returnedBy?: string;
  returnAction?: string;
  approvedBy?: string;
  approvalSummary?: string;
  approvedOn?: string;
  mandatoryDocs?: StageDocItem[];
  requiredCount?: number;
  uploadedCount?: number;
};

export const STAGE_OPTIONS = [
  { key: 'FAP', label: 'FAP' },
  { key: 'Pre-analysis', label: 'Pre-analysis' },
  { key: 'ICLF', label: 'ICLF' },
];

export function matchesStageOption(stage: StageItem, stageKey: string): boolean {
  const codeUpper = stage.code.toUpperCase();
  return (
    stage.name.toLowerCase() === stageKey.toLowerCase() ||
    stage.code.toLowerCase().replace(/[-_ ]/g, '') === stageKey.toLowerCase().replace(/[-_ ]/g, '') ||
    (stageKey === 'Pre-analysis' && codeUpper.includes('PRE')) ||
    (stageKey === 'FAP' && codeUpper.includes('FAP')) ||
    (stageKey === 'ICLF' && (codeUpper.includes('ICLF') || codeUpper.includes('NEW-STAGE')))
  );
}

export const STATUS_OPTIONS: {
  key: StageItem['status'];
  label: string;
}[] = [
  { key: 'NOT_STARTED', label: 'Not started' },
  { key: 'IN_PROGRESS', label: 'In progress' },
  { key: 'WAITING_APPROVAL', label: 'In approval' },
  { key: 'NEEDS_CHANGES', label: 'Rejected' },
  { key: 'APPROVED', label: 'Approved' },
];

export function getStageTargetTab(stage: StageItem): number {
  const norm = (stage.code || stage.name || '').toUpperCase().replace(/[-_ ]/g, '');
  if (norm.includes('PRE')) {
    return 8; // Pre Analysis form
  }
  if (norm.includes('ICLF') || norm.includes('APPROVAL')) {
    return 10; // Approvals
  }
  return 0; // FAP Form
}

