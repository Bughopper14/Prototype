/**
 * Below the comparison: where the signed Pre-analysis document stands, saving the remarks and "Submit Pre-analysis Document" (the counterpart of FapDiffActions).
 * Nobody decides here: approvers approve or reject on the Approvals tab or in the Inbox. A rejection shows why.
 */
import {Loader2, Save, Send} from 'lucide-react';
import {useState} from 'react';
import {SubmitApprovalConfirmModal} from '@/modules/crm/documents/components/checklist/SubmitApprovalConfirmModal';
import {usePaStudio} from '@/modules/crm/preanalysis/comparison/hooks/PaComparisonContext';
import {OpenApprovalsButton, RejectionReasons, canActOn, type RejectionReason} from '@/modules/crm/documents/components/studio/ComparisonActionParts';
import {hasAuthority} from '@/shared/lib/auth';
import {PA_COMPARISON_SECTION} from '@liugong/shared';
import {rejectedPart, reopenCauses} from '@/modules/crm/applications/components/workspace/approval-shared';
import {ApprovalStepper} from '@/modules/crm/documents/components/checklist/ApprovalStepper';

export function PaDiffActions() {
  const {a, user, busy, comparison, preDoc, files, locked, reviewLocked, approvalStatus, remarksStatus, saveRemarks, submit, sectionApproval, scanning, stillReading} = usePaStudio();
  const canEditComparison = hasAuthority(user, 'CRM_LEGAL_EDIT');
  const [confirming, setConfirming] = useState(false);
  // 1. the approval of the comparison section (`paComparisonApproval`, like the FAP), 2. the application's own submit state when the workflow has no approval,
  // 3. until the server sends either: the approval of the document in the checklist
  const section = sectionApproval;
  const plain = section ? null : a.paSubmit;
  const checklistApproval = preDoc?.approval;
  const round: any = (a.approval?.current || []).find((c: any) => c.scope === 'SECTION' && c.sectionCode === PA_COMPARISON_SECTION && !c.subjectId);
  const place: any = (a.approvalPlaces || []).find((p: any) => p.scope === 'SECTION' && p.sectionCode === PA_COMPARISON_SECTION);
  const asked: any[] = section ? (place?.levels || []).map((l: any) => ({order: l.levelNo, authorityName: l.authorityName, isPicMarketing: l.isPicMarketing, status: 'NOT_STARTED'})) : checklistApproval?.steps || [];
  const state: string = section?.state || 'NONE';
  const steps: any[] = section ? (state !== 'NONE' && state !== 'REOPENED' && round ? round.steps : asked) : checklistApproval?.steps || [];
  const approved = steps.filter(s => s.status === 'APPROVED').length;
  const nextRound = (round?.roundNo || 1) + 1;
  // the server refuses a signed file that no longer matches the form
  const outOfDate = comparison?.needsRerun ? 'The form was changed after this file was uploaded. Upload the newly signed Pre-analysis first.' : undefined;
  const blockedReason: string | undefined = section?.blockedReason || (!section && !plain ? checklistApproval?.blockedReason : undefined) || undefined;

  const [title, color, detail] = plain
    ? plain.submitted
      ? ['Submitted', '#2563eb', 'No approval needed']
      : ['Ready to submit', '#2563eb', 'No approval needed']
    : section
      ? state === 'APPROVED'
        ? ['Approved', '#16a34a', `All ${steps.length} approved`]
        : state === 'OPEN'
          ? ['In approval', '#d97706', `${approved}/${steps.length} approved`]
          : state === 'REOPENED'
            ? ['Rejected', '#dc2626', `Submit again to start Round ${nextRound}`]
            : state === 'REJECTED'
              ? ['Rejected', '#dc2626', 'Re-upload or resubmit']
              : ['Ready to submit', '#2563eb', blockedReason || `${steps.length} approval${steps.length === 1 ? '' : 's'} after submit`]
      : approvalStatus === 'APPROVED'
        ? ['Approved', '#16a34a', steps.length ? `All ${steps.length} approved` : '']
        : approvalStatus === 'IN_APPROVAL'
          ? ['In approval', '#d97706', steps.length ? `${approved}/${steps.length} approved` : '']
          : approvalStatus === 'REJECTED'
            ? ['Rejected', '#dc2626', 'Re-upload or resubmit']
            : ['Ready to submit', '#2563eb', blockedReason || (steps.length ? `${steps.length} approval${steps.length === 1 ? '' : 's'} after submit` : '')];

  const rejected = section ? ['REJECTED', 'REOPENED'].includes(state) : approvalStatus === 'REJECTED';
  const reading = scanning || stillReading || comparison?.status === 'processing';
  const canSubmit =
    hasAuthority(user, 'CRM_WORKFLOW_SUBMIT') &&
    !locked &&
    (section ? ['NONE', 'REJECTED', 'REOPENED'].includes(state) : plain ? !plain.submitted : ['NOT_STARTED', 'REJECTED'].includes(approvalStatus));
  const rejectedStep = state === 'REJECTED' ? round?.steps?.find((s: any) => s.status === 'REJECTED' && !s.reopened) : null;
  const rejectionDecision = rejectedStep?.decisions?.find((d: any) => d.decision === 'REJECTED');
  // mode 3: the approval is the one of the document in the checklist, so its rejection is that document's (who, when and why, like the section's)
  const checklistMode = !section && !plain;
  const checklistRejection = checklistMode
    ? (checklistApproval?.steps || [])
        .filter((s: any) => s.status === 'REJECTED' && !s.reopened)
        .flatMap((s: any) => s.decisions || [])
        .find((d: any) => d.decision === 'REJECTED')
    : null;
  const reasons: RejectionReason[] = !rejected
    ? []
    : section
      ? state === 'REOPENED'
        ? reopenCauses(round?.steps || []).map(c => ({key: c.decidedAt, title: `${rejectedPart(c)} was rejected by ${c.by}`, remarks: c.remarks, on: c.decidedAt}))
        : rejectionDecision
          ? [{key: rejectionDecision.decidedAt, title: `Rejected by ${rejectionDecision.by}`, remarks: rejectionDecision.remarks, on: rejectionDecision.decidedAt}]
          : [{key: 'rejected', title: 'Rejected', remarks: null, on: null}]
      : checklistRejection
        ? [
            {
              key: checklistRejection.decidedAt || 'rejected',
              title: `Rejected by ${checklistRejection.by}`,
              remarks: checklistRejection.remarks ?? preDoc?.approvalRemarks,
              on: checklistRejection.decidedAt,
            },
          ]
        : [{key: 'rejected', title: 'Rejected', remarks: preDoc?.approvalRemarks, on: null}];

  // the approver sees the way to the Approvals tab, the same as on the FAP: the comparison section's round, else the round of the document itself
  const documentRound: any = (a.approval?.current || []).find((c: any) => c.scope === 'DOCUMENT' && c.documentCode === preDoc?.documentCode);
  const mayDecide = section ? state === 'OPEN' && canActOn(round) : approvalStatus === 'IN_APPROVAL' && canActOn(documentRound);

  if (!comparison || comparison.isCurrent === false) return null;

  return (
    <div className="fap-diff-actions-bar fap-submit-bar">
      {section || (!plain && steps.length) ? <ApprovalStepper steps={steps} /> : <div />}
      <div>
        <div className="doc-chk-status-title" style={{color}}>
          {title}
        </div>
        <div className="doc-chk-status-sub">{detail}</div>
        {/* the workflow approves the document itself, not this comparison: the same approval as its row in the Document Checklist */}
        {checklistMode && steps.length > 0 && <div className="doc-chk-status-sub">Connected to Document Checklist approval</div>}
      </div>
      <div className="fap-submit-bar-actions">
        {!reviewLocked && canEditComparison && (
          <button
            type="button"
            className="doc-inspect-btn"
            disabled={busy || remarksStatus === 'saving'}
            onClick={saveRemarks}
            title="Save the verification remarks of this document"
          >
            {remarksStatus === 'saving' ? <Loader2 size={13} className="spin" /> : <Save size={13} />}
            <span>Save remarks</span>
          </button>
        )}
        <OpenApprovalsButton show={mayDecide} />
        {canSubmit && (
          <button
            type="button"
            className="doc-inspect-btn doc-inspect-btn--primary"
            style={{flex: 'none'}}
            disabled={busy || reading || !!blockedReason || !!outOfDate}
            title={reading ? 'Wait for the scan to finish' : blockedReason || outOfDate}
            onClick={() => setConfirming(true)}
          >
            <Send size={13} />
            <span>Submit Pre-analysis Document</span>
          </button>
        )}
      </div>
      <RejectionReasons reasons={reasons} />
      {confirming && (
        <SubmitApprovalConfirmModal
          title="Submit Pre-analysis Document?"
          documentName={preDoc?.documentName || 'Pre-analysis document'}
          files={files.map((f: any) => f.fileName)}
          steps={plain ? [] : asked}
          locks="the signed file, its comparison result and the remarks"
          busy={busy}
          onClose={() => setConfirming(false)}
          onConfirm={async () => {
            await submit();
            setConfirming(false);
          }}
        />
      )}
    </div>
  );
}
