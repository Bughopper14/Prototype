/** The approval chain of a thing: its levels, who decides each one, what they decided and their notes. Shared by the approval drawer and the document view. */
import {isMyTurn, layersOf, shownStatus, whoOf, type Step} from '@/features/applications/components/workspace/approval-shared';
import {ReopenedNotice} from '@/features/applications/components/workspace/ReopenedNotice';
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

/** `notice`: why steps need changes, above the chain: in full, for an earlier file, or left to the screen around the chain. */
export function ApprovalChain({steps, notSubmitted, notice = 'full', compact}: {steps: Step[]; notSubmitted?: boolean; notice?: 'full' | 'past' | 'none'; compact?: boolean}) {
  const layers = layersOf(steps);
  // `compact`: the narrow pane of the document view
  const size = compact
    ? {gap: 6, level: 16, circle: 13, icon: 8, dot: 4, name: 11, line: 10, note: 10, notePad: '2px 7px'}
    : {gap: 14, level: 28, circle: 22, icon: 12, dot: 7, name: 13.5, line: 12, note: 12.5, notePad: '8px 12px'};
  return (
    <div className="approval-chain" style={{display: 'flex', flexDirection: 'column', gap: size.gap}}>
      {!notSubmitted && notice !== 'none' && <ReopenedNotice steps={steps} past={notice === 'past'} />}
      {layers.map((layer, li) => (
        <div key={li} style={{display: 'grid', gridTemplateColumns: `${size.level}px minmax(0, 1fr)`, gap: compact ? 6 : 10, alignItems: 'start'}}>
          <span style={{fontSize: compact ? 9.5 : 11.5, fontWeight: 700, color: '#64748b', paddingTop: compact ? 1 : 3}}>L{li + 1}</span>
          <div style={{display: 'flex', flexDirection: 'column', gap: compact ? 5 : 12}}>
            {layer.map(step => {
              // A step that was approved before a higher-level rejection (`reopened`) keeps its historical Approved decision in the chain.
              const st = !notSubmitted && step.reopened ? 'APPROVED' : shownStatus(step);
              const isDone = st === 'APPROVED';
              const isNow = st === 'PENDING';
              const isRej = st === 'REJECTED';
              const lastDec = step.decisions[step.decisions.length - 1];
              const note = stripHtml(lastDec?.remarks);
              const peerNames = layer.filter(other => other.id !== step.id).map(whoOf);
              const when = lastDec?.decidedAt ? (compact ? `, ${fmtDate(lastDec.decidedAt).replace(',', '')}` : ` on ${fmtDate(lastDec.decidedAt)}`) : '';
              const decided = (verb: string) => (lastDec ? `${verb} by ${lastDec.by}${when}` : verb);
              const line = notSubmitted
                ? 'Not submitted'
                : isDone
                  ? decided('Approved')
                  : isRej
                    ? decided('Rejected')
                    : isNow
                      ? step.startedAt
                        ? `Waiting since ${fmtDate(step.startedAt)}`
                        : peerNames.length > 0
                          ? `Parallel with ${peerNames.join(', ')}`
                          : 'Waiting for decision'
                      : // nobody decides on this step any more once its level, or one before it, was rejected
                        st === 'CANCELLED' || layers.slice(0, li + 1).some(l => l.some(s => shownStatus(s) === 'REJECTED')) || li === 0
                        ? 'Not decided'
                        : `Starts after level ${li}`;

              return (
                <div key={step.id} style={{display: 'flex', alignItems: 'flex-start', gap: compact ? 6 : 10}}>
                  <span className={`r1-v-num${isDone ? ' done' : isRej ? ' rejected' : isNow ? ' active-blue' : ''}`} style={{width: size.circle, height: size.circle, marginTop: 1}}>
                    {isDone ? (
                      <Check size={size.icon} strokeWidth={3} />
                    ) : isRej ? (
                      <X size={size.icon} strokeWidth={3} />
                    ) : isNow ? (
                      <span style={{width: size.dot, height: size.dot, borderRadius: '50%', background: '#2563eb'}} />
                    ) : null}
                  </span>
                  <div style={{flex: 1, minWidth: 0, lineHeight: compact ? 1.35 : undefined}}>
                    <div style={{fontSize: size.name, fontWeight: 700, color: '#0f172a'}}>
                      {whoOf(step)}
                      {isMyTurn(step) ? ' (you)' : ''}
                    </div>
                    <div style={{fontSize: size.line, marginTop: compact ? 1 : 2, color: isDone ? '#15803d' : isRej ? '#dc2626' : isNow ? '#1d4ed8' : '#64748b', fontWeight: isDone || isNow || isRej ? 500 : 400}}>
                      {line}
                    </div>
                    {note && !notSubmitted && (
                      <div
                        className="approval-chain-note"
                        style={{
                          marginTop: compact ? 2 : 6,
                          padding: size.notePad,
                          borderRadius: compact ? 5 : 8,
                          background: isRej ? '#fef2f2' : '#f8fafc',
                          border: `1px solid ${isRej ? '#fecaca' : '#e2e8f0'}`,
                          fontSize: size.note,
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
