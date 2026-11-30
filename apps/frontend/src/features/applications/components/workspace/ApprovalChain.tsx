/** The approval chain of a thing: its levels, who decides each one, what they decided and their notes. Shared by the approval drawer and the document view. */
import {layersOf, shownStatus, whoOf, type Step} from '@/features/applications/components/workspace/approval-shared';
import {Check, X} from 'lucide-react';

function fmtDate(v?: string | null): string {
  if (!v) return '';
  return new Date(v).toLocaleString('en-GB', {day: '2-digit', month: 'short', hour: '2-digit', minute: '2-digit'});
}

const stripHtml = (html?: string | null) =>
  String(html || '')
    .replace(/<[^>]*>/g, '')
    .replace(/&nbsp;/gi, ' ')
    .trim();

export function ApprovalChain({steps, notSubmitted}: {steps: Step[]; notSubmitted?: boolean}) {
  const layers = layersOf(steps);
  return (
    <div className="approval-chain" style={{display: 'flex', flexDirection: 'column', gap: 14}}>
      {layers.map((layer, li) => (
        <div key={li} style={{display: 'grid', gridTemplateColumns: '28px minmax(0, 1fr)', gap: 10, alignItems: 'start'}}>
          <span style={{fontSize: 11.5, fontWeight: 700, color: '#64748b', paddingTop: 3}}>L{li + 1}</span>
          <div style={{display: 'flex', flexDirection: 'column', gap: 12}}>
            {layer.map(step => {
              const st = shownStatus(step);
              const isDone = st === 'APPROVED';
              const isNow = st === 'PENDING';
              const isRej = st === 'REJECTED';
              const lastDec = step.decisions[step.decisions.length - 1];
              const note = stripHtml(lastDec?.remarks);
              const peerNames = layer.filter(other => other.id !== step.id).map(whoOf);
              const decided = (verb: string) => (lastDec ? `${verb} by ${lastDec.by}${lastDec.decidedAt ? ` on ${fmtDate(lastDec.decidedAt)}` : ''}` : verb);
              const line = notSubmitted
                ? 'Not submitted yet'
                : isDone
                  ? decided('Approved')
                  : isRej
                    ? decided('Returned')
                    : st === 'REOPENED'
                      ? 'Opened again'
                      : isNow
                        ? step.startedAt
                          ? `Waiting since ${fmtDate(step.startedAt)}`
                          : peerNames.length > 0
                            ? `Parallel with ${peerNames.join(', ')}`
                            : 'Waiting for decision'
                        : // nobody decides on this step any more once its level, or one before it, was returned
                          st === 'CANCELLED' || layers.slice(0, li + 1).some(l => l.some(s => shownStatus(s) === 'REJECTED')) || li === 0
                          ? 'Not decided'
                          : `Starts after level ${li}`;

              return (
                <div key={step.id} style={{display: 'flex', alignItems: 'flex-start', gap: 10}}>
                  <span className={`r1-v-num${isDone ? ' done' : isRej ? ' rejected' : isNow ? ' active-blue' : ''}`} style={{width: 22, height: 22, marginTop: 1}}>
                    {isDone ? (
                      <Check size={12} strokeWidth={3} />
                    ) : isRej ? (
                      <X size={12} strokeWidth={3} />
                    ) : isNow ? (
                      <span style={{width: 7, height: 7, borderRadius: '50%', background: '#2563eb'}} />
                    ) : null}
                  </span>
                  <div style={{flex: 1, minWidth: 0}}>
                    <div style={{fontSize: 13.5, fontWeight: 700, color: '#0f172a'}}>
                      {whoOf(step)}
                      {step.canAct ? ' (you)' : ''}
                    </div>
                    <div style={{fontSize: 12, marginTop: 2, color: isDone ? '#15803d' : isRej ? '#dc2626' : isNow ? '#1d4ed8' : '#64748b', fontWeight: isDone || isNow || isRej ? 500 : 400}}>
                      {line}
                    </div>
                    {note && !notSubmitted && (
                      <div
                        className="approval-chain-note"
                        style={{
                          marginTop: 6,
                          padding: '8px 12px',
                          borderRadius: 8,
                          background: isRej ? '#fef2f2' : '#f8fafc',
                          border: `1px solid ${isRej ? '#fecaca' : '#e2e8f0'}`,
                          fontSize: 12.5,
                          color: isRej ? '#991b1b' : '#334155',
                          overflowWrap: 'anywhere',
                        }}
                      >
                        “{note}”
                      </div>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      ))}
    </div>
  );
}
