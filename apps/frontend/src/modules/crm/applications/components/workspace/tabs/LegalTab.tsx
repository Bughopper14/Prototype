/** Tab: Legal (deeds and stakeholders). */
import {useWorkspace} from '@/modules/crm/applications/components/workspace/WorkspaceContext';
import {LegalEditor} from '@/modules/crm/fap/legal/components/LegalEditor';
import {legalDeedList} from '@/modules/crm/fap/legal/components/DeedViews';
import {getDeedApproversText} from '@/modules/crm/fap/legal/lib/deed-approver-labels';
import {deriveDeedSync} from '@/shared/lib/format';
import {deedApprovalStatus} from '@liugong/shared';
import {Plus} from 'lucide-react';

export function LegalTab() {
  const {
    a,
    user,
    refreshDocuments,
    refreshLegal,
    notify,
    setCustomerDraft,
    tab,
    draft,
    setDraft,
    canLegal,
    openDeedApproval,
    editRequest,
    setEditRequest,
    setReviewHidden,
  } = useWorkspace();

  if (tab !== 5) return null;

  const approvers = getDeedApproversText(a);
  const isApprovedReadOnly = Boolean(a?.fapStageApproved || a?.status === 'APPROVED');
  const legalDeeds = legalDeedList(draft?.legal || {}, a);
  const hasEstablishment = legalDeeds.some((d: any) => d.type === 'establishment');
  const hasApprovedEst = legalDeeds.some(
    (d: any) => d.type === 'establishment' && deedApprovalStatus(d) === 'APPROVED',
  );

  const subtitle = isApprovedReadOnly
    ? approvers
      ? `Who owns and manages the company, based on its deeds. Approved by ${approvers} - read-only.`
      : 'Who owns and manages the company, based on its deeds. Approved - read-only.'
    : a?.fapFormLocked
      ? 'The FAP stage is submitted, so no new deed can be added. A deed that was rejected can still be corrected.'
      : hasApprovedEst
      ? 'Who owns and manages the company, based on its deeds. Add an amendment deed when owners or board change.'
      : "The company's deeds and who owns and manages it.";

  return (
    <div className="r1-wrap legal-r1-wrap">
      <div className="r1-submit-head legal-page-head">
        <div>
          <h2>Legal</h2>
          <p>{subtitle}</p>
        </div>
        {canLegal && !isApprovedReadOnly && !a?.fapFormLocked && (
          <div className="legal-panel-head-actions">
            <button
              type="button"
              className="r1-btn-navy"
              onClick={() => setEditRequest({id: 'new', what: 'add'})}
            >
              <Plus size={15} />
              {hasEstablishment ? 'Add amendment deed' : 'Add establishment deed'}
            </button>
          </div>
        )}
      </div>

      <LegalEditor
        value={draft.legal || {}}
        application={a}
        stakeholders={draft.stakeholders}
        disabled={!canLegal}
        user={user}
        onOpenApproval={openDeedApproval}
        onDocumentsChanged={refreshDocuments}
        onApplicationUpdated={refreshLegal}
        notify={notify}
        editRequest={editRequest}
        onEditRequestHandled={() => setEditRequest(null)}
        onEditFinished={async id => {
          setReviewHidden(false);
          await openDeedApproval(id);
        }}
        onChange={legal => {
          const sync = deriveDeedSync(legal, a);
          const updCustomer = {
            ...(draft.customer || {}),
            establishmentActNo: sync.establishmentActNo || draft.customer?.establishmentActNo || '',
            establishmentDate: sync.establishmentDate || draft.customer?.establishmentDate || '',
          };
          if (sync.establishmentActNo) setCustomerDraft((prev: any) => ({...prev, ...updCustomer}));
          setDraft({
            ...draft,
            legal,
            latestDeedNo: sync.latestDeedNo || draft.latestDeedNo || '',
            latestDeedDate: sync.latestDeedDate || draft.latestDeedDate || '',
            experienceYears: sync.experienceYears,
            experienceMonths: sync.experienceMonths,
            customer: sync.establishmentActNo ? updCustomer : draft.customer || {},
          });
        }}
        onStakeholdersChange={(legal, stakeholders) => {
          const sync = deriveDeedSync(legal, a);
          const updCustomer = {
            ...(draft.customer || {}),
            establishmentActNo: sync.establishmentActNo || draft.customer?.establishmentActNo || '',
            establishmentDate: sync.establishmentDate || draft.customer?.establishmentDate || '',
          };
          if (sync.establishmentActNo) setCustomerDraft((prev: any) => ({...prev, ...updCustomer}));
          const effectiveStakeholders =
            sync.latestStakeholders.length > 0 ? sync.latestStakeholders : stakeholders;
          setDraft({
            ...draft,
            legal,
            stakeholders: effectiveStakeholders,
            latestDeedNo: sync.latestDeedNo || draft.latestDeedNo || '',
            latestDeedDate: sync.latestDeedDate || draft.latestDeedDate || '',
            experienceYears: sync.experienceYears,
            experienceMonths: sync.experienceMonths,
            customer: sync.establishmentActNo ? updCustomer : draft.customer || {},
          });
        }}
      />
    </div>
  );
}
