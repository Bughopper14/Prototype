/** Document Checklist tab: stage-separated checklist (FAP / Pre-analysis / ICLF) with upload, view, and approval progress. */
import {documentApproval, openedAgain, reopenCauses} from '@/features/applications/components/workspace/approval-shared';
import {ReopenedDetails} from '@/features/applications/components/workspace/ReopenedNotice';
import {ChecklistTable} from '@/features/documents/components/checklist/ChecklistTable';
import {useDocumentChecklist} from '@/features/documents/hooks/useDocumentChecklist';
import {ChecklistCustomizeDialog} from '@/features/documents/components/checklist/ChecklistCustomizeDialog';
import {
  buildStageTabSummaries,
  resolveActiveWorkflowStageCode,
  StageLockedState,
} from '@/features/documents/components/checklist/StageLockedCard';
import {isStageApproved} from '@/features/documents/lib/checklist/lock';
import {hasAuthority} from '@/shared/lib/auth';
import {ChevronDown, Download, Loader2, Settings2} from 'lucide-react';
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
  WAITING_APPROVAL: {label: 'In approval', color: '#d97706'},
  NEEDS_CHANGES: {label: 'Needs changes', color: '#dc2626'},
  OPENED_AGAIN: {label: 'Needs changes, submit the stage again', color: '#dc2626'},
  IN_PROGRESS: {label: 'In progress', color: '#2563eb'},
  SUBMITTED: {label: 'Submitted', color: '#0d9488'},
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
  const [reasonOpen, setReasonOpen] = useState(false);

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
    // the status of the document says the same as its row (see the backend's checklist-status)
    const isApproved = (r: any) => !isMissing(r) && r.check?.status === 'APPROVED';
    // handed in where there is no approval; every other submitted document waits for one
    const isSubmitted = (r: any) => !isMissing(r) && r.check?.status === 'SUBMITTED' && !!r.check?.submitted;
    const isInReview = (r: any) => !isMissing(r) && r.check?.status === 'SUBMITTED' && !r.check?.submitted;
    const isOpened = (r: any) => {
      const approval = documentApproval(r.check?.approval);
      return !isMissing(r) && openedAgain([...(approval?.steps || []), ...(approval?.waitingSteps || [])]);
    };
    const isNeedsChanges = (r: any) => {
      if (isMissing(r)) return false;
      const approval = documentApproval(r.check?.approval);
      const steps: any[] = approval?.steps || [];
      return (
        isOpened(r) ||
        (!approval?.reopened &&
          (r.check?.approvalStatus === 'REJECTED' ||
            approval?.state === 'REJECTED' ||
            steps.some(s => s.status === 'REJECTED' && !s.reopened)))
      );
    };
    const isReadyToSubmit = (r: any) => !isMissing(r) && !isNeedsChanges(r) && !isApproved(r) && !isInReview(r) && !isSubmitted(r);

    const approved = stageRows.filter(isApproved).length;
    const inReview = stageRows.filter(isInReview).length;
    const submitted = stageRows.filter(isSubmitted).length;
    const readyToSubmit = stageRows.filter(isReadyToSubmit).length;
    const missing = stageRows.filter(isMissing).length;
    const needsChanges = stageRows.filter(isNeedsChanges).length;
    // done = approved, or handed in where there is no approval
    const progressPct = stageRows.length > 0 ? Math.round(((approved + submitted) / stageRows.length) * 100) : 0;

    return {
      total: stageRows.length,
      required,
      approved,
      inReview,
      submitted,
      readyToSubmit,
      missing,
      needsChanges,
      progressPct,
      isApproved,
      isInReview,
      isSubmitted,
      isReadyToSubmit,
      isMissing,
      isNeedsChanges,
    };
  }, [stageRows]);

  const displayedStageRows = useMemo(() => {
    if (c.quickFilter === 'APPROVED') return stageRows.filter(stageSummary.isApproved);
    if (c.quickFilter === 'IN_REVIEW') return stageRows.filter(stageSummary.isInReview);
    if (c.quickFilter === 'SUBMITTED') return stageRows.filter(stageSummary.isSubmitted);
    if (c.quickFilter === 'ACTION_REQUIRED') return stageRows.filter(stageSummary.isReadyToSubmit);
    if (c.quickFilter === 'MISSING') return stageRows.filter(stageSummary.isMissing);
    if (c.quickFilter === 'NEEDS_CHANGES') return stageRows.filter(stageSummary.isNeedsChanges);
    return stageRows;
  }, [stageRows, c.quickFilter, stageSummary]);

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
    if (rounds.some(r => openedAgain(r.steps))) return 'OPENED_AGAIN';
    if (rounds.some(r => r.steps.some((s: any) => s.status === 'REJECTED'))) return 'NEEDS_CHANGES';
    return stageRows.some(r => !stageSummary.isMissing(r)) ? 'IN_PROGRESS' : 'NOT_STARTED';
  })();
  const stageStatusMeta = STAGE_STATUS_META[stageStatus];

  const toggleQuickFilter = (key: typeof c.quickFilter) => {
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
                  width: `${activeStageTab && activeStageTab.total > 0 ? Math.round((activeStageTab.uploaded / activeStageTab.total) * 100) : 0}%`,
                  background: stageStatusMeta.color,
                }}
              />
            </div>

            {/* Stage Summary Header */}
            {(() => {
              const stRound = ((application?.approval?.current || []) as any[]).find(r => r.scope === 'STAGE' && r.stageCode === activeStageCode);
              const canExpand = stageStatus === 'OPENED_AGAIN' && !!stRound && reopenCauses(stRound.steps).length > 0;
              return (
                <>
                  <div className="doc-stage-summary-header">
                    <div>
                      <div className="doc-stage-title-row">
                        <h2 className="doc-stage-title">{stageHeading}</h2>
                        {canExpand ? (
                          <button
                            type="button"
                            className="doc-stage-status-inline"
                            aria-expanded={reasonOpen}
                            onClick={() => setReasonOpen(v => !v)}
                            style={{color: stageStatusMeta.color, background: 'transparent', border: 0, padding: 0, cursor: 'pointer', fontFamily: 'inherit'}}
                          >
                            <span className="doc-stage-status-dot" style={{background: stageStatusMeta.color}} />
                            {stageStatusMeta.label}
                            <ChevronDown size={14} style={{transform: reasonOpen ? 'rotate(180deg)' : 'none', transition: 'transform 0.16s ease'}} />
                          </button>
                        ) : (
                          <span className="doc-stage-status-inline" style={{color: stageStatusMeta.color}}>
                            <span className="doc-stage-status-dot" style={{background: stageStatusMeta.color}} />
                            {stageStatusMeta.label}
                          </span>
                        )}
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
                  {canExpand && reasonOpen && (
                    <div style={{padding: '0 22px 6px'}}>
                      <ReopenedDetails
                        steps={stRound.steps}
                        stage={activeStageTab?.name || 'Stage'}
                        nextRound={(stRound.roundNo || 1) + 1}
                      />
                    </div>
                  )}
                </>
              );
            })()}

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
              <strong>{stageSummary.inReview}</strong> In approval
            </button>
            <button
              type="button"
              className={`doc-stage-legend-item ${c.quickFilter === 'SUBMITTED' ? 'is-active' : ''}`}
              onClick={() => toggleQuickFilter('SUBMITTED')}
            >
              <span className="doc-legend-dot" style={{background: '#0d9488'}} />
              <strong>{stageSummary.submitted}</strong> Submitted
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
            {stageSummary.needsChanges > 0 && (
              <button
                type="button"
                className={`doc-stage-legend-item ${c.quickFilter === 'NEEDS_CHANGES' ? 'is-active' : ''}`}
                onClick={() => toggleQuickFilter('NEEDS_CHANGES')}
              >
                <span className="doc-legend-dot" style={{background: '#dc2626'}} />
                <strong>{stageSummary.needsChanges}</strong> Needs changes
              </button>
            )}
          </div>
        </div>

        {/* Documents Table for the Active Stage ONLY */}
        <ChecklistTable
          rows={displayedStageRows}
          application={application}
          uploadingCode={c.uploadingCode}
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
