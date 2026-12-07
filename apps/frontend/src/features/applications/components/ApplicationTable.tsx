import {
  ArrowRight,
  ArrowUpDown,
  Check,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  Circle,
  CircleAlert,
  CircleCheck,
  Clock,
  Download,
  ExternalLink,
  FileCheck,
  FileText,
  HelpCircle,
  Minus,
  Search,
  Users,
  X,
} from 'lucide-react';
import {forwardRef, useCallback, useEffect, useImperativeHandle, useLayoutEffect, useMemo, useRef, useState} from 'react';
import {createPortal} from 'react-dom';
import {useSearchParams} from 'react-router';
import * as XLSX from 'xlsx';
import {useCrm} from '@/features/crm/components/CrmProvider';
import {api} from '@/shared/lib/api';
import {masterDisplayValue, useMasterData} from '@/shared/master-data';
import {Modal} from '@/shared/ui/Modal';
import {label} from '@liugong/shared';
import {DateRangeFilter} from './DateRangeFilter';
import './ApplicationTable.css';

export interface ApplicationTableHandle {
  exportApplicationToExcel: () => void;
}

export interface ApplicationTableProps {
  rows: any[];
  open: (id: string, tab?: number) => void;
  compact?: boolean;
  highlightId?: string | null;
  onViewAll?: () => void;
}

export type StageDocItem = {
  code?: string;
  name: string;
  status: 'Uploaded' | 'Not uploaded' | 'Rejected' | 'Optional';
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

function HalfCircleIcon({
  size = 11,
  color,
  strokeWidth = 2,
  style,
  className = '',
}: {
  size?: number;
  color?: string;
  strokeWidth?: number;
  style?: React.CSSProperties;
  className?: string;
}) {
  const iconColor = color || (style?.color as string) || 'currentColor';
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      className={className}
      style={{flexShrink: 0, display: 'inline-block', verticalAlign: 'middle', ...style}}
    >
      <circle cx="12" cy="12" r="10" stroke={iconColor} strokeWidth={strokeWidth} />
      <path d="M12 2 A 10 10 0 0 0 12 22 Z" fill={iconColor} stroke="none" />
    </svg>
  );
}

function formatDisplayDate(val: any): string {
  if (!val) return '–';
  const d = new Date(val);
  if (isNaN(d.getTime())) return '–';
  const months = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
  return `${d.getDate()} ${months[d.getMonth()]} ${d.getFullYear()}`;
}

function formatAmount(val: any): string {
  if (val === null || val === undefined || val === '') return '0';
  const num = typeof val === 'number' ? val : Number(val);
  if (isNaN(num)) return '0';
  return num.toLocaleString('id-ID');
}

function getInitials(name?: string | null, id?: any): string {
  if (!name && !id) return '–';
  if (!name) return `U${id}`;
  const parts = name.trim().split(/\s+/);
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return (parts[0][0] + parts[parts.length - 1][0]).toUpperCase();
}

function getStageTargetTab(stage: StageItem): number {
  const norm = (stage.code || stage.name || '').toUpperCase().replace(/[-_ ]/g, '');
  if (norm.includes('PRE')) {
    return 8; // Pre Analysis form
  }
  if (norm.includes('ICLF') || norm.includes('APPROVAL')) {
    return 10; // Approvals
  }
  return 0; // FAP Form
}

type HoverDocColumns = 1 | 2 | 3;
type HoverCardDensity = 'default' | 'compact';
type HoverLayoutTier = 0 | 1 | 2 | 3;
type HoverPlacement = 'bottom' | 'top' | 'left' | 'right';

const HOVER_SIDE_MARGIN = 12;
const HOVER_TOP_MARGIN = 16;
const HOVER_BOTTOM_MARGIN = 22;
const HOVER_GAP = 8;
const HOVER_DEFAULT_WIDTH = 330;
const HOVER_MIN_SIDE_WIDTH = 230;

function getHoverLayoutConfig(
  tier: HoverLayoutTier,
  docCount: number,
  viewportWidth: number,
  singleColWidth: number
): {columns: HoverDocColumns; density: HoverCardDensity; cardWidth: number} {
  const canTwoCol = docCount >= 4 && viewportWidth >= 500;
  const canThreeCol = docCount >= 9 && viewportWidth >= 740;
  const clampW = (w: number) =>
    Math.min(w, Math.max(HOVER_MIN_SIDE_WIDTH, viewportWidth - 2 * HOVER_SIDE_MARGIN));

  if (tier === 0) {
    return {columns: 1, density: 'default', cardWidth: singleColWidth};
  }
  if (tier === 1) {
    return {columns: 1, density: 'compact', cardWidth: singleColWidth};
  }
  if (tier === 2) {
    return canTwoCol
      ? {columns: 2, density: 'compact', cardWidth: clampW(560)}
      : {columns: 1, density: 'compact', cardWidth: singleColWidth};
  }
  return canThreeCol
    ? {columns: 3, density: 'compact', cardWidth: clampW(740)}
    : canTwoCol
      ? {columns: 2, density: 'compact', cardWidth: clampW(560)}
      : {columns: 1, density: 'compact', cardWidth: singleColWidth};
}

