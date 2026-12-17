/** Legal tab: deeds, stakeholders, KTP OCR and deed approval. */
import {deedNames} from '@/modules/crm/fap/legal/components/DeedViews';
import {getDeedApproversText, getDeedRejectionDetails} from '@/modules/crm/fap/legal/lib/deed-approver-labels';
import {safeHtml} from '@/shared/lib/sanitize-html';
import {date} from '@/shared/lib/format';
import {Modal} from '@/shared/ui/Modal';
import {SafeHtml} from '@/shared/ui/SafeHtml';
import {useUnmetRowRules} from '@/shared/master-data';
import {FORM_SECTION, conditionValueLabel, type AttachedRule} from '@liugong/shared';
import {Trash2, X} from 'lucide-react';

import {DeedActionMenu} from '@/modules/crm/fap/legal/components/legal-editor/DeedActionMenu';
import {DeedTable} from '@/modules/crm/fap/legal/components/legal-editor/DeedTable';
import {DeedEditorModal} from '@/modules/crm/fap/legal/components/legal-editor/DeedEditorModal';
import {LegalEditorContext} from '@/modules/crm/fap/legal/components/legal-editor/LegalEditorContext';
import {useLegalEditor, type LegalEditorProps} from '@/modules/crm/fap/legal/hooks/useLegalEditor';
import {deedNoLabel} from '@/modules/crm/fap/legal/lib/deed-number';

/** What an "at least N rows" rule of the deeds asks for, e.g. "Add at least 1 establishment deed to submit the FAP Stage". */
function deedRuleText(r: AttachedRule): string {
  const kind = r.conditionFieldCode ? conditionValueLabel(r.conditionFieldCode, r.conditionValue).toLowerCase() : 'legal';
  return `Add at least ${r.value} ${kind} ${Number(r.value) === 1 ? 'deed' : 'deeds'} to submit the FAP Stage`;
}

