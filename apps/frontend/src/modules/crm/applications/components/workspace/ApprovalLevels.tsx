/**
 * The approval rounds of the Approvals tab as cards: the levels of one round (a spine with a card per approver), used by the stage card,
 * and the card of a group that waits for its approval, with its levels and the decision buttons of whoever's turn it is.
 */
import {decideTitle, isMyTurn, layersOf, shownStatus, whoOf, type Scope, type Step} from '@/modules/crm/applications/components/workspace/approval-shared';
import {Check, Lock, X} from 'lucide-react';

function fmtShortDate(v?: string | null): string {
  if (!v) return '';
  return new Date(v).toLocaleString('en-GB', {day: '2-digit', month: 'short', hour: '2-digit', minute: '2-digit'});
}

/** `ended`: the round was rejected or opened again, so nobody decides on it any more. */
export function ApprovalLevels({steps, ended}: {steps: Step[]; ended?: boolean}) {
  return (
    <>
      {layersOf(steps).map((layer, li) => {
        // Steps that were approved in Round N (`s.reopened` or `s.status === 'APPROVED'`) show their historical Approved decision.
        const stepState = (s: Step) => (s.reopened ? 'APPROVED' : shownStatus(s));
        const allDone = layer.every(s => stepState(s) === 'APPROVED');
        const hasRej = layer.some(s => stepState(s) === 'REJECTED');
        const isNow = !allDone && !hasRej && layer.some(s => stepState(s) === 'PENDING');
        const isClosed = ended || layer.some(s => s.status === 'CANCELLED');
        const lvlState = allDone ? 'done' : hasRej ? 'rejected' : isNow ? 'now' : 'next';
        const lvlLabel = allDone ? 'Approved' : hasRej ? 'Rejected' : isNow ? 'In approval' : isClosed ? 'Not decided' : 'Not started';

        return (
          <div key={li} className={`r1-level-row${allDone ? ' done' : ''}`}>
            <div className="r1-level-spine">
              <span className={`r1-v-num${allDone ? ' done' : hasRej ? ' rejected' : isNow ? ' active-blue' : ''}`}>
                {allDone ? (
                  <Check size={13} strokeWidth={3} />
                ) : hasRej ? (
                  <X size={13} strokeWidth={3} />
                ) : isNow ? (
                  <span style={{width: 8, height: 8, borderRadius: '50%', background: '#2563eb'}} />
                ) : null}
              </span>
              <div className="r1-level-meta">
                <span>LEVEL {li + 1}</span>
                <strong className={lvlState}>{lvlLabel}</strong>
              </div>
            </div>

            <div className="r1-level-cards">
              {layer.map(step => {
                const st = stepState(step);
                const sDone = st === 'APPROVED';
                const sRej = st === 'REJECTED';
                const sNow = st === 'PENDING';
                const sYours = sNow && isMyTurn(step);
                const sPeer = sNow && !isMyTurn(step);
                const lastDec = step.decisions[step.decisions.length - 1];
                const cardClass = sDone ? 'done' : sRej ? 'rejected' : sYours ? 'yours' : sPeer ? 'peer' : '';
                const subClass = cardClass;

                const subText = sDone
                  ? lastDec
                    ? `Approved by ${lastDec.by}${lastDec.decidedAt ? ` on ${fmtShortDate(lastDec.decidedAt)}` : ''}`
                    : 'Approved'
                  : sRej && lastDec
                    ? `Rejected by ${lastDec.by}${lastDec.decidedAt ? ` on ${fmtShortDate(lastDec.decidedAt)}` : ''}`
                    : sYours
                      ? 'Waiting for your decision'
                      : sPeer
                        ? layer.some(isMyTurn)
                          ? 'Waiting (parallel with you)'
                          : step.startedAt
                            ? `Waiting since ${fmtShortDate(step.startedAt)}`
                            : 'Waiting for decision'
                        : isClosed || li === 0
                          ? 'Not decided'
                          : `Starts after level ${li}`;

                return (
                  <div key={step.id} className={`r1-appr-card ${cardClass}`}>
                    <span
                      className={`r1-v-num${sDone ? ' done' : sRej ? ' rejected' : sNow ? ' active-blue' : ''}`}
                      style={{width: 16, height: 16, marginTop: 1}}
                    >
                      {sDone ? (
                        <Check size={9} strokeWidth={3} />
                      ) : sRej ? (
                        <X size={9} strokeWidth={3} />
                      ) : sNow ? (
                        <span style={{width: 5, height: 5, borderRadius: '50%', background: '#2563eb'}} />
                      ) : null}
                    </span>
                    <div style={{minWidth: 0}}>
                      <div className="r1-appr-card-title">
                        {whoOf(step)}
                        {sYours ? ' (you)' : ''}
                      </div>
                      <div className={`r1-appr-card-sub ${subClass}`}>{subText}</div>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        );
      })}
    </>
  );
}

export function GroupApprovalCard({round, name, onDecide}: {round: Scope; name: string; onDecide: (step: Step, kind: 'APPROVED' | 'REJECTED') => void}) {
  const mine = round.steps.find(s => s.canAct);
  const waiting = [...new Set(round.steps.filter(s => s.status === 'PENDING').map(whoOf))];
  return (
    <div className="r1-card">
      <div className="r1-card-pad">
        <div className="r1-appr-hero-top">
          <div>
            <div className="r1-eyebrow blue">
              GROUP {name.toUpperCase()} APPROVAL (ROUND {round.roundNo})
            </div>
            <h2>{mine ? decideTitle(mine) : `In approval, waiting on ${waiting.join(' and ')}`}</h2>
            <p>Every stage of Group {name} is approved. The group itself now needs its approval.</p>
            {round.locked && (
              <p style={{display: 'flex', alignItems: 'center', gap: 6, color: '#92400e', fontWeight: 600}}>
                <Lock size={13} /> {round.lockedBy || 1} item(s) below must be approved first before this group can be decided.
              </p>
            )}
          </div>
          {mine && (
            <div style={{display: 'flex', alignItems: 'center', gap: 8}}>
              <button type="button" className="r1-btn-reject" onClick={() => onDecide(mine, 'REJECTED')}>
                <X size={14} strokeWidth={2.5} /> Reject
              </button>
              <button type="button" className="r1-btn-approve" onClick={() => onDecide(mine, 'APPROVED')}>
                <Check size={14} strokeWidth={2.5} /> Approve
              </button>
            </div>
          )}
        </div>
        <div className="r1-levels">
          <ApprovalLevels steps={round.steps} />
        </div>
      </div>
    </div>
  );
}