function StageHoverCard({
  stage,
  row,
  anchorRect,
  onCardMouseEnter,
  onCardMouseLeave,
  onOpen,
}: {
  stage: StageItem;
  row?: any;
  anchorRect: DOMRect;
  onCardMouseEnter: () => void;
  onCardMouseLeave: () => void;
  onOpen?: (row: any, stage: StageItem) => void;
}) {

  const status = stage.status || 'NOT_STARTED';
  const statusLabels: Record<StageItem['status'], string> = {
    NOT_STARTED: 'Not started',
    IN_PROGRESS: 'In progress',
    WAITING_APPROVAL: 'In approval',
    NEEDS_CHANGES: 'Rejected',
    APPROVED: 'Approved',
  };

  const isNeedsChanges = status === 'NEEDS_CHANGES';
  const isProgress = status === 'IN_PROGRESS';
  const isApproved = status === 'APPROVED';

  const calloutMessages: Record<StageItem['status'], string> = {
    NOT_STARTED: 'This stage has not been filled yet.',
    IN_PROGRESS: 'Form is being filled — not sent for approval yet.',
    WAITING_APPROVAL: 'In approval, waiting for the approvers.',
    NEEDS_CHANGES: 'Revise the form, then resubmit for approval.',
    APPROVED: 'This stage is complete.',
  };

  const picDept = row?.mkt_pic_dept_name;
  const picDeptCode = row?.mkt_pic_dept_code;
  const owner = stage.owner || (picDept ? (picDeptCode ? `${picDept} (${picDeptCode})` : picDept) : 'Marketing (MKT)');
  // who approves comes from the approval layer of the workflow (the server); nothing is guessed here
  const approval = stage.approval || '-';
  const canStart = stage.canStart || '-';
  const lastUpdateDate = formatDisplayDate(row?.updated_at || row?.created_at || row?.application_date);

  let docs = stage.mandatoryDocs || [];
  if (isApproved) {
    docs = docs.map(d => ({
      ...d,
      status: d.isMandatory === false || d.status === 'Optional' ? 'Optional' : 'Uploaded',
      isUploaded: d.isMandatory !== false && d.status !== 'Optional',
    }));
  }

  const cardRef = useRef<HTMLDivElement>(null);
  const [viewportWidth, setViewportWidth] = useState<number>(() =>
    typeof window !== 'undefined' ? window.innerWidth : 1280
  );
  const [tier, setTier] = useState<HoverLayoutTier>(0);
  const [position, setPosition] = useState<{
    left: number;
    top: number;
    placement: HoverPlacement;
  } | null>(null);

  const stageNorm = (stage.code || stage.name || '').toUpperCase().replace(/[-_ ]/g, '');
  const preferredSide: 'left' | 'right' = stageNorm.includes('PRE') ? 'right' : 'left';
  const availLeft = Math.floor(anchorRect.left - HOVER_GAP - HOVER_SIDE_MARGIN);
  const availRight = Math.floor(viewportWidth - HOVER_SIDE_MARGIN - (anchorRect.right + HOVER_GAP));
  const preferredSpace = preferredSide === 'right' ? availRight : availLeft;
  const singleColWidth =
    preferredSpace >= HOVER_MIN_SIDE_WIDTH
      ? Math.min(HOVER_DEFAULT_WIDTH, preferredSpace)
      : Math.min(
          HOVER_DEFAULT_WIDTH,
          Math.max(HOVER_MIN_SIDE_WIDTH, viewportWidth - 2 * HOVER_SIDE_MARGIN)
        );

  useLayoutEffect(() => {
    setTier(0);
  }, [anchorRect, stage.code, stage.name, docs.length]);

  const layout = getHoverLayoutConfig(tier, docs.length, viewportWidth, singleColWidth);

  useLayoutEffect(() => {
    const updatePosition = () => {
      const cardEl = cardRef.current;
      if (!cardEl) return;

      const vw = window.innerWidth;
      const vh = window.innerHeight;
      if (vw !== viewportWidth) {
        setViewportWidth(vw);
        return;
      }

      const navEl = document.querySelector('.crm-top-navbar');
      const navRect = navEl?.getBoundingClientRect();
      const navSafeTop =
        navRect && navRect.bottom > 0 && navRect.top <= HOVER_TOP_MARGIN
          ? Math.min(Math.round(navRect.bottom) + 10, Math.floor(vh * 0.28))
          : HOVER_TOP_MARGIN;

      const cardW = cardEl.offsetWidth || layout.cardWidth;
      const cardH = cardEl.offsetHeight;
      const usableBelowNav = vh - navSafeTop - HOVER_BOTTOM_MARGIN;
      const usableViewport = vh - HOVER_TOP_MARGIN - HOVER_BOTTOM_MARGIN;

      // Upgrade layout density/columns before painting so documents never scroll or clip
      const maxTierForState: HoverLayoutTier =
        docs.length >= 9 && vw >= 740
          ? 3
          : docs.length >= 4 && vw >= 500
            ? 2
            : 1;
      const targetHeightLimit = usableBelowNav >= 240 ? usableBelowNav : usableViewport;
      if (cardH > targetHeightLimit && tier < maxTierForState) {
        setTier(prev => (prev < maxTierForState ? ((prev + 1) as HoverLayoutTier) : prev));
        return;
      }

      const clamp = (val: number, min: number, max: number) =>
        Math.max(min, Math.min(val, max));

      const topBound = cardH <= usableBelowNav ? navSafeTop : HOVER_TOP_MARGIN;
      const bottomBound = vh - HOVER_BOTTOM_MARGIN;
      const maxTop = Math.max(topBound, bottomBound - cardH);

      const horizontalAlignedLeft = clamp(
        anchorRect.left,
        HOVER_SIDE_MARGIN,
        Math.max(HOVER_SIDE_MARGIN, vw - cardW - HOVER_SIDE_MARGIN)
      );

      const spaceLeft = anchorRect.left - HOVER_GAP - HOVER_SIDE_MARGIN;
      const spaceRight = vw - HOVER_SIDE_MARGIN - (anchorRect.right + HOVER_GAP);
      const spaceBelow = bottomBound - (anchorRect.bottom + HOVER_GAP);
      const spaceAbove = anchorRect.top - HOVER_GAP - topBound;

      const fitsLeft = spaceLeft >= cardW;
      const fitsRight = spaceRight >= cardW;
      const fitsBelow = anchorRect.bottom + HOVER_GAP + cardH <= bottomBound;
      const fitsAbove = anchorRect.top - HOVER_GAP - cardH >= topBound;
      const centeredTop = anchorRect.top + anchorRect.height / 2 - cardH / 2;

      let top: number;
      let left: number;
      let placement: HoverPlacement;

      if (preferredSide === 'left' && fitsLeft) {
        placement = 'left';
        left = anchorRect.left - HOVER_GAP - cardW;
        top = clamp(centeredTop, topBound, maxTop);
      } else if (preferredSide === 'right' && fitsRight) {
        placement = 'right';
        left = anchorRect.right + HOVER_GAP;
        top = clamp(centeredTop, topBound, maxTop);
      } else if (fitsRight) {
        placement = 'right';
        left = anchorRect.right + HOVER_GAP;
        top = clamp(centeredTop, topBound, maxTop);
      } else if (fitsLeft) {
        placement = 'left';
        left = anchorRect.left - HOVER_GAP - cardW;
        top = clamp(centeredTop, topBound, maxTop);
      } else if (fitsBelow) {
        placement = 'bottom';
        top = anchorRect.bottom + HOVER_GAP;
        left = horizontalAlignedLeft;
      } else if (fitsAbove) {
        placement = 'top';
        top = anchorRect.top - HOVER_GAP - cardH;
        left = horizontalAlignedLeft;
      } else {
        placement = spaceBelow >= spaceAbove ? 'bottom' : 'top';
        const rawTop =
          placement === 'bottom'
            ? anchorRect.bottom + HOVER_GAP
            : anchorRect.top - HOVER_GAP - cardH;
        top = clamp(rawTop, topBound, maxTop);
        left = horizontalAlignedLeft;
      }

      setPosition(prev =>
        prev &&
        prev.left === left &&
        prev.top === top &&
        prev.placement === placement
          ? prev
          : {left, top, placement}
      );
    };

    updatePosition();
    window.addEventListener('resize', updatePosition);
    return () => window.removeEventListener('resize', updatePosition);
  }, [anchorRect, docs.length, layout.cardWidth, preferredSide, status, tier, viewportWidth]);

  const docsColsClass =
    layout.columns === 3
      ? 'is-three-col'
      : layout.columns === 2
        ? 'is-two-col'
        : '';
  const isNarrowCard = layout.cardWidth < 300;

  const mandatoryOnly = docs.filter(d => d.isMandatory !== false && d.status !== 'Optional');
  const requiredCount = stage.requiredCount ?? (mandatoryOnly.length || docs.length);
  const uploadedCount = isApproved ? requiredCount : (stage.uploadedCount ?? mandatoryOnly.filter(d => d.status === 'Uploaded' || d.isUploaded).length);
  const pct = requiredCount > 0 ? Math.min(100, Math.round((uploadedCount / requiredCount) * 100)) : 0;
  const allUploaded = isApproved || (requiredCount > 0 && uploadedCount >= requiredCount);

  const progressColor = allUploaded
    ? '#10b981'
    : (uploadedCount > 0 || isNeedsChanges)
      ? '#f59e0b'
      : '#f87171';
  const countColor = allUploaded
    ? '#10b981'
    : (uploadedCount > 0 || isNeedsChanges)
      ? '#d97706'
      : '#ef4444';

  return createPortal(
    <div
      ref={cardRef}
      className={`app-stage-hover-card ${position ? `placement-${position.placement}` : ''} ${
        layout.density === 'compact' ? 'is-compact' : ''
      } ${isNarrowCard ? 'is-narrow' : ''}`}
      style={{
        position: 'fixed',
        left: `${position ? position.left : -9999}px`,
        top: `${position ? position.top : -9999}px`,
        width: `${layout.cardWidth}px`,
        visibility: position ? 'visible' : 'hidden',
        zIndex: 99999,
      }}
      onMouseEnter={onCardMouseEnter}
      onMouseLeave={onCardMouseLeave}
      onClick={e => e.stopPropagation()}
    >
      {/* Header */}
      <div className="app-stage-hover-header">
        <span className="app-stage-hover-title">{stage.name}</span>
        <span className={`app-stage-hover-status app-stage-hover-status--${status.toLowerCase().replace(/_/g, '-')}`}>
          <span className="app-stage-hover-status-dot" />
          <span>{statusLabels[status] || status}</span>
        </span>
      </div>

      {/* Meta: Approval for Approved; Returned by & Action for Needs changes; Filled by / Submitted / Next for In progress; or Owner / Approval / Can start */}
      {isApproved ? (
        <div className="app-stage-hover-meta">
          <div className="app-stage-hover-meta-row">
            <span className="app-stage-hover-meta-label">Approval</span>
            <span className="app-stage-hover-meta-value">{stage.approvalSummary || '-'}</span>
          </div>
          <div className="app-stage-hover-meta-row is-approved-box">
            <span className="app-stage-hover-meta-label">Approved by</span>
            <span className="app-stage-hover-meta-value">{stage.approvedBy || '-'}</span>
          </div>
          <div className="app-stage-hover-meta-row">
            <span className="app-stage-hover-meta-label">Approved on</span>
            <span className="app-stage-hover-meta-value">{stage.approvedOn || lastUpdateDate}</span>
          </div>
        </div>
      ) : isNeedsChanges ? (
        <div className="app-stage-hover-meta">
          <div className="app-stage-hover-meta-row is-rejected-box">
            <span className="app-stage-hover-meta-label">Rejected by</span>
            <span className="app-stage-hover-meta-value">{stage.returnedBy || '-'}</span>
          </div>
          <div className="app-stage-hover-meta-row">
            <span className="app-stage-hover-meta-label">Action</span>
            <span className="app-stage-hover-meta-value">{stage.returnAction || `${owner} revises & resubmits`}</span>
          </div>
          <div className="app-stage-hover-meta-row">
            <span className="app-stage-hover-meta-label">Last update</span>
            <span className="app-stage-hover-meta-value">{lastUpdateDate}</span>
          </div>
        </div>
      ) : isProgress ? (
        <div className="app-stage-hover-meta">
          <div className="app-stage-hover-meta-row">
            <span className="app-stage-hover-meta-label">Filled by</span>
            <span className="app-stage-hover-meta-value">{owner}</span>
          </div>
          <div className="app-stage-hover-meta-row">
            <span className="app-stage-hover-meta-label">Submitted</span>
            <span className="app-stage-hover-meta-value">Not yet</span>
          </div>
          <div className="app-stage-hover-meta-row">
            <span className="app-stage-hover-meta-label">Next</span>
            <span className="app-stage-hover-meta-value">{stage.firstApprover ? `Submit → ${stage.firstApprover}` : 'Submit'}</span>
          </div>
          <div className="app-stage-hover-meta-row">
            <span className="app-stage-hover-meta-label">Last update</span>
            <span className="app-stage-hover-meta-value">{lastUpdateDate}</span>
          </div>
        </div>
      ) : (
        <div className="app-stage-hover-meta">
          <div className="app-stage-hover-meta-row">
            <span className="app-stage-hover-meta-label">Owner</span>
            <span className="app-stage-hover-meta-value">{owner}</span>
          </div>
          <div className="app-stage-hover-meta-row">
            <span className="app-stage-hover-meta-label">Approval</span>
            <span className="app-stage-hover-meta-value">{approval}</span>
          </div>
          <div className="app-stage-hover-meta-row">
            <span className="app-stage-hover-meta-label">Can start</span>
            <span className="app-stage-hover-meta-value">{canStart}</span>
          </div>
        </div>
      )}

      {/* Documents */}
      <div className="app-stage-hover-docs-section">
        <div className="app-stage-hover-docs-header">
          <span className="app-stage-hover-docs-title">DOCUMENTS</span>
          <div className="app-stage-hover-docs-progress">
            <div className="app-stage-hover-progress-bar">
              <div
                className="app-stage-hover-progress-fill"
                style={{
                  width: `${pct}%`,
                  backgroundColor: progressColor,
                }}
              />
            </div>
            <span
              className="app-stage-hover-docs-count"
              style={{color: countColor}}
            >
              {uploadedCount} of {requiredCount} required
            </span>
          </div>
        </div>

        <div className={`app-stage-hover-docs-list ${docsColsClass}`}>
          {docs.length > 0 ? (
            docs.map(doc => {
              const isUp = doc.status === 'Uploaded' || doc.isUploaded;
              const isRejected = doc.status === 'Rejected';
              const isOpt = doc.status === 'Optional' || doc.isMandatory === false;
              return (
                <div key={doc.code || doc.name} className="app-stage-hover-doc-item">
                  <div className="app-stage-hover-doc-name-wrap">
                    {isUp ? (
                      <span className="app-stage-hover-doc-circle is-uploaded">
                        <Check size={8} strokeWidth={3.5} color="#ffffff" />
                      </span>
                    ) : isRejected ? (
                      <span className="app-stage-hover-doc-circle is-rejected" />
                    ) : (
                      <span className="app-stage-hover-doc-circle is-missing" />
                    )}
                    <span className="app-stage-hover-doc-name" title={doc.name}>
                      {doc.name}
                    </span>
                  </div>
                  <span className={`app-stage-hover-doc-status ${isUp ? 'is-uploaded' : isRejected ? 'is-rejected' : isOpt ? 'is-optional' : 'is-missing'}`}>
                    {isUp ? 'Uploaded' : isRejected ? 'Rejected' : isOpt ? 'Optional' : 'Not uploaded'}
                  </span>
                </div>
              );
            })
          ) : (
            <div className="app-stage-hover-doc-empty">
              No mandatory documents required
            </div>
          )}
        </div>
      </div>

      {/* Info Callout */}
      <div className={`app-stage-hover-callout ${isProgress ? 'is-in-progress' : isNeedsChanges ? 'is-needs-changes' : isApproved ? 'is-approved' : ''}`}>
        <HelpCircle size={14} className={`app-stage-hover-callout-icon ${isProgress ? 'is-in-progress' : isNeedsChanges ? 'is-needs-changes' : isApproved ? 'is-approved' : ''}`} />
        <span>{calloutMessages[status] || 'Stage details and requirements.'}</span>
      </div>

      {/* Footer Action */}
      <div className="app-stage-hover-footer">
        <button
          type="button"
          className="app-stage-hover-action-btn"
          onClick={e => {
            e.stopPropagation();
            onCardMouseLeave();
            onOpen?.(row, stage);
          }}
        >
          <span>
            {status === 'IN_PROGRESS'
              ? `Continue ${stage.name}`
              : `Open ${stage.name}`}
          </span>
          <ArrowRight size={13} />
        </button>
      </div>
    </div>,
    document.body
  );
}