export function LegalEditor(props: LegalEditorProps) {
  const state = useLegalEditor(props);
  const {
    application,
    deleting,
    setDeleting,
    viewRemarkDeed,
    setViewRemarkDeed,
    remarkCategories,
    getDeedCategoryIds,
    deeds,
    rowsFor,
    removeDeed,
    latestAmendmentDeed,
    draftDeeds,
    waitingDeeds,
    activeDeeds,
    historicalDeeds,
  } = state;

  const approversText = getDeedApproversText(application);
  const isApprovedReadOnly = Boolean(application?.fapStageApproved || application?.status === 'APPROVED');
  // the deeds the business rules (Master Data) still ask for; nothing can be added once the stage is submitted
  const unmetDeedRules = useUnmetRowRules(FORM_SECTION.FAP_DEEDS, deeds);
  const missingDeedRules = isApprovedReadOnly || application?.fapFormLocked ? [] : unmetDeedRules;

  const allSections = [
    {
      section: 'drafts' as const,
      title: 'Drafts',
      subtitle: approversText
        ? `Saved, not sent to ${approversText} yet, or returned for changes.`
        : 'Saved, not submitted yet, or returned for changes.',
      emptyLabel: 'No drafts',
      list: draftDeeds,
      visible: !isApprovedReadOnly || draftDeeds.length > 0,
    },
    {
      section: 'waiting' as const,
      title: 'Waiting for review',
      subtitle: approversText
        ? `Sent to ${approversText}. Read-only until decided.`
        : 'Sent for review. Read-only until decided.',
      emptyLabel: 'Nothing waiting',
      list: waitingDeeds,
      visible: (!isApprovedReadOnly && Boolean(approversText)) || waitingDeeds.length > 0,
    },
    {
      section: 'active' as const,
      title: 'Active deeds',
      subtitle: "The establishment deed and the latest amendment - the company's legal reference today.",
      emptyLabel: 'No approved deed yet',
      list: activeDeeds,
      visible: true,
    },
    {
      section: 'history' as const,
      title: 'History',
      subtitle: 'Older amendments that were replaced. Kept for reference - read-only.',
      emptyLabel: 'No replaced deeds yet',
      list: historicalDeeds,
      visible: true,
    },
  ];
  const sections = allSections.filter(s => s.visible);

  return (
    <LegalEditorContext.Provider value={state}>
      <>
        <div className="legal-sections-stack">
          {missingDeedRules.length > 0 && (
            <div className="legal-empty-callout" role="note">
              {missingDeedRules.map(r => (
                <strong key={`${r.formFieldCode}-${r.code}`}>{deedRuleText(r)}</strong>
              ))}
              <p>Ownership and board are filled in from the deed.</p>
            </div>
          )}
          {sections.map(cfg => (
            <DeedTable
              key={cfg.section}
              section={cfg.section}
              title={cfg.title}
              subtitle={cfg.subtitle}
              emptyLabel={cfg.emptyLabel}
              list={cfg.list}
            />
          ))}
        </div>

        <DeedActionMenu />
        <DeedEditorModal />
        {deleting &&
          (() => {
            const delTypeLabel = deleting.type === 'amendment' ? 'amendment deed' : 'establishment deed';
            const delTitle = `Delete ${delTypeLabel}${deleting.deedNumber ? ` ${deedNoLabel(deleting.deedNumber)}` : ''}?`;
            const companyLabel =
              application?.customer?.companyName || application?.companyName || 'Application';
            const rejectInfo = getDeedRejectionDetails(application, deleting);
            const stateSuffix = rejectInfo
              ? rejectInfo.isReopened
                ? `rejected (${rejectInfo.headline})`
                : `rejected by ${rejectInfo.byLabel}`
              : 'draft';
            const delPeopleCount = rowsFor(deleting).length;
            return (
              <Modal title={delTitle} onClose={() => setDeleting(null)} hideHeader className="deed-confirm-modal">
                  <header className="deed-confirm-head">
                    <div>
                      <h3>{delTitle}</h3>
                      <p className="deed-confirm-sub">
                        {companyLabel}, {stateSuffix}
                      </p>
                    </div>
                    <button
                      type="button"
                      className="icon-button"
                      aria-label="Close"
                      onClick={() => setDeleting(null)}
                    >
                      <X size={17} />
                    </button>
                  </header>
                  <div className="modal-body deed-confirm-body">
                    <p className="deed-confirm-lead">
                      The deed, its file and the {delPeopleCount} {delPeopleCount === 1 ? 'person' : 'people'} on it are removed for good.
                    </p>
                    {deleting.source === 'Sistem' && (
                      <p className="muted legal-delete-note">
                        Original data in Customer or profile remains; this deed will be hidden from the Legal list.
                      </p>
                    )}
                    <div className="deed-modal-next-box">
                      <strong>What happens next</strong>
                      <p>
                        {approversText
                          ? `Nothing is sent to ${approversText}. You can add the deed again from Drafts.`
                          : 'Nothing is submitted. You can add the deed again from Drafts.'}
                      </p>
                    </div>
                  </div>
                  <div className="deed-confirm-foot">
                    <button type="button" className="r1-btn-outline" onClick={() => setDeleting(null)}>
                      Cancel
                    </button>
                    <button type="button" className="r1-btn-reject-solid" onClick={removeDeed}>
                      <Trash2 size={14} />
                      Delete deed
                    </button>
                  </div>
              </Modal>
            );
          })()}
        {viewRemarkDeed &&
          (() => {
            const deed = viewRemarkDeed.deed,
              rawIds = getDeedCategoryIds(deed);
            const isLatest = deed.id === latestAmendmentDeed?.id && deed.type === 'amendment';
            const deedTitle = isLatest ? 'Latest Amendment Deed' : deedNames[deed.type];
            return (
              <Modal title={`Remarks Details: ${deedTitle}`} onClose={() => setViewRemarkDeed(null)}>
                <div className="modal-body legal-category-popup">
                  <div className="legal-popup-meta">
                    <span className="legal-type-badge">{deedTitle}</span>
                    <span className="legal-popup-deed-no">{deed.deedNumber}</span>
                    <span className="legal-popup-date">{date(deed.deedDate)}</span>
                  </div>
                  <div style={{marginBottom: '14px'}}>
                    <span
                      className="field-label"
                      style={{
                        fontSize: '11px',
                        fontWeight: 700,
                        color: '#475569',
                        display: 'block',
                        marginBottom: '6px',
                        textTransform: 'uppercase',
                        letterSpacing: '0.5px',
                      }}
                    >
                      Change Categories ({rawIds.length} Selected):
                    </span>
                    <div
                      className="legal-categories-wrap"
                      style={{display: 'flex', flexWrap: 'wrap', gap: '6px'}}
                    >
                      {rawIds.map((id: string) => {
                        const cat = remarkCategories.find(c => c.id === id || c.name === id),
                          name = cat?.name || id;
                        return (
                          <span
                            key={id}
                            className="legal-category-badge"
                            style={{
                              background: '#eff6ff',
                              color: '#1d4ed8',
                              border: '1px solid #bfdbfe',
                              padding: '4px 10px',
                              borderRadius: '16px',
                              fontSize: '11.5px',
                              fontWeight: 700,
                            }}
                          >
                            ✓ {name}
                          </span>
                        );
                      })}
                    </div>
                  </div>
                  <div className="legal-single-remark-view">
                    <span
                      className="field-label"
                      style={{
                        fontSize: '11.5px',
                        fontWeight: 700,
                        color: '#002060',
                        display: 'block',
                        marginBottom: '6px',
                        textTransform: 'uppercase',
                        letterSpacing: '0.5px',
                      }}
                    >
                      Deed Notes / Remarks:
                    </span>
                    <SafeHtml
                      html={safeHtml(deed.remarks) || 'No remarks notes for this deed yet.'}
                      style={{
                        background: '#f8fafc',
                        border: '1px solid #cbd5e1',
                        borderRadius: '8px',
                        padding: '14px 16px',
                        fontSize: '13px',
                        lineHeight: '1.6',
                        color: '#0f172a',
                        minHeight: '80px',
                      }}
                    />
                  </div>
                </div>
                <div className="modal-actions">
                  <button type="button" className="button primary" onClick={() => setViewRemarkDeed(null)}>
                    Close
                  </button>
                </div>
              </Modal>
            );
          })()}
      </>
    </LegalEditorContext.Provider>
  );
}
