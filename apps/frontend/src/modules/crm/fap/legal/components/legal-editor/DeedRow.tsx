/** One deed row tailored to its workflow section (Drafts, Waiting, Active deeds, or History). */
import {ACTIVITY_EVENT} from '@/modules/crm/activity/lib/activity-store';
import {ApprovalSlot} from '@/modules/crm/applications/components/workspace/ApprovalSlot';
import {deedNoLabel} from '@/modules/crm/fap/legal/lib/deed-number';
import {deedExpiry} from '@/modules/crm/fap/legal/lib/deed-expiry';
import {DeedSubmitDialog} from '@/modules/crm/fap/legal/components/legal-editor/DeedSubmitDialog';
import type {LegalSectionKind} from '@/modules/crm/fap/legal/components/legal-editor/DeedTable';
import {useLegalEditorContext} from '@/modules/crm/fap/legal/components/legal-editor/LegalEditorContext';
import {
  getDeedApproversText,
  getDeedRejectionDetails,
  getDeedWaitingText,
  isDeedReopened,
} from '@/modules/crm/fap/legal/lib/deed-approver-labels';
import {useMandatoryRules, type MandatoryRule} from '@/shared/master-data';
import {fieldKeyOfCode} from '@liugong/shared';

/** Where the value of a rule's field is saved in the deed or stakeholder data. */
const ruleKey = (r: MandatoryRule) => fieldKeyOfCode(r.code);
import {api} from '@/shared/lib/api';
import {hasAuthority} from '@/shared/lib/auth';
import {date} from '@/shared/lib/format';
import {DEED_EDIT_AUTHORITY, DEED_SECTION, FORM_SECTION, deedApprovalStatus, deedIdentityFileGaps, deedMandatoryGaps} from '@liugong/shared';
import {MoreHorizontal, Trash2} from 'lucide-react';
import {useState} from 'react';

function fmtSentAt(raw: any): string {
  if (!raw) return '';
  const dt = new Date(raw);
  if (Number.isNaN(dt.getTime())) return '';
  return dt.toLocaleString('en-GB', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
    timeZone: 'Asia/Bangkok',
  });
}