function StagePill({
  stage,
  row,
  onOpen,
}: {
  stage: StageItem;
  row?: any;
  onOpen?: (row: any, stage: StageItem) => void;
}) {
  const status = stage.status || 'NOT_STARTED';
  const [hovered, setHovered] = useState(false);
  const [anchorRect, setAnchorRect] = useState<DOMRect | null>(null);
  const pillRef = useRef<HTMLSpanElement>(null);
  const timerRef = useRef<any>(null);

  const handleMouseEnter = () => {
    if (timerRef.current) clearTimeout(timerRef.current);
    if (pillRef.current) {
      setAnchorRect(pillRef.current.getBoundingClientRect());
      setHovered(true);
    }
  };

  const handleMouseLeave = () => {
    timerRef.current = setTimeout(() => {
      setHovered(false);
    }, 150);
  };

  const handleCardMouseEnter = () => {
    if (timerRef.current) clearTimeout(timerRef.current);
  };

  const handleCardMouseLeave = () => {
    setHovered(false);
  };

  return (
    <>
      <span
        ref={pillRef}
        className={`app-stage-pill app-stage-pill--${status.toLowerCase().replace(/_/g, '-')}`}
        onMouseEnter={handleMouseEnter}
        onMouseLeave={handleMouseLeave}
        onClick={e => {
          e.stopPropagation();
          onOpen?.(row, stage);
        }}
        style={{cursor: 'pointer'}}
      >
        {status === 'APPROVED' && <CircleCheck size={11} fill="#16a34a" color="#ffffff" strokeWidth={2.5} />}
        {status === 'WAITING_APPROVAL' && <Clock size={11} strokeWidth={2.5} />}
        {status === 'NEEDS_CHANGES' && <CircleAlert size={11} fill="#dc2626" color="#ffffff" strokeWidth={2.5} />}
        {status === 'IN_PROGRESS' && <HalfCircleIcon size={11} strokeWidth={2} />}
        {status === 'NOT_STARTED' && <Circle size={11} strokeWidth={1.8} strokeDasharray="2 2" />}
        <span>{stage.name}</span>
      </span>

      {hovered && anchorRect && (
        <StageHoverCard
          stage={stage}
          row={row}
          anchorRect={anchorRect}
          onCardMouseEnter={handleCardMouseEnter}
          onCardMouseLeave={handleCardMouseLeave}
          onOpen={onOpen}
        />
      )}
    </>
  );
}

const resolveBranchName = (masterData: ReturnType<typeof useMasterData>, code?: string | null) =>
  code ? masterDisplayValue(masterData, 'branchCode', code) : '';

