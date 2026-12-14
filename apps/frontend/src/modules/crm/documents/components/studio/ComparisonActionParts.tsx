/**
 * The parts the action bars below the FAP and the Pre-analysis comparison share (FapDiffActions, PaDiffActions): the way to the Approvals tab
 * for a user who can decide the running approval, and why the document came back after a rejection.
 */
import {useWorkspace} from '@/modules/crm/applications/components/workspace/WorkspaceContext';
import {date} from '@/shared/lib/format';
import {AlertTriangle, ArrowRight} from 'lucide-react';

/** The Approvals tab of the application workspace. */
const APPROVALS_TAB = 10;

/** Shown only to a user with a pending step of the approval: deciding happens on the Approvals tab (or in the Inbox), never here. */
export function OpenApprovalsButton({show}: {show: boolean}) {
  const {setTab} = useWorkspace();
  if (!show) return null;
  return (
    <button type="button" className="doc-inspect-btn" onClick={() => setTab(APPROVALS_TAB)} title="Approve or reject this document on the Approvals tab">
      <span>Open Approvals</span>
      <ArrowRight size={13} />
    </button>
  );
}

export type RejectionReason = {key: string; title: string; remarks?: string | null; on?: string | null};

/** Who rejected, when, and the remarks as plain text. */
export function RejectionReasons({reasons}: {reasons: RejectionReason[]}) {
  return (
    <>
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
    </>
  );
}

/** Whether the user can act on a step of the round now (the server marks such a step canAct). */
export const canActOn = (round: any) => !!round?.steps?.some((s: any) => s.canAct);
