/** Document Checklist tab: stage-separated checklist (FAP / Pre-analysis / ICLF) with upload, view, and approval progress. */
import {ChecklistTable} from '@/features/documents/components/checklist/ChecklistTable';
import {DocumentPreviewModal} from '@/features/documents/components/checklist/DocumentPreviewModal';
import {useDocumentChecklist} from '@/features/documents/hooks/useDocumentChecklist';
import {ChecklistCustomizeDialog} from '@/features/documents/components/checklist/ChecklistCustomizeDialog';
import {
  buildStageTabSummaries,
  resolveActiveWorkflowStageCode,
  StageLockedState,
} from '@/features/documents/components/checklist/StageLockedCard';
import {isStageApproved} from '@/features/documents/lib/checklist/lock';
import {hasAuthority} from '@/shared/lib/auth';
import {Download, Loader2, Settings2} from 'lucide-react';
import {useEffect, useMemo, useState} from 'react';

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
  WAITING_APPROVAL: {label: 'Waiting for approval', color: '#d97706'},
  NEEDS_CHANGES: {label: 'Needs changes', color: '#dc2626'},
  IN_PROGRESS: {label: 'In progress', color: '#2563eb'},
  NOT_STARTED: {label: 'Not started', color: '#64748b'},
};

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
    hasAuthority(user, 'CRM_DOCUMENT_UPLOAD') &&
    !isStageApproved(application, activeStageCode);

  useEffect(() => {
    c.setQuickFilter('ALL');
  }, [activeStageCode]);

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
    const isApproved = (r: any) => !isMissing(r) && (r.check?.approvalStatus === 'APPROVED' || r.check?.approval?.state === 'APPROVED');
    const isInReview = (r: any) => !isMissing(r) && !isApproved(r) && r.check?.approval?.state === 'IN_APPROVAL';
    const isReadyToSubmit = (r: any) => !isMissing(r) && !isApproved(r) && !isInReview(r);

    const approved = stageRows.filter(isApproved).length;
    const inReview = stageRows.filter(isInReview).length;
    const readyToSubmit = stageRows.filter(isReadyToSubmit).length;
    const missing = stageRows.filter(isMissing).length;
    const progressPct = stageRows.length > 0 ? Math.round((approved / stageRows.length) * 100) : 0;

    return {
      total: stageRows.length,
      required,
      approved,
      inReview,
      readyToSubmit,
      missing,
      progressPct,
      isApproved,
      isInReview,
      isReadyToSubmit,
      isMissing,
    };
  }, [stageRows]);

  const displayedStageRows = useMemo(() => {
    if (c.quickFilter === 'APPROVED') return stageRows.filter(stageSummary.isApproved);
    if (c.quickFilter === 'IN_REVIEW') return stageRows.filter(stageSummary.isInReview);
    if (c.quickFilter === 'ACTION_REQUIRED') return stageRows.filter(stageSummary.isReadyToSubmit);
    if (c.quickFilter === 'MISSING') return stageRows.filter(stageSummary.isMissing);
    return stageRows;
  }, [stageRows, c.quickFilter, stageSummary]);

  const stageStatusMeta = STAGE_STATUS_META[activeStageTab?.status || 'NOT_STARTED'] || STAGE_STATUS_META.NOT_STARTED;

  const toggleQuickFilter = (key: 'ALL' | 'ACTION_REQUIRED' | 'IN_REVIEW' | 'APPROVED' | 'MISSING') => {
    c.setQuickFilter(c.quickFilter === key ? 'ALL' : key);
  };

  return (
    <div className="doc-checklist-container">
      {/* Hidden file input for uploads */}
      <input
        type="file"
        multiple
        ref={c.fileInputRef}
        style={{display: 'none'}}
        accept=".pdf,.png,.jpg,.jpeg"
        onChange={c.handleFileSelected}
      />

      <section className="panel doc-checklist-panel doc-stage-panel">
        {activeStageTab?.isLocked ? (
          <StageLockedState
            activeStageTab={activeStageTab}
            stageTabs={stageTabs}
            stageProgressList={stageProgressList}
            stageRows={stageRows}
            onOpenStage={code => {
              onSelectStage?.(code);
              c.setQuickFilter('ALL');
            }}
          />
        ) : (
          <>
            {/* Green/blue stage accent bar */}
            <div className="doc-stage-accent-line">
              <div
                className="doc-stage-accent-fill"
                style={{
                  width: `${Math.max(activeStageTab && activeStageTab.total > 0 ? Math.round((activeStageTab.uploaded / activeStageTab.total) * 100) : 0, 100)}%`,
                  background: activeStageTab?.status === 'APPROVED' || (activeStageTab && activeStageTab.uploaded > 0) ? '#0d9488' : '#0d9488',
                }}
              />
            </div>

            {/* Stage Summary Header */}
            <div className="doc-stage-summary-header">
          <div>
            <div className="doc-stage-title-row">
              <h2 className="doc-stage-title">{activeStageTab?.name || 'Stage'} stage</h2>
              <span className="doc-stage-status-inline" style={{color: stageStatusMeta.color}}>
                <span className="doc-stage-status-dot" style={{background: stageStatusMeta.color}} />
                {stageStatusMeta.label}
              </span>
            </div>
            <p className="doc-stage-subtitle">
              {stageSummary.total} document{stageSummary.total !== 1 ? 's' : ''} · {stageSummary.required} required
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

        {/* Stage Progress Bar & Legend */}
        <div className="doc-stage-progress-section">
          <div className="doc-stage-progress-track">
            <div className="doc-stage-progress-fill" style={{width: `${stageSummary.progressPct}%`}} />
          </div>
          <div className="doc-stage-legend-row">
            <button
              type="button"
              className={`doc-stage-legend-item ${c.quickFilter === 'APPROVED' ? 'is-active' : ''}`}
              onClick={() => toggleQuickFilter('APPROVED')}
            >
              <span className="doc-legend-dot" style={{background: '#16a34a'}} />
              <strong>{stageSummary.approved}</strong> Approved
            </button>
            <button
              type="button"
              className={`doc-stage-legend-item ${c.quickFilter === 'IN_REVIEW' ? 'is-active' : ''}`}
              onClick={() => toggleQuickFilter('IN_REVIEW')}
            >
              <span className="doc-legend-dot" style={{background: '#d97706'}} />
              <strong>{stageSummary.inReview}</strong> In review
            </button>
            <button
              type="button"
              className={`doc-stage-legend-item ${c.quickFilter === 'ACTION_REQUIRED' ? 'is-active' : ''}`}
              onClick={() => toggleQuickFilter('ACTION_REQUIRED')}
            >
              <span className="doc-legend-dot" style={{background: '#2563eb'}} />
              <strong>{stageSummary.readyToSubmit}</strong> Ready to submit
            </button>
            <button
              type="button"
              className={`doc-stage-legend-item ${c.quickFilter === 'MISSING' ? 'is-active' : ''}`}
              onClick={() => toggleQuickFilter('MISSING')}
            >
              <span className="doc-legend-dot" style={{background: '#94a3b8'}} />
              <strong>{stageSummary.missing}</strong> Missing file
            </button>
          </div>
        </div>

        {/* Documents Table for the Active Stage ONLY */}
        <ChecklistTable
          rows={displayedStageRows}
          application={application}
          grouped={false}
          collapsedStages={c.collapsedStages}
          onToggleStage={c.toggleStage}
          uploadingCode={c.uploadingCode}
          deletingFileId={c.deletingFileId}
          onPreview={c.handleOpenPreview}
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

      {c.previewModal && (
        <DocumentPreviewModal preview={c.previewModal} onClose={() => c.setPreviewModal(null)} />
      )}
    </div>
  );
}
