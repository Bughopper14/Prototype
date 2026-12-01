/** One deed row tailored to its workflow section (Drafts, Waiting, Active deeds, or History). */
import {ApprovalSlot} from '@/features/applications/components/workspace/ApprovalSlot';
import type {LegalSectionKind} from '@/features/legal/components/legal-editor/DeedTable';
import {useLegalEditorContext} from '@/features/legal/components/legal-editor/LegalEditorContext';
import {checkIsAdmin, hasAuthority} from '@/shared/lib/auth';
import {date} from '@/shared/lib/format';
import {DEED_EDIT_AUTHORITY, DEED_SECTION, deedApprovalStatus} from '@liugong/shared';
import {MoreHorizontal} from 'lucide-react';

const STATUS_DISPLAY: Record<string, {tone: string; label: string}> = {
  APPROVED: {tone: 'approved', label: 'Approved'},
  IN_APPROVAL: {tone: 'waiting', label: 'Waiting for review'},
  REJECTED: {tone: 'rejected', label: 'Rejected'},
  NOT_STARTED: {tone: 'draft', label: 'Draft'},
};

export function DeedRow({deed: x, section}: {deed: any; section: LegalSectionKind}) {
  const {
    user,
    application,
    value,
    onChange,
    onOpenApproval,
    selectedId,
    locked,
    rowsFor,
    getDeedCategoryIds,
    remarkCategories,
    setViewRemarkDeed,
    setStakeholderList,
    setEditing,
    actionMenu,
    setActionMenu,
    primaryEstablishmentDeed,
    activeAmendmentDeed,
    replacedByMap,
  } = useLegalEditorContext();

  const rowLocked = locked(x);
  const status = deedApprovalStatus(x);
  const statusInfo = STATUS_DISPLAY[status] || STATUS_DISPLAY.NOT_STARTED;
  const stakeholdersList = rowsFor(x);
  const totalShare = stakeholdersList.reduce((sum, r) => sum + Number(r.sharePercentage || 0), 0);
  const shareLabel = `${Math.round(totalShare * 100) / 100}%`;

  const masterApproves = ((application?.approvalPlaces || []) as any[]).some(
    p => p.scope === 'SECTION' && p.sectionCode === DEED_SECTION,
  );
  const decidesHere =
    masterApproves &&
    ((application?.approval?.current || []) as any[]).some(
      c =>
        c.scope === 'SECTION' &&
        c.sectionCode === DEED_SECTION &&
        c.subjectId === x.id &&
        (c.steps || []).some((s: any) => s.canAct),
    );
  const hasStoredDeed = Boolean(application?.legal?.deeds?.some((d: any) => d.id === x.id));
  const openView = () => {
    if (hasStoredDeed) {
      onOpenApproval(x.id);
    } else {
      setEditing({...structuredClone(x), stakeholders: stakeholdersList});
    }
  };

  const titleLabel = x.type === 'establishment' ? 'Establishment deed' : 'Amendment deed';
  const numberText = x.deedNumber ? `No. ${x.deedNumber}` : 'Number not filled';
  const replacedByNumber = replacedByMap?.[x.id];

  let sublineText = numberText;
  if (section === 'active') {
    if (x.id === activeAmendmentDeed?.id) sublineText = `${numberText} · Current`;
    else if (x.id === primaryEstablishmentDeed?.id) sublineText = `${numberText} · Primary`;
  } else if (section === 'history') {
    sublineText = replacedByNumber ? `${numberText} · Replaced by No. ${replacedByNumber}` : `${numberText} · Historical`;
  } else if (x.source === 'Sistem') {
    sublineText = `${numberText} · System data`;
  }

  const rawIds = getDeedCategoryIds(x);
  const canEditStakeholders = section === 'drafts' || section === 'waiting';

  const menuButton = (
    <button
      type="button"
      className="button small legal-kebab"
      aria-label={`Deed action ${x.deedNumber || 'no number'}`}
      aria-haspopup="menu"
      aria-expanded={actionMenu?.id === x.id}
      onClick={e => {
        e.stopPropagation();
        const rect = e.currentTarget.getBoundingClientRect();
        setActionMenu({
          id: x.id,
          left: Math.max(8, Math.min(rect.right - 180, window.innerWidth - 188)),
          top: Math.min(rect.bottom + 5, window.innerHeight - 110),
        });
      }}
    >
      <MoreHorizontal size={16} />
    </button>
  );

  return (
    <tr
      className={`${selectedId === x.id ? 'selected ' : ''}legal-clickable-row`}
      tabIndex={0}
      aria-selected={selectedId === x.id}
      onClick={() => openView()}
      onKeyDown={e => {
        if (e.key === 'Enter' || e.key === ' ') {
          e.preventDefault();
          openView();
        }
      }}
    >
      <td data-label="Deed">
        <strong className="legal-deed-title">{titleLabel}</strong>
        <span className="legal-deed-sub">{sublineText}</span>
        {status === 'REJECTED' && x.approval?.remarks && (
          <small className="text-red legal-rejection-note">{x.approval.remarks}</small>
        )}
      </td>
      <td data-label="Date">
        <span className="legal-cell-main">{date(x.deedDate)}</span>
      </td>
      <td data-label="Ministerial Decree">
        <span className="legal-cell-main">{x.ministerialDecreeNumber || '—'}</span>
        {x.ministerialDecreeDate && (
          <span className="legal-deed-sub">{date(x.ministerialDecreeDate)}</span>
        )}
      </td>
      <td data-label="What changed">
        {rawIds.length > 0 ? (
          <div className="legal-categories-wrap">
            {rawIds.map((id: string) => {
              const cat = remarkCategories.find(c => c.id === id || c.name === id);
              const name = cat?.name || id;
              return (
                <button
                  key={id}
                  type="button"
                  className="legal-category-badge clickable"
                  onClick={e => {
                    e.stopPropagation();
                    setViewRemarkDeed({deed: x, activeCatId: id});
                  }}
                  title={`Click to view ${name} details`}
                >
                  {name}
                </button>
              );
            })}
          </div>
        ) : x.type === 'establishment' ? (
          <div className="legal-categories-wrap">
            <span className="legal-category-badge">Pendirian akta</span>
          </div>
        ) : (
          <span className="legal-cell-main muted">—</span>
        )}
      </td>
      <td data-label="Status">
        <div className="legal-status-cell">
          <span className={`legal-status-pill ${statusInfo.tone}`}>
            <i aria-hidden="true" />
            {statusInfo.label}
          </span>
          {canEditStakeholders && (
            <button
              type="button"
              className="legal-count-link legal-stakeholder-mini"
              onClick={e => {
                e.stopPropagation();
                onChange({...value, selectedDeedId: x.id});
                setStakeholderList(x.id);
              }}
              title={rowLocked ? 'View stakeholders & ownership' : 'Manage stakeholders & ownership'}
            >
              {stakeholdersList.length} stakeholder(s) · {shareLabel}
            </button>
          )}
        </div>
      </td>
      <td className="legal-row-action">
        <div className="legal-row-buttons">
          {section === 'drafts' && (
            <>
              {!rowLocked && masterApproves && (
                <ApprovalSlot
                  scope="SECTION"
                  code={DEED_SECTION}
                  subjectId={x.id}
                  hideStatusPill
                  onOpenApproval={() => onOpenApproval(x.id)}
                />
              )}
              {!rowLocked && !masterApproves && hasAuthority(user, DEED_EDIT_AUTHORITY) && (
                <button
                  type="button"
                  className="button primary small"
                  onClick={e => {
                    e.stopPropagation();
                    openView();
                  }}
                >
                  {status === 'REJECTED' ? 'Resubmit' : 'Submit'}
                </button>
              )}
              <button
                type="button"
                className="button small legal-view-btn"
                onClick={e => {
                  e.stopPropagation();
                  openView();
                }}
              >
                View
              </button>
              {!rowLocked && menuButton}
            </>
          )}
          {section === 'waiting' && (
            <>
              {masterApproves && (
                <ApprovalSlot
                  scope="SECTION"
                  code={DEED_SECTION}
                  subjectId={x.id}
                  hideStatusPill
                  onOpenApproval={() => onOpenApproval(x.id)}
                />
              )}
              {!decidesHere && (
                <button
                  type="button"
                  className={`button small ${!masterApproves && checkIsAdmin(user) ? 'primary' : 'legal-view-btn'}`}
                  onClick={e => {
                    e.stopPropagation();
                    openView();
                  }}
                >
                  {!masterApproves && checkIsAdmin(user) ? 'Review' : 'View'}
                </button>
              )}
            </>
          )}
          {(section === 'active' || section === 'history') && (
            <button
              type="button"
              className="button small legal-view-btn"
              onClick={e => {
                e.stopPropagation();
                openView();
              }}
            >
              View
            </button>
          )}
        </div>
      </td>
    </tr>
  );
}
