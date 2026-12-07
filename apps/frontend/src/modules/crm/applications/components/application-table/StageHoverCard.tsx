import {useEffect, useLayoutEffect, useMemo, useRef, useState} from 'react';
import {createPortal} from 'react-dom';
import {ArrowRight, Check, Circle, CircleAlert, CircleCheck, Clock, HelpCircle, X} from 'lucide-react';
import {STATUS_OPTIONS, type StageItem} from './stage-model';
import {formatDisplayDate} from './table-helpers';

export function HalfCircleIcon({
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

export function StageHoverCard({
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
      status:
        d.isMandatory === false || d.status === 'Optional'
          ? d.isUploaded || d.status === 'Approved'
            ? d.status
            : 'Optional'
          : d.status === 'Uploaded' || d.status === 'Submitted' || d.status === 'Not uploaded'
            ? 'Approved'
            : d.status,
      isUploaded: d.isUploaded ?? (d.isMandatory !== false && d.status !== 'Optional'),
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
              const statusText =
                doc.status ||
                (doc.isUploaded ? 'Uploaded' : doc.isMandatory === false ? 'Optional' : 'Not uploaded');
              const isApprovedDoc = statusText === 'Approved';
              const isReviewDoc = statusText === 'In approval';
              const isReadyDoc = statusText === 'Ready to submit';
              const isRejected = statusText === 'Rejected';
              const isUploadedDoc = statusText === 'Uploaded' || statusText === 'Submitted';
              const isOpt = statusText === 'Optional' || (!doc.isUploaded && doc.isMandatory === false && !isRejected);
              const toneClass =
                isApprovedDoc || isUploadedDoc
                  ? 'is-uploaded'
                  : isReviewDoc
                    ? 'is-review'
                    : isReadyDoc
                      ? 'is-ready'
                      : isRejected
                        ? 'is-rejected'
                        : isOpt
                          ? 'is-optional'
                          : 'is-missing';
              return (
                <div key={doc.code || doc.name} className="app-stage-hover-doc-item">
                  <div className="app-stage-hover-doc-name-wrap">
                    {isApprovedDoc || isUploadedDoc ? (
                      <span className="app-stage-hover-doc-circle is-uploaded">
                        <Check size={8} strokeWidth={3.5} color="#ffffff" />
                      </span>
                    ) : isReviewDoc ? (
                      <span className="app-stage-hover-doc-circle is-review">
                        <Clock size={8} strokeWidth={2.75} color="#ffffff" />
                      </span>
                    ) : isReadyDoc ? (
                      <span className="app-stage-hover-doc-circle is-ready">
                        <Check size={8} strokeWidth={3.5} color="#ffffff" />
                      </span>
                    ) : isRejected ? (
                      <span className="app-stage-hover-doc-circle is-rejected">
                        <X size={8} strokeWidth={3.5} color="#ffffff" />
                      </span>
                    ) : (
                      <span className="app-stage-hover-doc-circle is-missing" />
                    )}
                    <span className="app-stage-hover-doc-name" title={doc.name}>
                      {doc.name}
                    </span>
                  </div>
                  <span className={`app-stage-hover-doc-status ${toneClass}`}>
                    {statusText}
                  </span>
                </div>
              );
            })
          ) : (
            <div className="app-stage-hover-doc-empty">
              No documents in checklist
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

export function StagePill({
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