export function DeedRow({deed: x, section}: {deed: any; section: LegalSectionKind}) {
  const {
    user,
    application,
    value,
    onChange,
    onOpenApproval,
    onApplicationUpdated,
    notify,
    selectedId,
    locked,
    rowsFor,
    getDeedCategoryIds,
    remarkCategories,
    setViewRemarkDeed,
    setEditing,
    setDeleting,
    actionMenu,
    setActionMenu,
    primaryEstablishmentDeed,
    activeAmendmentDeed,
    replacedByMap,
    autoSaveError,
  } = useLegalEditorContext();

  const [submitBusy, setSubmitBusy] = useState(false);
  const [slotError, setSlotError] = useState('');
  // the question before a draft is sent: holds what to run when the answer is yes
  const [submitAsk, setSubmitAsk] = useState<{send: () => void} | null>(null);
  const mandatoryRules = useMandatoryRules();

  const rowLocked = locked(x);
  // a deed that only exists in the FAP form and was never stored, while the stage is submitted: nothing can be done with it
  const unsavedClosed = String(x.id).startsWith('system-') && !!application?.fapFormLocked;
  const status = deedApprovalStatus(x);
  const reopened = isDeedReopened(application, x);
  const rejectDetails = getDeedRejectionDetails(application, x);
  const isRejectedOrReopened = status === 'REJECTED' || reopened;

  const statusInfo =
    x.approval?.submittedOnly && !reopened
      ? {tone: 'approved', label: 'Submitted'}
      : reopened
        ? {tone: 'rejected', label: 'Rejected'}
        : status === 'APPROVED'
          ? {tone: 'approved', label: 'Approved'}
          : status === 'IN_APPROVAL'
            ? {tone: 'waiting', label: getDeedWaitingText(application, x)}
            : status === 'REJECTED'
              ? {tone: 'rejected', label: 'Rejected'}
              : {tone: 'draft', label: 'Draft'};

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
    if (unsavedClosed) return;
    if (hasStoredDeed) {
      onOpenApproval(x.id);
    } else {
      setEditing({...structuredClone(x), stakeholders: stakeholdersList, initialStep: 1});
    }
  };

  const titleLabel = x.type === 'establishment' ? 'Establishment deed' : 'Amendment deed';
  const numberText = x.deedNumber ? deedNoLabel(x.deedNumber) : 'Number not filled';
  const replacedByNumber = replacedByMap?.[x.id];

  let sublineText = numberText;
  let hasSublineTag = false;
  if (section === 'active') {
    if (x.id === activeAmendmentDeed?.id) {
      sublineText = `${numberText}, Current`;
      hasSublineTag = true;
    } else if (x.id === primaryEstablishmentDeed?.id) {
      sublineText = `${numberText}, Primary`;
      hasSublineTag = true;
    }
  } else if (section === 'history') {
    sublineText = replacedByNumber ? `${numberText}, Replaced by ${deedNoLabel(replacedByNumber)}` : `${numberText}, Historical`;
    hasSublineTag = true;
  } else if (x.type === 'establishment' && !primaryEstablishmentDeed) {
    sublineText = `${numberText}, Primary`;
    hasSublineTag = true;
  } else if (x.source === 'Sistem') {
    sublineText = `${numberText}, System data`;
  }

  const rawIds = getDeedCategoryIds(x);
  const sentAtText = section === 'waiting' ? fmtSentAt(x.approval?.submittedAt || x.updatedAt) : '';

  const handleDirectSubmit = async () => {
    if (!application?.id || submitBusy) return;
    setSubmitBusy(true);
    try {
      const updated = await api(`/applications/${application.id}/deeds/${x.id}/approval`, 'POST', {
        action: 'SUBMIT',
        revision: x.approval?.revision || 1,
      });
      // the rows are drawn from the draft: without this the deed keeps reading Draft (and its old revision) until a reload
      if (updated?.legal) onChange(updated.legal);
      onApplicationUpdated?.(updated);
      window.dispatchEvent(new CustomEvent(ACTIVITY_EVENT));
    } catch (err: any) {
      notify?.(err?.message || 'Could not submit deed', 'error');
    } finally {
      setSubmitBusy(false);
    }
  };

  const menuButton = (
    <button
      type="button"
      className="legal-kebab-btn"
      aria-label={`Deed action ${x.deedNumber || 'no number'}`}
      aria-haspopup="menu"
      aria-expanded={actionMenu?.id === x.id}
      onClick={e => {
        e.stopPropagation();
        const rect = e.currentTarget.getBoundingClientRect();
        setActionMenu({
          id: x.id,
          left: Math.max(8, Math.min(rect.right - 208, window.innerWidth - 216)),
          top: Math.min(rect.bottom + 6, window.innerHeight - 190),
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
        <span className={`legal-deed-sub${hasSublineTag ? ' is-tag' : ''}`}>{sublineText}</span>
        {section === 'drafts' && rejectDetails && (rejectDetails.remarks || rejectDetails.isReopened) && (
          <small className="text-red legal-rejection-note">
            {rejectDetails.isReopened ? rejectDetails.headline : rejectDetails.byLabel}
            {rejectDetails.remarks && <>: &ldquo;{rejectDetails.remarks}&rdquo;</>}
          </small>
        )}
      </td>
      <td data-label="Date">
        <span className="legal-cell-main">{date(x.deedDate)}</span>
        {deedExpiry(x).date && (
          <span className={`legal-deed-sub legal-deed-expiry${deedExpiry(x).expired ? ' is-expired' : ''}`}>
            {deedExpiry(x).expired ? 'Expired' : 'Expires'} {date(deedExpiry(x).date)}
          </span>
        )}
      </td>
      {section === 'drafts' && (
        <td data-label="Ministerial Decree">
          <span className="legal-cell-main">{x.ministerialDecreeNumber || '—'}</span>
          {x.ministerialDecreeDate && (
            <span className="legal-deed-sub">{date(x.ministerialDecreeDate)}</span>
          )}
        </td>
      )}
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
          {section === 'drafts' && (
            <button
              type="button"
              className="legal-count-link legal-stakeholder-mini"
              onClick={e => {
                e.stopPropagation();
                onChange({...value, selectedDeedId: x.id});
                if (!rowLocked) {
                  setEditing({...structuredClone(x), stakeholders: stakeholdersList, initialStep: 2});
                } else {
                  openView();
                }
              }}
              title={rowLocked ? 'View stakeholders & ownership' : 'Manage stakeholders & ownership'}
            >
              {stakeholdersList.length} stakeholder(s), {shareLabel}
            </button>
          )}
          {section === 'waiting' && sentAtText && (
            <span className="legal-deed-sub">Sent {sentAtText}</span>
          )}
        </div>
        {slotError && (
          <div
            role="alert"
            style={{
              color: '#dc2626',
              fontSize: '11px',
              fontWeight: 600,
              lineHeight: 1.35,
              marginTop: 6,
              textAlign: 'right',
              whiteSpace: 'normal',
              wordBreak: 'break-word',
              maxWidth: 230,
              marginLeft: 'auto',
            }}
          >
            {slotError}
          </div>
        )}
      </td>
      <td className="legal-row-action" onClick={e => e.stopPropagation()}>
        <div className="legal-row-buttons">
          {section === 'drafts' && isRejectedOrReopened && (
            <>
              {!rowLocked ? (
                <>
                  <button
                    type="button"
                    className="r1-btn-amber sm legal-revise-btn"
                    onClick={() =>
                      setEditing({
                        ...structuredClone(x),
                        stakeholders: stakeholdersList,
                        initialStep: 1,
                        fixAndSend: true,
                      })
                    }
                  >
                    Revise deed
                  </button>
                  {masterApproves && !String(x.id).startsWith('system-') && (
                    <ApprovalSlot
                      scope="SECTION"
                      code={DEED_SECTION}
                      subjectId={x.id}
                      hideStatusPill
                      submitLabel="Submit again"
                      onOpenApproval={() => onOpenApproval(x.id)}
                      confirmSubmit={send => setSubmitAsk({send})}
                      onError={setSlotError}
                    />
                  )}
                  {!masterApproves && hasAuthority(user, DEED_EDIT_AUTHORITY) && (
                    <button
                      type="button"
                      className="r1-btn-navy sm legal-direct-submit-btn"
                      disabled={submitBusy || String(x.id).startsWith('system-')}
                      onClick={() => setSubmitAsk({send: handleDirectSubmit})}
                    >
                      {submitBusy ? 'Submitting...' : 'Submit again'}
                    </button>
                  )}
                </>
              ) : (
                <button
                  type="button"
                  className="r1-btn-outline sm legal-view-btn"
                  onClick={() => openView()}
                >
                  View
                </button>
              )}
              {!rowLocked && !reopened && (
                <button
                  type="button"
                  className="legal-trash-icon-btn"
                  aria-label={`Delete ${titleLabel} ${x.deedNumber || ''}`.trim()}
                  title="Delete deed"
                  onClick={() => setDeleting(x)}
                >
                  <Trash2 size={15} />
                </button>
              )}
            </>
          )}
          {section === 'drafts' && !isRejectedOrReopened && (
            <>
              {!rowLocked && masterApproves && String(x.id).startsWith('system-') && (
                <>
                  <span className="legal-deed-sub text-red" style={{display: 'inline-block', maxWidth: 300, whiteSpace: 'normal', textAlign: 'right'}} title="This deed comes from the FAP form and is not stored yet, so it cannot be sent for approval.">
                    Needs an edit to be saved: {autoSaveError || (application?.fapFormLocked ? 'the FAP stage was submitted before this deed was stored' : 'enter the deed number and date')}
                  </span>
                  {!application?.fapFormLocked && (
                    <button
                      type="button"
                      className="r1-btn-navy sm"
                      onClick={() => setEditing({...structuredClone(x), stakeholders: stakeholdersList, initialStep: 1})}
                    >
                      Fix
                    </button>
                  )}
                </>
              )}
              {!rowLocked && masterApproves && !String(x.id).startsWith('system-') && (
                <ApprovalSlot
                  scope="SECTION"
                  code={DEED_SECTION}
                  subjectId={x.id}
                  hideStatusPill
                  onOpenApproval={() => onOpenApproval(x.id)}
                  confirmSubmit={send => setSubmitAsk({send})}
                  onError={setSlotError}
                />
              )}
              {!rowLocked && !masterApproves && hasAuthority(user, DEED_EDIT_AUTHORITY) && (
                <button
                  type="button"
                  className="r1-btn-navy sm"
                  disabled={submitBusy || String(x.id).startsWith('system-')}
                  onClick={() => setSubmitAsk({send: handleDirectSubmit})}
                >
                  {submitBusy ? 'Submitting...' : 'Submit'}
                </button>
              )}
              {unsavedClosed ? null : rowLocked ? (
                <button
                  type="button"
                  className="r1-btn-outline sm legal-view-btn"
                  onClick={() => openView()}
                >
                  View
                </button>
              ) : (
                menuButton
              )}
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
                  onError={setSlotError}
                />
              )}
              {!decidesHere && (
                <button
                  type="button"
                  className="r1-btn-outline sm legal-view-btn"
                  onClick={() => openView()}
                >
                  View
                </button>
              )}
            </>
          )}
          {(section === 'active' || section === 'history') && (
            <button
              type="button"
              className="r1-btn-outline sm legal-view-btn"
              onClick={() => openView()}
            >
              View
            </button>
          )}
          {submitAsk && (() => {
            const rulesFor = (code: string) =>
              mandatoryRules.filter(r => r.sectionCode === code && r.mandatory && r.enforceable);
            const labelMap = (items: typeof mandatoryRules) =>
              Object.fromEntries(items.filter(r => r.label).map(r => [ruleKey(r), r.label]));
            const deedRules = rulesFor(DEED_SECTION);
            const stakeholderRules = rulesFor(FORM_SECTION.FAP_STAKEHOLDERS);
            const mandatoryGaps = deedMandatoryGaps(
              {...x, stakeholders: stakeholdersList},
              {
                deedMandatoryKeys: deedRules.map(ruleKey),
                stakeholderMandatoryKeys: stakeholderRules.map(ruleKey),
                deedLabels: labelMap(deedRules),
                stakeholderLabels: labelMap(stakeholderRules),
              },
            );
            return (
              <DeedSubmitDialog
                deedTitle={`${titleLabel} ${numberText}`}
                deedType={x.type}
                holders={stakeholdersList.filter((r: any) => Number(r.sharePercentage || 0) > 0).length}
                totalShare={totalShare}
                reviewers={masterApproves ? getDeedApproversText(application) : null}
                mandatoryGaps={mandatoryGaps}
                identityGaps={deedIdentityFileGaps({...x, stakeholders: stakeholdersList})}
                busy={submitBusy}
                onSend={() => {
                  const {send} = submitAsk;
                  setSubmitAsk(null);
                  send();
                }}
                onManage={step => {
                  setSubmitAsk(null);
                  setEditing({...structuredClone(x), stakeholders: stakeholdersList, initialStep: step});
                }}
                onClose={() => setSubmitAsk(null)}
              />
            );
          })()}
        </div>
        {slotError && (
          <div
            role="alert"
            style={{
              color: '#dc2626',
              fontSize: '11px',
              fontWeight: 600,
              lineHeight: 1.35,
              marginTop: 6,
              textAlign: 'right',
              whiteSpace: 'normal',
              wordBreak: 'break-word',
              maxWidth: 230,
              marginLeft: 'auto',
            }}
          >
            {slotError}
          </div>
        )}
      </td>
    </tr>
  );
}
