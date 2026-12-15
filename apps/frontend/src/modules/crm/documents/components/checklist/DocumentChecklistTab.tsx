/** Document Checklist tab: stage-separated checklist (FAP / Pre-analysis / ICLF) with upload, view, and approval progress. */
import {ChecklistTable} from '@/modules/crm/documents/components/checklist/ChecklistTable';
import {useDocumentChecklist} from '@/modules/crm/documents/hooks/useDocumentChecklist';
import {ChecklistCustomizeDialog} from '@/modules/crm/documents/components/checklist/ChecklistCustomizeDialog';
import {
  buildStageTabSummaries,
  resolveActiveWorkflowStageCode,
  StageLockedState,
} from '@/modules/crm/documents/components/checklist/StageLockedCard';
import {isStageApproved} from '@/modules/crm/documents/lib/checklist/lock';
import {hasAuthority} from '@/shared/lib/auth';
import {Download, Loader2, Settings2} from 'lucide-react';
import {useMemo, useState} from 'react';

export interface DocumentChecklistTabProps {
  application: any;
  draft: any;
  user: any;
  onChange: (updatedApp: any) => void;
  notify: (msg: string) => void;
  activeScreen?: string;
  activeStageCode?: string;
  onSelectStage?: (stageCode: string) => void;
}

const STAGE_STATUS_META: Record<string, {label: string; color: string}> = {
  APPROVED: {label: 'Approved', color: '#16a34a'},
  WAITING_APPROVAL: {label: 'In approval', color: '#d97706'},
  NEEDS_CHANGES: {label: 'Rejected', color: '#dc2626'},
  IN_PROGRESS: {label: 'In progress', color: '#2563eb'},
  SUBMITTED: {label: 'Submitted', color: '#0d9488'},
  NOT_STARTED: {label: 'Not started', color: '#64748b'},
};

/** The bar fills grey to red, is amber from a quarter on, and green once every counted document is done. */
const progressTone = (pct: number) => (pct >= 100 ? 'full' : pct >= 25 ? 'half' : 'low');

