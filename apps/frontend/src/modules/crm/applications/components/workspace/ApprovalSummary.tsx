/** Opening the thing an approval is about: the row of the document view and the tab of its stage. */
import {comparisonProfileOfSection, normalizeDocumentFileTypes} from '@liugong/shared';
import {screenOf} from '@/modules/crm/applications/lib/workspace/stage';
import {SCREEN} from '@/shared/master-data';
import type {ChecklistRow} from '@/modules/crm/documents/lib/checklist/types';
import {storedFileUrl} from '@/modules/crm/documents/lib/checklist/file-url';
import {useWorkspace} from './WorkspaceContext';
import {isDocumentScope, type Scope} from './approval-shared';

/** Builds a ChecklistRow shape from a documentCheck + optional approval scope so Approval tab opens the exact same DocumentInspectModal as Document Checklist. */
export function buildInspectRow(doc: any, scope?: Scope | null, fallbackName?: string): ChecklistRow | null {
  const files: any[] = doc?.files || [];
  if (!doc && !files.length) return null;
  const code = doc?.documentCode || scope?.documentCode || 'DOC';
  const name = doc?.documentName || fallbackName || scope?.scopeName?.replace(/^(Document|Section)\s+/i, '').trim() || code;
  const approval = doc?.approval || (scope ? {state: scope.steps.every(s => s.status === 'APPROVED') ? 'APPROVED' : scope.steps.some(s => s.status === 'REJECTED' && !s.reopened) ? 'REJECTED' : 'IN_APPROVAL', steps: scope.steps, canRequest: false} : undefined);
  return {
    code,
    name,
    title: name,
    description: '',
    defaultSection: doc?.stageName || doc?.stageCode || scope?.stageCode || '',
    acceptedFileTypes: normalizeDocumentFileTypes(doc?.acceptedFileTypes),
    stage: doc?.stageCode || scope?.stageCode || '',
    stageName: doc?.stageName || doc?.stageCode || scope?.stageCode || '',
    department: doc?.assignedRole || '',
    isAvailable: files.length > 0,
    sourceType: files.length > 0 ? 'MANUAL' : 'NONE',
    sourceLabel: doc?.stageName || doc?.stageCode || '',
    sourceDetails: '',
    canDelete: false,
    isMandatory: !!doc?.isMandatory,
    previewUrl: storedFileUrl(files[0]),
    chkId: doc?.id || scope?.checklistId || '',
    check: doc ? {...doc, approval: doc.approval || approval} : {approval},
    status: doc?.status || (files.length > 0 ? 'UPLOADED' : 'PENDING'),
    files,
    historicalFiles: doc?.historicalFiles || [],
  };
}

/** Opens the screen a scope is about (the same way the stage stepper does) and says what it opens, for a button label. */
export function useOpenView() {
  const {a, selectWorkflowStage, setTab} = useWorkspace();
  const stages: any[] = a.workflow?.stages || [];
  const SCREEN_TAB: Record<string, number> = {[SCREEN.FAP]: 0, [SCREEN.PRE_ANALYSIS]: 8, [SCREEN.DOCUMENTS]: 6};
  return (scope: Scope): {label: string; go: () => void} | null => {
    const stageCode = scope.stageCode || stages.find(s => s.groupCode === scope.groupCode)?.code;
    const stage = stages.find(s => s.code === stageCode);
    if (!stage) return null;
    const isDoc = isDocumentScope(scope);
    // the Document Comparison approval is decided on its own tab; the other documents are in the checklist
    const isComparison = scope.scope === 'SECTION' && !!comparisonProfileOfSection(scope.sectionCode);
    const tab = isComparison ? 6 : isDoc ? 9 : scope.scope === 'SECTION' ? 5 : undefined;
    const label = isComparison ? 'View the comparison' : isDoc ? 'View the document' : scope.scope === 'SECTION' ? 'View the deed' : scope.scope === 'GROUP' ? 'View the stages' : `View ${stage.name}`;
    return {
      label,
      go: () => {
        const screen = screenOf(stage);
        selectWorkflowStage(stage.code);
        setTab(tab ?? SCREEN_TAB[screen] ?? 0);
        window.scrollTo({top: 0, behavior: 'smooth'});
      },
    };
  };
}
