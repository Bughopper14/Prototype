/**
 * Below the comparison: where the signed FAP document stands (the same stepper and status as in the Document Checklist), saving the remarks,
 * and "Submit FAP Document". Nobody decides here: approvers approve or reject on the Approvals tab or in the Inbox. When it came back, why:
 * the rejection of the comparison itself, or of the stage or group that opened it again.
 */
import {COMPARISON_SECTION} from '@liugong/shared';
import {rejectedPart, reopenCauses} from '@/modules/crm/applications/components/workspace/approval-shared';
import {useWorkspace} from '@/modules/crm/applications/components/workspace/WorkspaceContext';
import {ApprovalStepper} from '@/modules/crm/documents/components/checklist/ApprovalStepper';
import {SubmitApprovalConfirmModal} from '@/modules/crm/documents/components/checklist/SubmitApprovalConfirmModal';
import {useDocumentsStudioContext} from '@/modules/crm/documents/components/studio/DocumentsContext';
import {api} from '@/shared/lib/api';
import {hasAuthority} from '@/shared/lib/auth';
import {date} from '@/shared/lib/format';
import {AlertTriangle, ArrowRight, Loader2, Save, Send} from 'lucide-react';
import {useState} from 'react';

const SECTION = COMPARISON_SECTION;

export function FapDiffActions() {
  const {a, busy, fapComparison, setFapComparison, handleSaveFapRemarks, remarksSaveStatus} = useDocumentsStudioContext();
  const {user, onChange, notify, setTab} = useWorkspace();
  const canEditComparison = hasAuthority(user, 'CRM_LEGAL_EDIT');
  const [confirming, setConfirming] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');
  // Only the approval of this section. The approval of the FAP document itself is asked for and followed in the Document Checklist.
  const approval = a.comparisonApproval;
  // without any approval the signed file is only submitted
  const plain = a.fapSubmit;
  const fap: any = (a.documentChecks || []).find((d: any) => d.documentCode === 'FAP');

  const round: any = (a.approval?.current || []).find((c: any) => c.scope === 'SECTION' && c.sectionCode === SECTION && !c.subjectId);
  const place: any = (a.approvalPlaces || []).find((p: any) => p.scope === 'SECTION' && p.sectionCode === SECTION);
  // the levels the next submit asks for, used while no round is about the current file
  const asked: any[] = (place?.levels || []).map((l: any) => ({order: l.levelNo, authorityName: l.authorityName, isPicMarketing: l.isPicMarketing, status: 'NOT_STARTED'}));
  const state: string = approval?.state || 'NONE';
  const steps: any[] = !approval ? [] : state !== 'NONE' && state !== 'REOPENED' && round ? round.steps : asked;
  const approved = steps.filter(s => s.status === 'APPROVED').length;
  const nextRound = (round?.roundNo || 1) + 1;

  const [title, color, detail] = plain
    ? plain.submitted
      ? ['Submitted', '#2563eb', 'No approval needed']
      : ['Ready to submit', '#2563eb', 'No approval needed']
    : state === 'APPROVED'
      ? ['Approved', '#16a34a', `All ${steps.length} approved`]
      : state === 'OPEN'
        ? ['In approval', '#d97706', `${approved}/${steps.length} approved`]
        : state === 'REOPENED'
          ? ['Rejected', '#dc2626', `Submit again to start Round ${nextRound}`]
          : state === 'REJECTED'
          ? ['Rejected', '#dc2626', 'Re-upload or resubmit']
          : ['Ready to submit', '#2563eb', approval?.blockedReason || `${steps.length} approval${steps.length === 1 ? '' : 's'} after submit`];

  const rejectedStep = state === 'REJECTED' ? round?.steps.find((s: any) => s.status === 'REJECTED' && !s.reopened) : null;
  const rejection = rejectedStep?.decisions?.find((d: any) => d.decision === 'REJECTED');
  const reasons: {key: string; title: string; remarks?: string | null; on?: string | null}[] =
    state === 'REOPENED'
      ? reopenCauses(round?.steps || []).map(c => ({key: c.decidedAt, title: `${rejectedPart(c)} was rejected by ${c.by}`, remarks: c.remarks, on: c.decidedAt}))
      : rejection
        ? [{key: rejection.decidedAt, title: `Rejected by ${rejection.by}`, remarks: rejection.remarks, on: rejection.decidedAt}]
        : [];

  const canSubmit =
    hasAuthority(user, 'CRM_WORKFLOW_SUBMIT') && (plain ? !plain.submitted : !!approval && ['NONE', 'REJECTED', 'REOPENED'].includes(state));
  const mayDecide = state === 'OPEN' && !!round?.steps.some((s: any) => s.canAct);

  const submit = async () => {
    setSubmitting(true);
    setError('');
    try {
      if (remarksSaveStatus === 'unsaved' && !(await handleSaveFapRemarks())) {
        setError('The remarks could not be saved, so the FAP document was not submitted.');
        return;
      }
      const path = plain ? 'fap-document/submit' : `sections/${SECTION}/submit-approval`;
      onChange(await api(`/applications/${a.id}/${path}`, 'POST', {}));
      // the submit closes the review: the differences are read again
      setFapComparison((await api(`/applications/${a.id}/fap-comparison`))?.comparison || null);
      notify('FAP document submitted');
    } catch (e: any) {
      setError(e.message || 'Could not submit the FAP document');
    } finally {
      setSubmitting(false);
      setConfirming(false);
    }
  };

  if (!fapComparison || fapComparison.isCurrent === false || (!approval && !plain)) return null;

  return (
    <div className="fap-diff-actions-bar fap-submit-bar">
      {approval ? <ApprovalStepper steps={steps} /> : <div />}
      <div>
        <div className="doc-chk-status-title" style={{color}}>
          {title}
        </div>
        <div className="doc-chk-status-sub">{detail}</div>
      </div>
      <div className="fap-submit-bar-actions">
        {!a.comparisonLocked && canEditComparison && (
          <button
            type="button"
            className="doc-inspect-btn"
            disabled={busy || remarksSaveStatus === 'saving'}
            onClick={handleSaveFapRemarks}
            title="Save the verification remarks of this document"
          >
            {remarksSaveStatus === 'saving' ? <Loader2 size={13} className="spin" /> : <Save size={13} />}
            <span>Save remarks</span>
          </button>
        )}
        {mayDecide && (
          <button type="button" className="doc-inspect-btn" onClick={() => setTab(10)}>
            <span>Open Approvals</span>
            <ArrowRight size={13} />
          </button>
        )}
        {canSubmit && (
          <button
            type="button"
            className="doc-inspect-btn doc-inspect-btn--primary"
            style={{flex: 'none'}}
            disabled={busy || submitting || !!approval?.blockedReason}
            title={approval?.blockedReason || undefined}
            onClick={() => setConfirming(true)}
          >
            <Send size={13} />
            <span>Submit FAP Document</span>
          </button>
        )}
      </div>
      {error && (
        <div className="error" role="alert" style={{gridColumn: '1 / -1', marginTop: 8}}>
          {error}
        </div>
      )}
      {reasons.map(r => {
        const text = String(r.remarks || '')
          .replace(/<[^>]*>/g, '')
          .replace(/&nbsp;/gi, ' ')
          .trim();
        return (
          <div key={r.key} className="ap-rejected fap-submit-reason">
            <AlertTriangle size={14} />
            <div>
              <b>
                {r.title}
                {r.on ? ` on ${date(r.on)}` : ''}
              </b>
              {text && <p>{text}</p>}
            </div>
          </div>
        );
      })}
      {confirming && (
        <SubmitApprovalConfirmModal
          title="Submit FAP Document?"
          documentName={fap?.documentName || 'FAP'}
          files={(fap?.files || []).map((f: any) => f.fileName)}
          steps={asked}
          locks="the signed file, its comparison result and the remarks"
          busy={submitting}
          onClose={() => setConfirming(false)}
          onConfirm={submit}
        />
      )}
    </div>
  );
}
