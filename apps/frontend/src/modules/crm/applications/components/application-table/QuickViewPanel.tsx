import {useEffect, useMemo, useRef, useState} from 'react';
import {Circle, CircleAlert, CircleCheck, Clock, ExternalLink, FileCheck, FileText, X} from 'lucide-react';
import {masterDisplayValue, useMasterData} from '@/shared/master-data';
import {label} from '@liugong/shared';
import {STATUS_OPTIONS, getStageTargetTab, type StageItem} from './stage-model';
import {HalfCircleIcon} from './StageHoverCard';
import {formatDisplayDate, resolveBranchName} from './table-helpers';

export function QuickViewPanel({
  app,
  onClose,
  onOpen,
}: {
  app: any;
  onClose: () => void;
  onOpen: (id: string, tab?: number) => void;
}) {
  const master = useMasterData();
  const drawerRef = useRef<HTMLElement>(null);
  const onCloseRef = useRef(onClose);
  onCloseRef.current = onClose;

  useEffect(() => {
    function handleClickOutside(event: MouseEvent) {
      const target = event.target as HTMLElement | null;
      if (!target || !drawerRef.current || drawerRef.current.contains(target)) return;
      // Clicking another table row switches QuickView directly without close-and-reopen flicker
      if (target.closest('.app-table-row') && !target.closest('.td-checkbox')) return;
      onCloseRef.current();
    }
    document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, []);

  const appNumber = app.application_number || app.fap_number || app.id;
  const companyName = app.company_name || '–';
  const branch = app.branch_code ? masterDisplayValue(master, 'branchCode', app.branch_code) : '–';
  const category = app.company_type ? label(app.company_type) : '–';
  const picName = app.mkt_pic_name || (app.mkt_pic_id ? `User #${app.mkt_pic_id}` : '–');

  // Overall Status
  const rawStatus = (app.status || '').toUpperCase();
  let statusBadge = {
    label: 'Not started',
    colorClass: 'is-not-started',
    dotColor: '#94a3b8',
  };
  if (rawStatus === 'APPROVED') {
    statusBadge = {
      label: 'Approved',
      colorClass: 'is-approved',
      dotColor: '#16a34a',
    };
  } else if (rawStatus === 'IN_APPROVAL' || rawStatus === 'WAITING' || rawStatus === 'WAITING_APPROVAL') {
    statusBadge = {
      label: 'In approval',
      colorClass: 'is-waiting',
      dotColor: '#f59e0b',
    };
  } else if (rawStatus === 'NEEDS_CHANGES' || rawStatus === 'REJECTED') {
    statusBadge = {
      label: 'Rejected',
      colorClass: 'is-needs-changes',
      dotColor: '#ef4444',
    };
  } else if (rawStatus === 'IN_PROGRESS') {
    statusBadge = {
      label: 'In progress',
      colorClass: 'is-in-progress',
      dotColor: '#3b82f6',
    };
  }

  // Stages
  const stages: StageItem[] = Array.isArray(app.stages) ? app.stages : [];

  const allStagesNotStarted =
    stages.length > 0 && stages.every((st: StageItem) => (st.status || 'NOT_STARTED') === 'NOT_STARTED');
  if (rawStatus === 'IN_PROGRESS' && allStagesNotStarted) {
    statusBadge = {
      label: 'Not started',
      colorClass: 'is-not-started',
      dotColor: '#94a3b8',
    };
  }
  const preferredStage =
    stages.find((st: StageItem) => st.status === 'NEEDS_CHANGES') ||
    stages.find((st: StageItem) => st.status === 'IN_PROGRESS') ||
    stages.find((st: StageItem) => st.status === 'WAITING_APPROVAL') ||
    stages.find((st: StageItem) => (st.status || 'NOT_STARTED') !== 'APPROVED') ||
    stages[0];

  return (
    <aside ref={drawerRef} className="app-quick-view-drawer" aria-label={`Quick view for ${companyName}`}>
      {/* Top Header */}
      <div className="app-quick-header">
        <div className="app-quick-top-line">
          <span className="app-quick-app-num">{appNumber}</span>
          <button
            type="button"
            className="app-quick-close-btn"
            onClick={onClose}
            aria-label="Close panel"
          >
            <X size={18} />
          </button>
        </div>
        <h2 className="app-quick-company-name">{companyName}</h2>
        <div className="app-quick-subtitle-row">
          <span className={`app-quick-status-pill ${statusBadge.colorClass}`}>
            <span className="app-quick-status-dot" style={{ backgroundColor: statusBadge.dotColor }} />
            {statusBadge.label}
          </span>
          <span className="app-quick-meta-text">
            {category}, {branch}
          </span>
        </div>
      </div>

      {/* Action Buttons */}
      <div className="app-quick-actions">
        <button
          type="button"
          className="app-quick-btn-primary"
          disabled={allStagesNotStarted}
          title={allStagesNotStarted ? 'Choose FAP or Pre-analysis below to open' : undefined}
          onClick={() => {
            const targetTab = preferredStage ? getStageTargetTab(preferredStage) : undefined;
            onOpen(app.application_number || app.id, targetTab);
          }}
        >
          <ExternalLink size={14} />
          <span>{allStagesNotStarted ? 'Choose stage below' : 'Open application'}</span>
        </button>
        <button
          type="button"
          className="app-quick-btn-secondary"
          onClick={() => onOpen(app.application_number || app.id, 9)}
        >
          <FileCheck size={14} />
          <span>Documents</span>
        </button>
      </div>

      {/* Summary Section */}
      <div className="app-quick-section">
        <div className="app-quick-section-header">SUMMARY</div>
        <div className="app-quick-summary-grid">
          <div className="app-quick-summary-item">
            <span className="app-quick-summary-label">Branch</span>
            <span className="app-quick-summary-value">{branch}</span>
          </div>
          <div className="app-quick-summary-item">
            <span className="app-quick-summary-label">Category</span>
            <span className="app-quick-summary-value">{category}</span>
          </div>
          <div className="app-quick-summary-item">
            <span className="app-quick-summary-label">PIC marketing</span>
            <span className="app-quick-summary-value">{picName}</span>
          </div>
          <div className="app-quick-summary-item">
            <span className="app-quick-summary-label">Financing amount</span>
            <span className="app-quick-summary-value">
              {app.financing_value ? `Rp ${Number(app.financing_value).toLocaleString('id-ID')}` : 'Rp 0'}
            </span>
          </div>
          <div className="app-quick-summary-item">
            <span className="app-quick-summary-label">Applied</span>
            <span className="app-quick-summary-value">{formatDisplayDate(app.created_at || app.application_date)}</span>
          </div>
          <div className="app-quick-summary-item">
            <span className="app-quick-summary-label">Updated</span>
            <span className="app-quick-summary-value">{formatDisplayDate(app.updated_at || app.created_at || app.application_date)}</span>
          </div>
        </div>
      </div>

      {/* Stages Section */}
      <div className="app-quick-section">
        <div className="app-quick-section-header-row">
          <span className="app-quick-section-header" style={{ marginBottom: 0 }}>STAGES</span>
          <span className="app-quick-section-hint">Run in parallel</span>
        </div>
        <div className="app-quick-stages-list">
          {stages.map((st: StageItem) => {
            const status = st.status || 'NOT_STARTED';
            let cardClass = 'is-not-started';
            let statusText = 'Not started';
            let statusColor = '#94a3b8';
            let subtitle = 'Can be started anytime';
            let StatusIcon: any = Circle;
            let statusIconProps: any = { size: 14, strokeWidth: 1.8, strokeDasharray: '2 2', style: { color: '#94a3b8' } };

            if (status === 'APPROVED') {
              cardClass = 'is-approved';
              statusText = 'Approved';
              statusColor = '#16a34a';
              subtitle =
                st.approvedBy && st.approvedBy !== '-'
                  ? `Approved by ${st.approvedBy}`
                  : st.approvalSummary || 'All approval levels completed';
              StatusIcon = CircleCheck;
              statusIconProps = { size: 14, fill: '#16a34a', color: '#ffffff', strokeWidth: 2.5 };
            } else if (status === 'WAITING_APPROVAL') {
              cardClass = 'is-waiting';
              statusText = 'In approval';
              statusColor = '#d97706';
              subtitle = st.waiting || 'In approval, waiting for the approvers.';
              StatusIcon = Clock;
              statusIconProps = { size: 14, strokeWidth: 2.5, style: { color: '#d97706' } };
            } else if (status === 'NEEDS_CHANGES') {
              cardClass = 'is-needs-changes';
              statusText = 'Rejected';
              statusColor = '#dc2626';
              subtitle = st.returnedBy ? `Rejected by ${st.returnedBy}` : 'Revise the form, then resubmit for approval.';
              StatusIcon = CircleAlert;
              statusIconProps = { size: 14, fill: '#dc2626', color: '#ffffff', strokeWidth: 2.5 };
            } else if (status === 'IN_PROGRESS') {
              cardClass = 'is-in-progress';
              statusText = 'In progress';
              statusColor = '#2563eb';
              subtitle = 'Form is being filled — not submitted yet';
              StatusIcon = HalfCircleIcon;
              statusIconProps = { size: 14, strokeWidth: 2, color: '#2563eb' };
            }

            // Documents info
            const reqCount = st.requiredCount ?? (st.mandatoryDocs ? st.mandatoryDocs.filter((d: any) => d.isMandatory).length : 0);
            const upCount = st.uploadedCount ?? (st.mandatoryDocs ? st.mandatoryDocs.filter((d: any) => d.isUploaded).length : 0);
            let docsText = '';
            if (reqCount > 0) {
              docsText = `Documents ${upCount} of ${reqCount} required`;
            } else if (st.mandatoryDocs && st.mandatoryDocs.length > 0) {
              docsText = `Documents ${upCount} of ${st.mandatoryDocs.length} optional`;
            } else {
              docsText = 'Documents 0 optional';
            }

            const handleOpenStage = () => {
              const targetTab = getStageTargetTab(st);
              onOpen(app.application_number || app.id, targetTab);
            };

            return (
              <div
                key={st.code}
                className={`app-quick-stage-card ${cardClass}`}
                role="button"
                tabIndex={0}
                onClick={handleOpenStage}
                onKeyDown={e => {
                  if (e.key === 'Enter' || e.key === ' ') {
                    e.preventDefault();
                    handleOpenStage();
                  }
                }}
                aria-label={`Open ${st.name}`}
              >
                <div className="app-quick-stage-card-top">
                  <div className="app-quick-stage-card-title-group">
                    <span className={`app-quick-stage-icon-wrap ${cardClass}`}>
                      <StatusIcon {...statusIconProps} />
                    </span>
                    <span className="app-quick-stage-name">{st.name}</span>
                  </div>
                  <span className="app-quick-stage-status-label" style={{ color: statusColor }}>
                    {statusText}
                  </span>
                </div>
                <div className="app-quick-stage-desc">{subtitle}</div>
                <div className="app-quick-stage-card-bottom">
                  <div className="app-quick-stage-docs-info">
                    <FileText size={13} className="app-quick-stage-docs-icon" />
                    <span>{docsText}</span>
                  </div>
                  <span className="app-quick-stage-open-btn" aria-hidden="true">
                    Open
                  </span>
                </div>
              </div>
            );
          })}
        </div>
      </div>
    </aside>
  );
}