function QuickViewPanel({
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

export const ApplicationTable = forwardRef<ApplicationTableHandle, ApplicationTableProps>(
  function ApplicationTable(
    {
      rows,
      open,
      compact = false,
      highlightId,
      onViewAll,
    },
    ref
  ) {
  const master = useMasterData();
  const {reload} = useCrm();
  const [searchParams, setSearchParams] = useSearchParams();
  const [search, setSearch] = useState('');
  const [selectedBranches, setSelectedBranches] = useState<string[]>([]);
  const [branchPopoverOpen, setBranchPopoverOpen] = useState(false);
  const [tempBranches, setTempBranches] = useState<Set<string>>(new Set());
  const [branchSearch, setBranchSearch] = useState('');
  const branchPopoverRef = useRef<HTMLDivElement>(null);

  // Stage & Status Filter
  const [selectedStage, setSelectedStage] = useState<string | null>(null);
  const [selectedStatuses, setSelectedStatuses] = useState<string[]>([]);
  const [stagePopoverOpen, setStagePopoverOpen] = useState(false);
  const [tempStage, setTempStage] = useState<string>('Pre-analysis');
  const [tempStatuses, setTempStatuses] = useState<Set<string>>(new Set());
  const stagePopoverRef = useRef<HTMLDivElement>(null);

  // User & Team Filter
  const [usersData, setUsersData] = useState<{
    users: { id: number; username: string; fullName: string | null; deptId: number | null; departmentName: string | null; departmentCode: string | null; roleName?: string | null }[];
    departments: { id: number; code: string; name: string }[];
  }>({ users: [], departments: [] });
  const [selectedUserIds, setSelectedUserIds] = useState<number[]>([]);
  const [userPopoverOpen, setUserPopoverOpen] = useState(false);
  const [tempUserIds, setTempUserIds] = useState<Set<number>>(new Set());
  const [userSearch, setUserSearch] = useState('');
  const [expandedTeams, setExpandedTeams] = useState<Set<string>>(new Set());
  const userPopoverRef = useRef<HTMLDivElement>(null);

  // Date Range Filter
  const [dateFrom, setDateFrom] = useState<Date | null>(null);
  const [dateTo, setDateTo] = useState<Date | null>(null);

  const APP_PAGINATION_KEY = 'crm.applicationsTable.pagination';
  const readStoredPagination = (): {page?: number; pageSize?: number} => {
    if (compact || typeof window === 'undefined') return {};
    try {
      return JSON.parse(sessionStorage.getItem(APP_PAGINATION_KEY) || '{}') || {};
    } catch {
      return {};
    }
  };
  const [pageSize, setPageSize] = useState<number>(() => {
    if (compact) return 5;
    const rawRows = Number(searchParams.get('rows'));
    if ([10, 25, 50, 100].includes(rawRows)) return rawRows;
    const stored = readStoredPagination();
    if ([10, 25, 50, 100].includes(Number(stored.pageSize))) return Number(stored.pageSize);
    return 10;
  });
  const [page, setPage] = useState<number>(() => {
    if (compact) return 0;
    const rawPage = Number(searchParams.get('page'));
    if (Number.isInteger(rawPage) && rawPage >= 1) return rawPage - 1;
    const stored = readStoredPagination();
    if (Number.isInteger(stored.page) && Number(stored.page) >= 0) return Number(stored.page);
    return 0;
  });

  const persistPagination = useCallback(
    (nextPage: number, nextSize: number) => {
      if (compact) return;
      const safePage = Math.max(0, nextPage);
      try {
        sessionStorage.setItem(APP_PAGINATION_KEY, JSON.stringify({page: safePage, pageSize: nextSize}));
      } catch {}
      setSearchParams(
        prev => {
          const next = new URLSearchParams(prev);
          if (safePage > 0) next.set('page', String(safePage + 1));
          else next.delete('page');
          if (nextSize !== 10) next.set('rows', String(nextSize));
          else next.delete('rows');
          return next;
        },
        {replace: true},
      );
    },
    [compact, setSearchParams],
  );

  const goToPage = useCallback(
    (nextPage: number, nextSize = pageSize) => {
      const safePage = Math.max(0, nextPage);
      setPage(safePage);
      persistPagination(safePage, nextSize);
    },
    [pageSize, persistPagination],
  );

  // Sync restored sessionStorage pagination back into URL on mount so Back/Open/F5 keeps the page number
  useEffect(() => {
    if (compact) return;
    persistPagination(page, pageSize);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [compact]);
  const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set());
  const [quickViewApp, setQuickViewApp] = useState<any | null>(null);
  const [changePicOpen, setChangePicOpen] = useState(false);
  const [mktPicOptions, setMktPicOptions] = useState<{id: number; name: string; username: string}[]>([]);
  const [mktPicLoading, setMktPicLoading] = useState(false);
  const [selectedNewPicId, setSelectedNewPicId] = useState<number | ''>('');
  const [picSearch, setPicSearch] = useState('');
  const [bulkBusy, setBulkBusy] = useState(false);
  const [bulkFeedback, setBulkFeedback] = useState<{type: 'success' | 'error'; message: string} | null>(null);
  const [sortField, setSortField] = useState<'company' | 'applied' | 'updated' | null>(null);
  const [sortOrder, setSortOrder] = useState<'asc' | 'desc'>('asc');

  const currentQuickViewApp = quickViewApp ? rows.find(r => r.id === quickViewApp.id) || quickViewApp : null;

  useEffect(() => {
    function handleKeyDown(e: KeyboardEvent) {
      if (e.key === 'Escape' && quickViewApp) {
        setQuickViewApp(null);
      }
    }
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [quickViewApp]);

  // Load users & departments from backend
  useEffect(() => {
    api('/users-and-departments')
      .then(res => {
        if (res && Array.isArray(res.users)) {
          setUsersData(res);
        }
      })
      .catch(() => {
        api('/marketing-pics')
          .then(data => {
            if (Array.isArray(data)) {
              setUsersData({
                users: data.map((u: any) => ({
                  id: u.id,
                  username: u.username,
                  fullName: u.fullName || null,
                  deptId: null,
                  departmentName: u.departmentName || null,
                  departmentCode: u.departmentCode || null,
                })),
                departments: [],
              });
            }
          })
          .catch(() => {});
      });
  }, []);

  // Collect distinct branches only from existing application rows
  const branchList = useMemo(() => {
    const set = new Set<string>();
    for (const r of rows) {
      if (r.branch_code) set.add(r.branch_code);
    }
    return Array.from(set).sort();
  }, [rows]);

  // Stage filter visibility rule: hide Step 2 (ICLF) when all apps are still in Step 1, and only show stages present in current rows.
  const visibleStageOptions = useMemo(() => {
    if (!rows.length) {
      return STAGE_OPTIONS.filter(st => st.key !== 'ICLF');
    }
    const available = STAGE_OPTIONS.filter(st =>
      rows.some(r => Array.isArray(r.stages) && r.stages.some((s: StageItem) => matchesStageOption(s, st.key))),
    );
    return available.length > 0 ? available : STAGE_OPTIONS.filter(st => st.key !== 'ICLF');
  }, [rows]);

  const defaultStageKey = useMemo(() => {
    if (visibleStageOptions.some(s => s.key === 'Pre-analysis')) return 'Pre-analysis';
    return visibleStageOptions[0]?.key || 'FAP';
  }, [visibleStageOptions]);

  useEffect(() => {
    if (selectedStage && rows.length > 0 && !visibleStageOptions.some(st => st.key === selectedStage)) {
      setSelectedStage(null);
      setSelectedStatuses([]);
    }
    if (!visibleStageOptions.some(st => st.key === tempStage)) {
      setTempStage(defaultStageKey);
    }
  }, [rows.length, visibleStageOptions, selectedStage, tempStage, defaultStageKey]);

  // Click outside to close branch popover
  useEffect(() => {
    function handleClickOutside(event: MouseEvent) {
      if (branchPopoverRef.current && !branchPopoverRef.current.contains(event.target as Node)) {
        setBranchPopoverOpen(false);
      }
    }
    if (branchPopoverOpen) {
      document.addEventListener('mousedown', handleClickOutside);
      return () => document.removeEventListener('mousedown', handleClickOutside);
    }
  }, [branchPopoverOpen]);

  const openBranchPopover = () => {
    setTempBranches(new Set(selectedBranches));
    setBranchSearch('');
    setBranchPopoverOpen(prev => !prev);
  };

  const displayedBranches = useMemo(() => {
    const q = branchSearch.trim().toLowerCase();
    if (!q) return branchList;
    return branchList.filter(
      b => b.toLowerCase().includes(q) || resolveBranchName(master, b).toLowerCase().includes(q),
    );
  }, [branchList, branchSearch, master]);

  const toggleTempBranch = (code: string) => {
    setTempBranches(prev => {
      const next = new Set(prev);
      if (next.has(code)) next.delete(code);
      else next.add(code);
      setSelectedBranches(Array.from(next));
      return next;
    });
  };

  const handleSelectAllBranches = () => {
    setTempBranches(new Set(branchList));
    setSelectedBranches(branchList);
  };

  const handleClearBranches = () => {
    setTempBranches(new Set());
    setSelectedBranches([]);
  };

  const handleApplyBranches = () => {
    setSelectedBranches(Array.from(tempBranches));
    setBranchPopoverOpen(false);
  };

  const branchButtonLabel = useMemo(() => {
    if (selectedBranches.length === 0) return 'Branch: All';
    if (selectedBranches.length === 1) return `Branch: ${resolveBranchName(master, selectedBranches[0])}`;
    return `Branch: ${selectedBranches.length} selected`;
  }, [selectedBranches, master]);

  // Stage & Status Filter handlers
  const openStagePopover = () => {
    setTempStage(selectedStage && visibleStageOptions.some(st => st.key === selectedStage) ? selectedStage : defaultStageKey);
    setTempStatuses(new Set(selectedStatuses));
    setStagePopoverOpen(prev => !prev);
  };

  const handleSelectStage = (stageKey: string) => {
    setTempStage(stageKey);
    if (tempStatuses.size > 0) {
      setSelectedStage(stageKey);
      setSelectedStatuses(Array.from(tempStatuses));
    }
  };

  const toggleTempStatus = (key: string) => {
    setTempStatuses(prev => {
      const next = new Set(prev);
      if (next.has(key)) next.delete(key);
      else next.add(key);

      const stage = tempStage || selectedStage || defaultStageKey;
      if (next.size === 0) {
        setSelectedStage(null);
        setSelectedStatuses([]);
      } else {
        setSelectedStage(stage);
        setSelectedStatuses(Array.from(next));
      }

      return next;
    });
  };

  const handleSelectAllStatuses = () => {
    let next: Set<string>;
    if (tempStatuses.size === STATUS_OPTIONS.length) {
      next = new Set();
    } else {
      next = new Set(STATUS_OPTIONS.map(s => s.key));
    }
    setTempStatuses(next);

    const stage = tempStage || selectedStage || defaultStageKey;
    if (next.size === 0) {
      setSelectedStage(null);
      setSelectedStatuses([]);
    } else {
      setSelectedStage(stage);
      setSelectedStatuses(Array.from(next));
    }
  };

  const handleClearStageFilter = () => {
    setTempStatuses(new Set());
    setSelectedStage(null);
    setSelectedStatuses([]);
  };

  const handleApplyStageFilter = () => {
    if (tempStatuses.size === 0) {
      setSelectedStage(null);
      setSelectedStatuses([]);
    } else {
      setSelectedStage(tempStage || defaultStageKey);
      setSelectedStatuses(Array.from(tempStatuses));
    }
    setStagePopoverOpen(false);
  };

  const stageButtonLabel = useMemo(() => {
    if (!selectedStage || selectedStatuses.length === 0) {
      if (selectedStage) return `Stage: ${selectedStage}`;
      return 'Stage: All';
    }
    if (selectedStatuses.length === STATUS_OPTIONS.length) {
      return `Stage: ${selectedStage}, All`;
    }
    if (selectedStatuses.length === 1) {
      const s = selectedStatuses[0];
      const statusShortMap: Record<string, string> = {
        WAITING_APPROVAL: 'In approval',
        APPROVED: 'Approved',
        NEEDS_CHANGES: 'Rejected',
        IN_PROGRESS: 'In progress',
        NOT_STARTED: 'Not started',
      };
      return `Stage: ${selectedStage}, ${statusShortMap[s] || s}`;
    }
    return `Stage: ${selectedStage}, ${selectedStatuses.length} selected`;
  }, [selectedStage, selectedStatuses]);

  // Click outside to close stage popover
  useEffect(() => {
    function handleClickOutside(event: MouseEvent) {
      if (stagePopoverRef.current && !stagePopoverRef.current.contains(event.target as Node)) {
        setStagePopoverOpen(false);
      }
    }
    if (stagePopoverOpen) {
      document.addEventListener('mousedown', handleClickOutside);
      return () => document.removeEventListener('mousedown', handleClickOutside);
    }
  }, [stagePopoverOpen]);

  // Click outside to close user popover
  useEffect(() => {
    function handleClickOutside(event: MouseEvent) {
      if (userPopoverRef.current && !userPopoverRef.current.contains(event.target as Node)) {
        setUserPopoverOpen(false);
      }
    }
    if (userPopoverOpen) {
      document.addEventListener('mousedown', handleClickOutside);
      return () => document.removeEventListener('mousedown', handleClickOutside);
    }
  }, [userPopoverOpen]);

  // Types for User & Team Filter
  type UserFilterItem = {
    id: number;
    name: string;
    username: string;
    initials: string;
    roleTag: string;
  };

  type SubTeamGroup = {
    code: string;
    name: string;
    badgeClass: string;
    users: UserFilterItem[];
  };

  type TeamGroup = {
    code: string;
    badgeCode?: string;
    name: string;
    badgeClass: string;
    users: UserFilterItem[];
    subTeams?: SubTeamGroup[];
  };

  // Build teams list containing only users who have created applications
  const teamsList = useMemo<TeamGroup[]>(() => {
    // 1. Gather all marketing PIC users who have created at least one application
    const activePicMap = new Map<number, {
      id: number;
      name: string;
      username: string;
      initials: string;
      roleTag: string;
      deptId: number | null;
      departmentCode: string;
      departmentName: string;
    }>();

    for (const r of rows) {
      const picId = Number(r.mkt_pic_id || r.mktPicId);
      if (!picId || isNaN(picId) || activePicMap.has(picId)) continue;

      const u = usersData.users.find(user => user.id === picId);
      const displayName = u?.fullName || r.mkt_pic_name || u?.username || r.mkt_pic_username || `User #${picId}`;
      const username = u?.username || r.mkt_pic_username || `user${picId}`;
      const deptCode = (u?.departmentCode || r.mkt_pic_dept_code || 'OTHER').toUpperCase();
      const deptName = u?.departmentName || r.mkt_pic_dept_name || deptCode;
      const roleTag = (u as any)?.roleName || (deptCode === 'MARKETING' || deptCode === 'MKT' ? 'PIC marketing' : deptName);

      activePicMap.set(picId, {
        id: picId,
        name: displayName,
        username,
        initials: getInitials(displayName, picId),
        roleTag,
        deptId: u?.deptId ?? (r.mkt_pic_dept_id ? Number(r.mkt_pic_dept_id) : null),
        departmentCode: deptCode,
        departmentName: deptName,
      });
    }

    // 2. Group the active PICs by their department
    const deptMap = new Map<string, {
      code: string;
      badgeCode: string;
      name: string;
      badgeClass: string;
      users: UserFilterItem[];
    }>();

    for (const user of activePicMap.values()) {
      const code = user.departmentCode || 'OTHER';
      const officialDept = usersData.departments?.find(
        d => (d.code || '').toUpperCase() === code || (user.deptId && d.id === user.deptId)
      );
      const name = officialDept?.name || user.departmentName || code;

      let badgeClass = 'other';
      const c = code.toUpperCase();
      if (c === 'MKT' || c === 'MARKETING') badgeClass = 'mkt';
      else if (c === 'BS' || c === 'BP' || c.includes('SUPPORT') || c.includes('PARTNER')) badgeClass = 'bs';
      else if (c === 'CA' || c.includes('ANALYST')) badgeClass = 'ca';
      else if (c.startsWith('LEGAL')) badgeClass = 'legal';
      else if (c === 'MGT' || c === 'RISK_MGT' || c.includes('MANAGEMENT') || c.includes('DIR')) badgeClass = 'mgt';

      const badgeCode = (c === 'MARKETING' || c === 'MKT') ? 'MKT' : (officialDept?.code || code);

      if (!deptMap.has(code)) {
        deptMap.set(code, {
          code: officialDept?.code || user.departmentCode,
          badgeCode,
          name,
          badgeClass,
          users: [],
        });
      }

      deptMap.get(code)!.users.push({
        id: user.id,
        name: user.name,
        username: user.username,
        initials: user.initials,
        roleTag: user.roleTag,
      });
    }

    // 3. Sort departments: MARKETING first, then BP/BS, CA, DS, etc., or alphabetically
    const deptOrder: Record<string, number> = {
      MARKETING: 1,
      MKT: 1,
      BP: 2,
      BS: 2,
      CA: 3,
      DS: 4,
    };

    const result: TeamGroup[] = Array.from(deptMap.values())
      .sort((a, b) => {
        const orderA = deptOrder[a.code.toUpperCase()] ?? 99;
        const orderB = deptOrder[b.code.toUpperCase()] ?? 99;
        if (orderA !== orderB) return orderA - orderB;
        return a.name.localeCompare(b.name);
      })
      .map(dept => ({
        code: dept.code,
        badgeCode: dept.badgeCode,
        name: dept.name,
        badgeClass: dept.badgeClass,
        users: dept.users.sort((u1, u2) => u1.name.localeCompare(u2.name)),
      }));

    return result;
  }, [usersData.users, usersData.departments, rows]);

  const displayedTeams = useMemo<TeamGroup[]>(() => {
    const q = userSearch.trim().toLowerCase();
    if (!q) return teamsList;
    return teamsList
      .map(team => {
        const teamMatches = team.name.toLowerCase().includes(q) || team.code.toLowerCase().includes(q);

        if (team.subTeams && team.subTeams.length > 0) {
          if (teamMatches) return team;
          const filteredSubTeams = team.subTeams
            .map(sub => {
              const subMatches = sub.name.toLowerCase().includes(q) || sub.code.toLowerCase().includes(q);
              const filteredUsers = sub.users.filter(
                u => u.name.toLowerCase().includes(q) || u.username.toLowerCase().includes(q)
              );
              if (subMatches) return sub;
              if (filteredUsers.length > 0) {
                return { ...sub, users: filteredUsers };
              }
              return null;
            })
            .filter((s): s is SubTeamGroup => Boolean(s));

          if (filteredSubTeams.length > 0) {
            return {
              ...team,
              subTeams: filteredSubTeams,
              users: filteredSubTeams.flatMap(s => s.users),
            };
          }
          return null;
        }

        const filteredUsers = team.users.filter(
          u => u.name.toLowerCase().includes(q) || u.username.toLowerCase().includes(q)
        );
        if (teamMatches) return team;
        if (filteredUsers.length > 0) {
          return { ...team, users: filteredUsers };
        }
        return null;
      })
      .filter((t): t is TeamGroup => Boolean(t));
  }, [teamsList, userSearch]);

  useEffect(() => {
    if (userSearch.trim()) {
      const keysToExpand = new Set<string>();
      for (const t of displayedTeams) {
        keysToExpand.add(t.code);
        if (t.subTeams) {
          for (const s of t.subTeams) {
            keysToExpand.add(`${t.code}:${s.code}`);
          }
        }
      }
      setExpandedTeams(keysToExpand);
    }
  }, [userSearch, displayedTeams]);

  // User Filter Handlers
  const openUserPopover = () => {
    setTempUserIds(new Set(selectedUserIds));
    setUserSearch('');
    setExpandedTeams(new Set());
    setUserPopoverOpen(prev => !prev);
  };

  const toggleExpandTeam = (teamCode: string) => {
    setExpandedTeams(prev => {
      const next = new Set(prev);
      if (next.has(teamCode)) next.delete(teamCode);
      else next.add(teamCode);
      return next;
    });
  };

  const toggleTeamUsers = (teamCode: string) => {
    const team = teamsList.find(t => t.code === teamCode);
    if (!team || !team.users.length) return;
    const teamIds = team.users.map(u => u.id);
    const allChecked = teamIds.every(id => tempUserIds.has(id));

    setTempUserIds(prev => {
      const next = new Set(prev);
      if (allChecked) {
        for (const id of teamIds) next.delete(id);
      } else {
        for (const id of teamIds) next.add(id);
      }
      setSelectedUserIds(Array.from(next));
      return next;
    });
  };

  const toggleSubTeamUsers = (users: { id: number }[]) => {
    if (!users.length) return;
    const subIds = users.map(u => u.id);
    const allChecked = subIds.every(id => tempUserIds.has(id));

    setTempUserIds(prev => {
      const next = new Set(prev);
      if (allChecked) {
        for (const id of subIds) next.delete(id);
      } else {
        for (const id of subIds) next.add(id);
      }
      setSelectedUserIds(Array.from(next));
      return next;
    });
  };

  const toggleTempUser = (userId: number) => {
    setTempUserIds(prev => {
      const next = new Set(prev);
      if (next.has(userId)) next.delete(userId);
      else next.add(userId);
      setSelectedUserIds(Array.from(next));
      return next;
    });
  };

  const handleClearUserFilter = () => {
    setTempUserIds(new Set());
    setSelectedUserIds([]);
  };

  const handleApplyUserFilter = () => {
    setSelectedUserIds(Array.from(tempUserIds));
    setUserPopoverOpen(false);
  };

  const userButtonLabel = useMemo(() => {
    if (selectedUserIds.length === 0) return 'User: All';
    if (selectedUserIds.length === 1) {
      const id = selectedUserIds[0];
      for (const team of teamsList) {
        const u = team.users.find(x => x.id === id);
        if (u) return `User: ${u.name}`;
      }
      return `User: #${id}`;
    }
    for (const team of teamsList) {
      const teamIds = team.users.map(u => u.id);
      if (
        teamIds.length > 0 &&
        teamIds.length === selectedUserIds.length &&
        teamIds.every(id => selectedUserIds.includes(id))
      ) {
        return `User: ${team.name}`;
      }
    }
    return `User: ${selectedUserIds.length} selected`;
  }, [selectedUserIds, teamsList]);

  const hasActiveFilters = Boolean(
    search.trim() ||
      selectedBranches.length > 0 ||
      selectedStage !== null ||
      selectedStatuses.length > 0 ||
      selectedUserIds.length > 0 ||
      dateFrom !== null ||
      dateTo !== null
  );

  const clearAllFilters = () => {
    setSearch('');
    setSelectedBranches([]);
    setSelectedStage(null);
    setSelectedStatuses([]);
    setSelectedUserIds([]);
    setDateFrom(null);
    setDateTo(null);
  };

  // Filter rows
  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();

    return rows.filter(r => {
      // Search / Free-text Name Filter
      if (q) {
        const text = [
          r.company_name,
          r.customer_name,
          r.applicant_name,
          r.application_number,
          r.fap_number,
          r.branch_code,
          resolveBranchName(master, r.branch_code),
          r.mkt_pic_name,
        ]
          .filter(Boolean)
          .join(' ')
          .toLowerCase();

        if (!text.includes(q)) return false;
      }

      // Branch (Multi-select)
      if (selectedBranches.length > 0) {
        if (!r.branch_code || !selectedBranches.includes(r.branch_code)) {
          return false;
        }
      }

      // Stage & Status
      if (selectedStage) {
        const stages: StageItem[] = r.stages || [];
        const targetStage = stages.find(s => matchesStageOption(s, selectedStage));
        if (!targetStage) return false;
        if (selectedStatuses.length > 0 && !selectedStatuses.includes(targetStage.status)) {
          return false;
        }
      }

      // User
      if (selectedUserIds.length > 0) {
        const picId = r.mkt_pic_id ? Number(r.mkt_pic_id) : null;
        const picName = r.mkt_pic_name || (r.mkt_pic_id ? `User #${r.mkt_pic_id}` : '');
        const matches = selectedUserIds.some(id => {
          if (picId === id) return true;
          if (picName === `User #${id}`) return true;
          return false;
        });
        if (!matches) return false;
      }

      // Date Range Filter
      if (dateFrom || dateTo) {
        const appliedDate = new Date(r.created_at || r.application_date);
        if (!isNaN(appliedDate.getTime())) {
          if (dateFrom) {
            const start = new Date(dateFrom);
            start.setHours(0, 0, 0, 0);
            if (appliedDate < start) return false;
          }
          if (dateTo) {
            const end = new Date(dateTo);
            end.setHours(23, 59, 59, 999);
            if (appliedDate > end) return false;
          }
        } else {
          return false;
        }
      }

      return true;
    });
  }, [rows, master, search, selectedBranches, selectedStage, selectedStatuses, selectedUserIds, dateFrom, dateTo]);

  // Sort rows
  const sorted = useMemo(() => {
    if (!sortField) return filtered;
    return [...filtered].sort((a, b) => {
      if (sortField === 'company') {
        const cmp = String(a.company_name || '').localeCompare(String(b.company_name || ''));
        return sortOrder === 'asc' ? cmp : -cmp;
      }
      if (sortField === 'applied') {
        const da = new Date(a.created_at || a.application_date).getTime() || 0;
        const db = new Date(b.created_at || b.application_date).getTime() || 0;
        return sortOrder === 'asc' ? da - db : db - da;
      }
      if (sortField === 'updated') {
        const da = new Date(a.updated_at || a.created_at || a.application_date).getTime() || 0;
        const db = new Date(b.updated_at || b.created_at || b.application_date).getTime() || 0;
        return sortOrder === 'asc' ? da - db : db - da;
      }
      return 0;
    });
  }, [filtered, sortField, sortOrder]);

  // Reset page when filter or sort changes (skip initial mount so restored page stays intact)
  const filterSignature = JSON.stringify({
    search,
    selectedBranches,
    selectedStage,
    selectedStatuses,
    selectedUserIds,
    dateFrom: dateFrom?.getTime() ?? null,
    dateTo: dateTo?.getTime() ?? null,
    sortField,
    sortOrder,
    pageSize,
  });
  const prevFilterSigRef = useRef<string | null>(null);
  useEffect(() => {
    if (prevFilterSigRef.current === null) {
      prevFilterSigRef.current = filterSignature;
      return;
    }
    if (prevFilterSigRef.current !== filterSignature) {
      prevFilterSigRef.current = filterSignature;
      goToPage(0);
    }
  }, [filterSignature, goToPage]);

  // Pagination
  const totalPages = Math.max(1, Math.ceil(sorted.length / pageSize));
  const currentPage = Math.min(page, totalPages - 1);
  const visible = useMemo(() => {
    return sorted.slice(currentPage * pageSize, (currentPage + 1) * pageSize);
  }, [sorted, currentPage, pageSize]);

  // Checkbox select all
  const allVisibleSelected = visible.length > 0 && visible.every(r => selectedIds.has(r.id));
  const someSelected = selectedIds.size > 0 && !allVisibleSelected;
  const toggleSelectAll = () => {
    if (allVisibleSelected) {
      setSelectedIds(new Set());
    } else {
      setSelectedIds(new Set(visible.map(r => r.id)));
    }
  };

  const selectAllFiltered = () => {
    setSelectedIds(new Set(sorted.map(r => r.id)));
  };

  const clearSelection = () => {
    setSelectedIds(new Set());
  };

  const selectedRows = useMemo(() => {
    const inSorted = sorted.filter(r => selectedIds.has(r.id));
    if (inSorted.length === selectedIds.size) return inSorted;
    const seen = new Set(inSorted.map(r => r.id));
    const extra = rows.filter(r => selectedIds.has(r.id) && !seen.has(r.id));
    return [...inSorted, ...extra];
  }, [sorted, rows, selectedIds]);

  const STAGE_STATUS_EXPORT_LABEL: Record<string, string> = {
    APPROVED: 'Approved',
    WAITING_APPROVAL: 'In approval',
    NEEDS_CHANGES: 'Rejected',
    IN_PROGRESS: 'In progress',
    NOT_STARTED: 'Not started',
  };

  function exportApplicationsToExcel(targetRows: any[], filename: string) {
    if (!targetRows.length) return;
    const data = targetRows.map(r => {
      const stages: StageItem[] = Array.isArray(r.stages) ? r.stages : [];
      const stageLabel = (code: string, fallbackName: string) => {
        const found = stages.find(
          s => s.code === code || s.name.toLowerCase() === fallbackName.toLowerCase(),
        );
        return found ? STAGE_STATUS_EXPORT_LABEL[found.status] || found.status : 'Not started';
      };
      return {
        Application: r.application_number || r.fap_number || '',
        Company: r.company_name || '',
        Branch: resolveBranchName(master, r.branch_code) || '',
        'PIC Marketing': r.mkt_pic_name || (r.mkt_pic_id ? `User #${r.mkt_pic_id}` : ''),
        'Amount (IDR)': Number(r.financing_value || 0),
        FAP: stageLabel('FAP-STAGE', 'FAP'),
        'Pre-analysis': stageLabel('PRE-ANALYSIS', 'Pre-analysis'),
        ICLF: stageLabel('ICLF', 'ICLF'),
        Applied: formatDisplayDate(r.created_at || r.application_date),
        Updated: formatDisplayDate(r.updated_at || r.created_at || r.application_date),
      };
    });

    const worksheet = XLSX.utils.json_to_sheet(data);
    worksheet['!cols'] = [
      {wch: 18},
      {wch: 36},
      {wch: 10},
      {wch: 22},
      {wch: 18},
      {wch: 20},
      {wch: 20},
      {wch: 20},
      {wch: 14},
      {wch: 14},
    ];
    const workbook = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(workbook, worksheet, 'Applications');
    XLSX.writeFile(workbook, filename);
  }

  function exportSelectedExcel() {
    exportApplicationsToExcel(selectedRows, 'applications-selected.xlsx');
  }

  async function openChangePicModal() {
    setBulkFeedback(null);
    setPicSearch('');
    setSelectedNewPicId('');
    setChangePicOpen(true);
    setMktPicLoading(true);
    try {
      const list = await api('/applications/mkt-pics');
      if (Array.isArray(list)) {
        setMktPicOptions(list);
      }
    } catch {
      // Fallback to usersData.users if mkt-pics endpoint is restricted
      if (usersData.users.length) {
        setMktPicOptions(
          usersData.users.map(u => ({
            id: u.id,
            name: u.fullName || u.username,
            username: u.username,
          })),
        );
      }
    } finally {
      setMktPicLoading(false);
    }
  }

  async function handleConfirmChangePic() {
    if (!selectedNewPicId || !selectedIds.size) return;
    setBulkBusy(true);
    setBulkFeedback(null);
    try {
      const res = await api('/applications/bulk/change-pic', 'POST', {
        applicationIds: Array.from(selectedIds),
        mktPicId: Number(selectedNewPicId),
      });
      await reload();
      setChangePicOpen(false);
      setSelectedIds(new Set());
      setBulkFeedback({
        type: 'success',
        message: `Marketing PIC updated to ${res?.mktPicName || 'selected user'} for ${res?.updatedCount ?? selectedIds.size} application(s).`,
      });
    } catch (err: any) {
      setBulkFeedback({
        type: 'error',
        message: err?.message || 'Failed to update Marketing PIC.',
      });
    } finally {
      setBulkBusy(false);
    }
  }

  const toggleSelect = (id: string) => {
    setSelectedIds(prev => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  const handleSort = (field: 'company' | 'applied' | 'updated') => {
    if (sortField === field) {
      setSortOrder(prev => (prev === 'asc' ? 'desc' : 'asc'));
    } else {
      setSortField(field);
      setSortOrder(field === 'company' ? 'asc' : 'desc');
    }
  };

  function exportApplicationToExcel() {
    exportApplicationsToExcel(sorted, 'applications-export.xlsx');
  }

  useImperativeHandle(ref, () => ({
    exportApplicationToExcel,
  }));

  return (
    <>
    <section className="app-table-panel">
      {bulkFeedback && (
        <div className={`app-bulk-feedback app-bulk-feedback--${bulkFeedback.type}`}>
          <span>{bulkFeedback.message}</span>
          <button
            type="button"
            className="app-bulk-feedback-close"
            onClick={() => setBulkFeedback(null)}
            aria-label="Dismiss"
          >
            <X size={14} />
          </button>
        </div>
      )}

      {selectedIds.size > 0 ? (
        <div className="app-bulk-toolbar">
          <div className="app-bulk-left">
            <button
              type="button"
              className="app-bulk-check-btn"
              onClick={clearSelection}
              title="Clear selection"
              aria-label="Clear selection"
            >
              {allVisibleSelected && selectedIds.size >= sorted.length ? (
                <Check size={12} strokeWidth={3} />
              ) : (
                <Minus size={12} strokeWidth={3} />
              )}
            </button>
            <span className="app-bulk-count">{selectedIds.size} selected</span>
            <span className="app-bulk-divider" />
            {selectedIds.size < sorted.length ? (
              <button
                type="button"
                className="app-bulk-select-all-link"
                onClick={selectAllFiltered}
              >
                Select all {sorted.length} applications
              </button>
            ) : (
              <span className="app-bulk-all-selected-label">
                All {sorted.length} applications selected
              </span>
            )}
          </div>

          <div className="app-bulk-actions">
            <button
              type="button"
              className="app-bulk-btn"
              onClick={exportSelectedExcel}
            >
              <Download size={14} />
              <span>Export selected</span>
            </button>
            <button
              type="button"
              className="app-bulk-btn"
              onClick={openChangePicModal}
              disabled={bulkBusy}
            >
              <Users size={14} />
              <span>Change PIC</span>
            </button>
            <span className="app-bulk-divider" />
            <button
              type="button"
              className="app-bulk-btn app-bulk-btn--clear"
              onClick={clearSelection}
            >
              Clear selection
            </button>
          </div>
        </div>
      ) : (
      /* Table Toolbar */
      <div className="app-table-toolbar">
        {/* Search Name Input (First on the left, matching Image 2) */}
        <div className="app-table-search">
          <Search size={15} className="app-table-search-icon" />
          <input
            type="text"
            placeholder="Search company or FAP number..."
            value={search}
            onChange={e => setSearch(e.target.value)}
          />
          {search && (
            <button
              type="button"
              className="app-table-search-clear"
              onClick={() => setSearch('')}
              title="Clear search"
              aria-label="Clear search"
            >
              <X size={14} />
            </button>
          )}
        </div>

        {/* Branch Filter (Multi-select from database master branch) */}
        <div className="app-table-select-wrapper" ref={branchPopoverRef}>
            <button
              type="button"
              className={`app-table-filter-select ${selectedBranches.length > 0 ? 'is-active' : ''}`}
              onClick={openBranchPopover}
              style={{
                display: 'inline-flex',
                alignItems: 'center',
                gap: '6px',
                textAlign: 'left',
              }}
            >
              <span>{branchButtonLabel}</span>
            </button>

            {branchPopoverOpen && (
              <div className="app-branch-dropdown-popover">
                {/* Search branch */}
                <div className="app-branch-search">
                  <Search size={13} className="app-branch-search-icon" />
                  <input
                    type="text"
                    placeholder="Search branch..."
                    value={branchSearch}
                    onChange={e => setBranchSearch(e.target.value)}
                    autoFocus
                  />
                </div>

                {/* Header */}
                <div className="app-branch-popover-header">
                  <span className="app-branch-header-title">SELECT BRANCHES</span>
                  <button
                    type="button"
                    className="app-branch-header-select-all"
                    onClick={handleSelectAllBranches}
                  >
                    Select all
                  </button>
                </div>

                {/* List with checkboxes */}
                <div className="app-branch-list">
                  {displayedBranches.map(code => {
                    const isChecked = tempBranches.has(code);
                    return (
                      <div
                        key={code}
                        className={`app-branch-item ${isChecked ? 'checked' : ''}`}
                        onClick={() => toggleTempBranch(code)}
                      >
                        <input
                          type="checkbox"
                          className="app-table-checkbox"
                          checked={isChecked}
                          onChange={() => {}}
                          style={{margin: 0}}
                        />
                        <span>{resolveBranchName(master, code)}</span>
                      </div>
                    );
                  })}
                  {!displayedBranches.length && (
                    <div style={{fontSize: '11px', color: '#94a3b8', padding: '8px 0', textAlign: 'center'}}>
                      No branches found
                    </div>
                  )}
                </div>

                {/* Footer */}
                <div className="app-branch-popover-footer">
                  <span className="app-branch-count">
                    {tempBranches.size === 1 ? '1 branch selected' : `${tempBranches.size} branches selected`}
                  </span>
                  <div className="app-branch-actions">
                    <button
                      type="button"
                      className="app-branch-clear-btn"
                      onClick={handleClearBranches}
                    >
                      Clear
                    </button>
                    <button
                      type="button"
                      className="app-branch-apply-btn"
                      onClick={handleApplyBranches}
                    >
                      Apply
                    </button>
                  </div>
                </div>
              </div>
            )}
          </div>

          {/* Stage Filter (Stage segmented control + Status checkboxes) */}
          <div className="app-table-select-wrapper" ref={stagePopoverRef}>
            <button
              type="button"
              className={`app-table-filter-select ${selectedStage ? 'is-active' : ''}`}
              onClick={openStagePopover}
              style={{
                display: 'inline-flex',
                alignItems: 'center',
                gap: '6px',
                textAlign: 'left',
              }}
            >
              <span>{stageButtonLabel}</span>
            </button>

            {stagePopoverOpen && (
              <div className="app-stage-dropdown-popover">
                {/* Section 1: STAGE */}
                <div className="app-stage-popover-section">
                  <span className="app-stage-header-title">STAGE</span>
                  <div className="app-stage-segmented-control">
                    {visibleStageOptions.map(st => (
                      <button
                        key={st.key}
                        type="button"
                        className={`app-stage-segment-btn ${tempStage === st.key ? 'active' : ''}`}
                        onClick={() => handleSelectStage(st.key)}
                      >
                        {st.label}
                      </button>
                    ))}
                  </div>
                </div>

                {/* Section 2: STATUS */}
                <div className="app-stage-popover-section" style={{marginBottom: '8px'}}>
                  <div className="app-stage-status-header">
                    <span className="app-stage-header-title" style={{margin: 0}}>STATUS</span>
                    <button
                      type="button"
                      className="app-stage-select-all-btn"
                      onClick={handleSelectAllStatuses}
                    >
                      Select all
                    </button>
                  </div>

                  {/* Status List with Icons */}
                  <div className="app-stage-status-list">
                    {STATUS_OPTIONS.map(st => {
                      const isChecked = tempStatuses.has(st.key);
                      return (
                        <div
                          key={st.key}
                          className={`app-stage-status-item ${isChecked ? 'checked' : ''}`}
                          onClick={() => toggleTempStatus(st.key)}
                        >
                          <input
                            type="checkbox"
                            className="app-table-checkbox"
                            checked={isChecked}
                            onChange={() => {}}
                            style={{margin: 0}}
                          />
                          <span className="app-stage-status-icon">
                            {st.key === 'NOT_STARTED' && (
                              <Circle size={13} strokeWidth={1.8} strokeDasharray="2 2" color="#94a3b8" />
                            )}
                            {st.key === 'IN_PROGRESS' && (
                              <HalfCircleIcon size={13} strokeWidth={2} color="#2563eb" />
                            )}
                            {st.key === 'WAITING_APPROVAL' && (
                              <Clock size={13} strokeWidth={2.5} color="#d97706" />
                            )}
                            {st.key === 'NEEDS_CHANGES' && (
                              <CircleAlert size={13} fill="#dc2626" color="#ffffff" strokeWidth={2.5} />
                            )}
                            {st.key === 'APPROVED' && (
                              <CircleCheck size={13} fill="#16a34a" color="#ffffff" strokeWidth={2.5} />
                            )}
                          </span>
                          <span>{st.label}</span>
                        </div>
                      );
                    })}
                  </div>
                </div>

                {/* Footer */}
                <div className="app-stage-popover-footer">
                  <span className="app-stage-count">
                    {tempStatuses.size === 1
                      ? '1 status selected'
                      : `${tempStatuses.size} statuses selected`}
                  </span>
                  <div className="app-stage-actions">
                    <button
                      type="button"
                      className="app-stage-clear-btn"
                      onClick={handleClearStageFilter}
                    >
                      Clear
                    </button>
                    <button
                      type="button"
                      className="app-stage-apply-btn"
                      onClick={handleApplyStageFilter}
                    >
                      Apply
                    </button>
                  </div>
                </div>
              </div>
            )}
          </div>

          {/* User Filter (Department & User hierarchy) */}
          <div className="app-table-select-wrapper" ref={userPopoverRef}>
            <button
              type="button"
              className={`app-table-filter-select ${selectedUserIds.length > 0 ? 'is-active' : ''}`}
              onClick={openUserPopover}
              style={{
                display: 'inline-flex',
                alignItems: 'center',
                gap: '6px',
                textAlign: 'left',
              }}
            >
              <span>{userButtonLabel}</span>
            </button>

            {userPopoverOpen && (
              <div className="app-user-dropdown-popover">
                {/* Search */}
                <div className="app-user-search">
                  <Search size={13} className="app-user-search-icon" />
                  <input
                    type="text"
                    placeholder="Search user or team..."
                    value={userSearch}
                    onChange={e => setUserSearch(e.target.value)}
                    autoFocus
                  />
                </div>

                {/* Subheader */}
                <div className="app-user-popover-subheader">
                  <span className="app-user-header-title">TEAMS</span>
                  <span className="app-user-header-hint">PIC or current approver</span>
                </div>

                {/* Teams & Users Tree */}
                <div className="app-user-teams-tree">
                  {displayedTeams.map(team => {
                    const isExpanded = expandedTeams.has(team.code);
                    const teamUserIds = team.users.map(u => u.id);
                    const checkedCount = teamUserIds.filter(id => tempUserIds.has(id)).length;
                    const isAllChecked = teamUserIds.length > 0 && checkedCount === teamUserIds.length;
                    const isSomeChecked = checkedCount > 0 && checkedCount < teamUserIds.length;
                    const hasSubTeams = Boolean(team.subTeams && team.subTeams.length > 0);

                    return (
                      <div key={team.code} className="app-team-group">
                        <div
                          className="app-team-row"
                          onClick={() => toggleExpandTeam(team.code)}
                        >
                          <span
                            className="app-team-chevron"
                            onClick={e => {
                              e.stopPropagation();
                              toggleExpandTeam(team.code);
                            }}
                          >
                            {isExpanded ? <ChevronDown size={14} /> : <ChevronRight size={14} />}
                          </span>
                          <input
                            type="checkbox"
                            className="app-table-checkbox"
                            checked={isAllChecked}
                            ref={el => {
                              if (el) el.indeterminate = isSomeChecked;
                            }}
                            onChange={() => toggleTeamUsers(team.code)}
                            onClick={e => e.stopPropagation()}
                            style={{margin: 0}}
                          />
                          <span className={`app-team-badge app-team-badge--${team.badgeClass}`}>
                            {team.badgeCode || team.code}
                          </span>
                          <span className="app-team-name">{team.name}</span>
                        </div>

                        {/* Indented children */}
                        {isExpanded && (
                          hasSubTeams ? (
                            <div className="app-subteams-list">
                              {team.subTeams!.map(subTeam => {
                                const subKey = `${team.code}:${subTeam.code}`;
                                const isSubExpanded = expandedTeams.has(subKey);
                                const subUserIds = subTeam.users.map(u => u.id);
                                const subCheckedCount = subUserIds.filter(id => tempUserIds.has(id)).length;
                                const isAllSubChecked = subUserIds.length > 0 && subCheckedCount === subUserIds.length;
                                const isSomeSubChecked = subCheckedCount > 0 && subCheckedCount < subUserIds.length;

                                return (
                                  <div key={subTeam.code} className="app-subteam-group">
                                    <div
                                      className="app-subteam-row"
                                      onClick={() => toggleExpandTeam(subKey)}
                                    >
                                      <span
                                        className="app-team-chevron"
                                        onClick={e => {
                                          e.stopPropagation();
                                          toggleExpandTeam(subKey);
                                        }}
                                      >
                                        {isSubExpanded ? <ChevronDown size={13} /> : <ChevronRight size={13} />}
                                      </span>
                                      <input
                                        type="checkbox"
                                        className="app-table-checkbox"
                                        checked={isAllSubChecked}
                                        ref={el => {
                                          if (el) el.indeterminate = isSomeSubChecked;
                                        }}
                                        onChange={() => toggleSubTeamUsers(subTeam.users)}
                                        onClick={e => e.stopPropagation()}
                                        style={{margin: 0}}
                                      />
                                      <span className="app-team-badge app-team-badge--other">
                                        {subTeam.code}
                                      </span>
                                      <span className="app-subteam-name">{subTeam.name}</span>
                                    </div>

                                    {/* Indented users of child department */}
                                    {isSubExpanded && (
                                      <div className="app-user-children app-subuser-children">
                                        {subTeam.users.map(u => {
                                          const isChecked = tempUserIds.has(u.id);
                                          return (
                                            <div
                                              key={u.id}
                                              className={`app-user-item app-subuser-item ${isChecked ? 'checked' : ''}`}
                                              onClick={() => toggleTempUser(u.id)}
                                            >
                                              <div className="app-user-left">
                                                <input
                                                  type="checkbox"
                                                  className="app-table-checkbox"
                                                  checked={isChecked}
                                                  onChange={() => {}}
                                                  style={{margin: 0}}
                                                />
                                                <span className="app-user-avatar">{u.initials}</span>
                                                <span className="app-user-name">{u.name}</span>
                                              </div>
                                              <span className="app-user-tag">{u.roleTag}</span>
                                            </div>
                                          );
                                        })}
                                        {!subTeam.users.length && (
                                          <div style={{fontSize: '11px', color: '#94a3b8', padding: '4px 44px'}}>
                                            No users in this department
                                          </div>
                                        )}
                                      </div>
                                    )}
                                  </div>
                                );
                              })}
                            </div>
                          ) : (
                            <div className="app-user-children">
                              {team.users.map(u => {
                                const isChecked = tempUserIds.has(u.id);
                                return (
                                  <div
                                    key={u.id}
                                    className={`app-user-item ${isChecked ? 'checked' : ''}`}
                                    onClick={() => toggleTempUser(u.id)}
                                  >
                                    <div className="app-user-left">
                                      <input
                                        type="checkbox"
                                        className="app-table-checkbox"
                                        checked={isChecked}
                                        onChange={() => {}}
                                        style={{margin: 0}}
                                      />
                                      <span className="app-user-avatar">{u.initials}</span>
                                      <span className="app-user-name">{u.name}</span>
                                    </div>
                                    <span className="app-user-tag">{u.roleTag}</span>
                                  </div>
                                );
                              })}
                              {!team.users.length && (
                                <div style={{fontSize: '11px', color: '#94a3b8', padding: '4px 32px'}}>
                                  No users in this team
                                </div>
                              )}
                            </div>
                          )
                        )}
                      </div>
                    );
                  })}
                  {!displayedTeams.length && (
                    <div style={{fontSize: '11px', color: '#94a3b8', padding: '12px 0', textAlign: 'center'}}>
                      No users or teams found
                    </div>
                  )}
                </div>

                {/* Footer */}
                <div className="app-user-popover-footer">
                  <span className="app-user-count">
                    {tempUserIds.size === 1
                      ? '1 user selected'
                      : `${tempUserIds.size} users selected`}
                  </span>
                  <div className="app-user-actions">
                    <button
                      type="button"
                      className="app-user-clear-btn"
                      onClick={handleClearUserFilter}
                    >
                      Clear
                    </button>
                    <button
                      type="button"
                      className="app-user-apply-btn"
                      onClick={handleApplyUserFilter}
                    >
                      Apply
                    </button>
                  </div>
                </div>
              </div>
            )}
          </div>

          <DateRangeFilter
            from={dateFrom}
            to={dateTo}
            footerLabel="Application date"
            onChange={(from, to) => {
              setDateFrom(from);
              setDateTo(to);
            }}
          />

        {/* Clear all text link */}
        {hasActiveFilters && (
          <button
            type="button"
            className="app-table-clear-all"
            onClick={clearAllFilters}
          >
            Clear all
          </button>
        )}

        {compact && onViewAll && (
          <button
            type="button"
            className="text-link"
            onClick={onViewAll}
            style={{fontSize: '13px', marginLeft: 'auto'}}
          >
            View all
          </button>
        )}
      </div>
      )}

      {/* Table Content */}
      <div className="app-table-container">
        <table className="app-table">
          <thead>
            <tr>
              <th className="th-checkbox">
                <input
                  type="checkbox"
                  className="app-table-checkbox"
                  checked={allVisibleSelected}
                  ref={el => {
                    if (el) el.indeterminate = someSelected;
                  }}
                  onChange={toggleSelectAll}
                  aria-label="Select all rows"
                />
              </th>
              <th>APPLICATION</th>
              <th className="sortable" onClick={() => handleSort('company')}>
                <span style={{display: 'inline-flex', alignItems: 'center', gap: '4px'}}>
                  COMPANY <ArrowUpDown size={12} />
                </span>
              </th>
              <th>BRANCH</th>
              <th>PIC MARKETING</th>
              <th style={{textAlign: 'right'}}>AMOUNT (IDR)</th>
              <th className="th-stages" style={{textAlign: 'center'}}>STAGES</th>
              <th className="sortable" onClick={() => handleSort('applied')}>
                <span style={{display: 'inline-flex', alignItems: 'center', gap: '4px'}}>
                  APPLIED <ArrowUpDown size={12} />
                </span>
              </th>
              <th className="sortable" onClick={() => handleSort('updated')}>
                <span style={{display: 'inline-flex', alignItems: 'center', gap: '4px'}}>
                  UPDATED <ArrowUpDown size={12} />
                </span>
              </th>
            </tr>
          </thead>
          <tbody>
            {visible.map(r => {
              const isSelected = selectedIds.has(r.id);
              const isQuickViewActive = currentQuickViewApp?.id === r.id;
              const appNumber = r.application_number || r.fap_number || r.id;
              const picName = r.mkt_pic_name || (r.mkt_pic_id ? `User #${r.mkt_pic_id}` : '–');
              const picInitials = getInitials(r.mkt_pic_name, r.mkt_pic_id);

              const stages: StageItem[] = Array.isArray(r.stages) ? r.stages : [];

              return (
                <tr
                  key={r.id}
                  className={`app-table-row ${isQuickViewActive ? 'is-active-row' : ''} ${highlightId && r.id === highlightId ? 'na-row-created' : ''}`}
                  onClick={() => setQuickViewApp(r)}
                  style={isSelected ? {backgroundColor: '#f1f5f9'} : undefined}
                >
                  <td className="td-checkbox" onClick={e => e.stopPropagation()}>
                    <input
                      type="checkbox"
                      className="app-table-checkbox"
                      checked={isSelected}
                      onChange={() => toggleSelect(r.id)}
                      aria-label={`Select ${r.company_name || appNumber}`}
                    />
                  </td>
                  <td className="app-cell-application">{appNumber}</td>
                  <td className="app-cell-company">{r.company_name || '–'}</td>
                  <td>
                    <span className="app-cell-branch">{resolveBranchName(master, r.branch_code) || '–'}</span>
                  </td>
                  <td>
                    <div className="app-cell-pic">
                      <span className="app-cell-pic-avatar">{picInitials}</span>
                      <span className="app-cell-pic-name">{picName}</span>
                    </div>
                  </td>
                  <td className="app-cell-amount">{formatAmount(r.financing_value)}</td>
                  <td className="td-stages" style={{textAlign: 'center'}}>
                    <div className="app-cell-stages">
                      {stages.map(st => (
                        <StagePill
                          key={st.code}
                          stage={st}
                          row={r}
                          onOpen={(row, stageItem) => {
                            const targetTab = getStageTargetTab(stageItem);
                            open(row.application_number || row.id, targetTab);
                          }}
                        />
                      ))}
                    </div>
                  </td>
                  <td className="app-cell-date">{formatDisplayDate(r.created_at || r.application_date)}</td>
                  <td className="app-cell-date">
                    {formatDisplayDate(r.updated_at || r.created_at || r.application_date)}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>

        {!visible.length && (
          <div className="app-table-empty-state">
            <div className="app-table-empty-icon-wrap">
              <Search size={22} className="app-table-empty-search-icon" />
            </div>
            <h3 className="app-table-empty-title">
              {search.trim()
                ? `No applications match "${search.trim()}"`
                : 'No applications match the selected filters'}
            </h3>
            <p className="app-table-empty-desc">
              Check the spelling, or search by FAP number, company name or branch.
            </p>
            <div className="app-table-empty-actions">
              {search.trim() ? (
                <button
                  type="button"
                  className="app-table-empty-btn-primary"
                  onClick={() => setSearch('')}
                >
                  Clear search
                </button>
              ) : null}
              <button
                type="button"
                className="app-table-empty-btn-secondary"
                onClick={clearAllFilters}
              >
                Reset all filters
              </button>
            </div>
          </div>
        )}
      </div>

      {/* Table Footer */}
      <div className="app-table-footer">
        <div>
          Showing{' '}
          {sorted.length ? (
            <>
              {currentPage * pageSize + 1}–{Math.min((currentPage + 1) * pageSize, sorted.length)} of{' '}
              <strong style={{color: '#0f172a'}}>{sorted.length}</strong> applications
            </>
          ) : (
            '0 applications'
          )}
        </div>

        {/* Legend */}
        <div className="app-table-legend">
          <span className="app-table-legend-item">
            <CircleCheck size={13} fill="#16a34a" color="#ffffff" strokeWidth={2.5} />
            <span>Approved</span>
          </span>
          <span className="app-table-legend-item">
            <Clock size={13} strokeWidth={2.5} style={{color: '#d97706'}} />
            <span>In approval</span>
          </span>
          <span className="app-table-legend-item">
            <CircleAlert size={13} fill="#dc2626" color="#ffffff" strokeWidth={2.5} />
            <span>Rejected</span>
          </span>
          <span className="app-table-legend-item">
            <HalfCircleIcon size={13} strokeWidth={2} style={{color: '#2563eb'}} />
            <span>In progress</span>
          </span>
          <span className="app-table-legend-item">
            <Circle size={13} strokeWidth={1.8} strokeDasharray="2 2" style={{color: '#94a3b8'}} />
            <span>Not started</span>
          </span>
        </div>

        {/* Rows per page & Pagination */}
        <div className="app-table-pagination">
          <div className="app-table-rows-per-page">
            <span>Rows per page</span>
            <select
              className="app-table-rows-select"
              value={pageSize}
              onChange={e => {
                const nextSize = Number(e.target.value);
                setPageSize(nextSize);
                goToPage(0, nextSize);
              }}
            >
              {compact && <option value={5}>5</option>}
              <option value={10}>10</option>
              <option value={25}>25</option>
              <option value={50}>50</option>
              <option value={100}>100</option>
            </select>
          </div>

          <div className="app-table-page-nav">
            <button
              type="button"
              className="app-table-page-btn"
              disabled={currentPage === 0}
              onClick={() => goToPage(currentPage - 1)}
              aria-label="Previous page"
            >
              <ChevronLeft size={14} />
            </button>

            {Array.from({length: totalPages}, (_, i) => i)
              .filter(p => {
                if (totalPages <= 5) return true;
                if (p === 0 || p === totalPages - 1) return true;
                return Math.abs(p - currentPage) <= 1;
              })
              .map((p, idx, arr) => {
                const prev = arr[idx - 1];
                const showEllipsis = prev !== undefined && p - prev > 1;
                return (
                  <span key={p} style={{display: 'inline-flex', alignItems: 'center'}}>
                    {showEllipsis && <span style={{padding: '0 4px', color: '#94a3b8'}}>…</span>}
                    <button
                      type="button"
                      className={`app-table-page-btn ${p === currentPage ? 'active' : ''}`}
                      onClick={() => goToPage(p)}
                    >
                      {p + 1}
                    </button>
                  </span>
                );
              })}

            <button
              type="button"
              className="app-table-page-btn"
              disabled={currentPage >= totalPages - 1}
              onClick={() => goToPage(currentPage + 1)}
              aria-label="Next page"
            >
              <ChevronRight size={14} />
            </button>
          </div>
        </div>
      </div>

      {currentQuickViewApp && (
        <QuickViewPanel
          app={currentQuickViewApp}
          onClose={() => setQuickViewApp(null)}
          onOpen={open}
        />
      )}
    </section>

    {selectedIds.size > 0 && (
      <div className="app-bulk-notice">
        <HelpCircle size={14} />
        <span>Approve / reject is not available as a bulk action — credit decisions are reviewed one application at a time.</span>
      </div>
    )}

    {changePicOpen && (
      <Modal
        title={`Change Marketing PIC (${selectedIds.size} selected)`}
        onClose={() => !bulkBusy && setChangePicOpen(false)}
        className="app-bulk-modal"
      >
        <div className="app-bulk-modal-body">
          <p className="app-bulk-modal-desc">
            Select a new Marketing PIC for the {selectedIds.size} selected application{selectedIds.size > 1 ? 's' : ''}.
          </p>

          <div className="app-bulk-pic-search">
            <Search size={14} className="app-bulk-pic-search-icon" />
            <input
              type="text"
              placeholder="Search Marketing PIC..."
              value={picSearch}
              onChange={e => setPicSearch(e.target.value)}
              autoFocus
            />
          </div>

          <div className="app-bulk-pic-list">
            {mktPicLoading ? (
              <div className="app-bulk-pic-empty">Loading users...</div>
            ) : (
              mktPicOptions
                .filter(u => {
                  const q = picSearch.trim().toLowerCase();
                  if (!q) return true;
                  return (
                    u.name.toLowerCase().includes(q) ||
                    u.username.toLowerCase().includes(q)
                  );
                })
                .map(u => {
                  const active = selectedNewPicId === u.id;
                  return (
                    <button
                      key={u.id}
                      type="button"
                      className={`app-bulk-pic-option ${active ? 'is-selected' : ''}`}
                      onClick={() => setSelectedNewPicId(u.id)}
                    >
                      <span className="app-user-avatar">{getInitials(u.name, u.id)}</span>
                      <span className="app-bulk-pic-info">
                        <span className="app-bulk-pic-name">{u.name}</span>
                        <span className="app-bulk-pic-username">@{u.username}</span>
                      </span>
                      {active && <Check size={15} className="app-bulk-pic-check" />}
                    </button>
                  );
                })
            )}
            {!mktPicLoading && mktPicOptions.length === 0 && (
              <div className="app-bulk-pic-empty">No active users found.</div>
            )}
          </div>

          <div className="app-bulk-modal-footer">
            <button
              type="button"
              className="app-bulk-btn"
              onClick={() => setChangePicOpen(false)}
              disabled={bulkBusy}
            >
              Cancel
            </button>
            <button
              type="button"
              className="app-bulk-btn app-bulk-btn--primary"
              onClick={handleConfirmChangePic}
              disabled={!selectedNewPicId || bulkBusy}
            >
              {bulkBusy ? 'Updating...' : 'Update PIC'}
            </button>
          </div>
        </div>
      </Modal>
    )}
    </>
  );
});