export function DocumentChecklistTab({
  application,
  draft,
  user,
  onChange,
  notify,
  activeScreen,
  activeStageCode: propStageCode,
  onSelectStage,
}: DocumentChecklistTabProps) {
  const c = useDocumentChecklist({application, draft, user, onChange, notify});
  const [customizing, setCustomizing] = useState(false);

  const appStages: any[] = application?.workflow?.stages || application?.stages || [];

  const activeStageCode = useMemo(
    () =>
      resolveActiveWorkflowStageCode({
        appStages,
        activeScreen,
        propStageCode,
        fallbackStages: c.stages,
      }),
    [appStages, activeScreen, propStageCode, c.stages],
  );
  const canCustomize =
    !draft?.isNew &&
    !!application?.id &&
    hasAuthority(user, 'CRM_DOCUMENT_MANAGE') &&
    !isStageApproved(application, activeStageCode);

  const stageProgressList: any[] = application?.stageProgress || [];

  const stageTabs = useMemo(
    () =>
      buildStageTabSummaries({
        application,
        checklistRows: c.checklistRows,
        fallbackStages: c.stages,
      }),
    [application, c.checklistRows, c.stages],
  );

  const activeStageTab = stageTabs.find(t => t.code === activeStageCode) || stageTabs[0] || null;

  const stageRows = useMemo(
    () => c.checklistRows.filter(r => !activeStageCode || r.stage === activeStageCode),
    [c.checklistRows, activeStageCode],
  );

  const stageSummary = useMemo(() => {
    const required = stageRows.filter(r => r.isMandatory).length;
    const isMissing = (r: any) => !r.isAvailable || r.files.length === 0;
    // done = approved, or handed in where there is no approval (the status says the same as the row, see the backend's checklist-status)
    const done = stageRows.filter(r => !isMissing(r) && (r.check?.status === 'APPROVED' || (r.check?.status === 'SUBMITTED' && !!r.check?.submitted))).length;
    // an optional document without a file does not hold the bar back; once it has a file it counts like the others
    const counted = stageRows.filter(r => r.isMandatory || !isMissing(r)).length;
    const progressPct = counted > 0 ? Math.round((done / counted) * 100) : 0;
    return {total: stageRows.length, required, progressPct, isMissing};
  }, [stageRows]);

  const stageHeading = activeStageTab?.name
    ? /\bstage\b/i.test(activeStageTab.name)
      ? activeStageTab.name
      : `${activeStageTab.name} stage`
    : 'Stage';

  const stageStatus = (() => {
    const progress = stageProgressList.find((p: any) => p.stage === activeStageCode);
    const rounds: any[] = (application?.approval?.current || []).filter((r: any) => r.scope === 'STAGE' && r.stageCode === activeStageCode);
    if (progress?.completed) return rounds.length ? 'APPROVED' : 'SUBMITTED';
    if (progress?.submitted) return 'WAITING_APPROVAL';
    if (rounds.some(r => r.steps.some((s: any) => s.status === 'REJECTED'))) return 'NEEDS_CHANGES';
    return stageRows.some(r => !stageSummary.isMissing(r)) ? 'IN_PROGRESS' : 'NOT_STARTED';
  })();
  const stageStatusMeta = STAGE_STATUS_META[stageStatus];

  return (
    <div className="doc-checklist-container">
      {/* Hidden file input for uploads */}
      <input
        type="file"
        multiple
        ref={c.fileInputRef}
        style={{display: 'none'}}
        accept={c.acceptAttr}
        onChange={c.handleFileSelected}
      />

      <section className="panel doc-checklist-panel doc-stage-panel">
        {c.error && (
          <div className="error" role="alert" style={{marginBottom: 12}}>
            {c.error}
          </div>
        )}
        {activeStageTab?.isLocked ? (
          <StageLockedState
            activeStageTab={activeStageTab}
            stageTabs={stageTabs}
            stageProgressList={stageProgressList}
            stageRows={stageRows}
            onOpenStage={code => onSelectStage?.(code)}
          />
        ) : (
          <>
            {/* Stage Summary Header */}
            <div className="doc-stage-summary-header">
              <div>
                <div className="doc-stage-title-row">
                  <h2 className="doc-stage-title">{stageHeading}</h2>
                  <span className="doc-stage-status-inline" style={{color: stageStatusMeta.color}}>
                    <span className="doc-stage-status-dot" style={{background: stageStatusMeta.color}} />
                    {stageStatusMeta.label}
                  </span>
                </div>
                <p className="doc-stage-subtitle">
                  {stageSummary.total} document{stageSummary.total !== 1 ? 's' : ''}, {stageSummary.required} required
                </p>
              </div>

              <div className="doc-head-actions">
                {canCustomize && (
                  <button
                    type="button"
                    className="button doc-customize-btn"
                    onClick={() => setCustomizing(true)}
                  >
                    <Settings2 size={15} /> Customize checklist
                  </button>
                )}
                <button
                  type="button"
                  className="button doc-download-all-btn"
                  disabled={c.zipping || c.fileCount === 0}
                  title={
                    c.fileCount === 0
                      ? 'No files uploaded yet'
                      : `Download ${c.fileCount} files in a single ZIP`
                  }
                  onClick={c.handleDownloadAll}
                >
                  {c.zipping ? <Loader2 size={15} className="spin" /> : <Download size={15} />}
                  <span>{c.zipping ? 'Preparing ZIP...' : 'Download all'}</span>
                </button>
              </div>
            </div>

        {/* Stage Progress Bar */}
        <div className="doc-stage-progress-section">
          <div className="doc-stage-progress-track">
            <div className={`doc-stage-progress-fill ${progressTone(stageSummary.progressPct)}`} style={{width: `${stageSummary.progressPct}%`}} />
          </div>
        </div>

        {/* Documents Table for the Active Stage ONLY */}
        <ChecklistTable
          rows={stageRows}
          application={application}
          uploadingCode={c.uploadingCode}
          uploadErrors={c.uploadErrors}
          actionError={c.error}
          onClearActionError={c.clearError}
          deletingFileId={c.deletingFileId}
          onUpload={c.handleTriggerUpload}
          onDelete={c.handleDeleteManualFile}
          onRequestApproval={c.canRequestApproval ? c.requestApproval : undefined}
          onDownloadAll={c.handleDownloadAll}
          approvalBusy={c.approvalBusy}
        />
          </>
        )}
      </section>

      {customizing && (
        <ChecklistCustomizeDialog application={application} onChange={onChange} notify={notify} onClose={() => setCustomizing(false)} />
      )}

    </div>
  );
}
