/** The approval chain of a thing: its levels, who decides each one, what they decided and their notes. Shared by the approval drawer and the document view. */
import {isMyTurn, layersOf, shownStatus, whoOf, type Step} from '@/modules/crm/applications/components/workspace/approval-shared';
import {ReopenedNotice} from '@/modules/crm/applications/components/workspace/ReopenedNotice';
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
export function ApprovalChain({
  steps,
  notSubmitted,
  notice = 'full',
  compact,
  formatStepName,
}: {
  steps: Step[];
  notSubmitted?: boolean;
  notice?: 'full' | 'past' | 'none';
  compact?: boolean;
  formatStepName?: (step: Step) => string;
}) {
  const layers = layersOf(steps);
  // `compact`: the narrow pane of the document view
  const size = compact
    ? {gap: 8, level: 18, circle: 15, icon: 9, dot: 5, name: 11.5, line: 10.5, note: 10.5, notePad: '4px 8px'}
    : {gap: 14, level: 26, circle: 22, icon: 12, dot: 7, name: 13.5, line: 12, note: 12.5, notePad: '8px 12px'};

  const items = layers.flatMap((layer, li) =>
    layer.map((step, si) => ({step, layer, li, isFirstInLayer: si === 0})),
  );

  return (
    <div className="approval-chain" style={{display: 'flex', flexDirection: 'column', gap: size.gap}}>
      {!notSubmitted && notice !== 'none' && <ReopenedNotice steps={steps} past={notice === 'past'} />}
      {items.map(({step, layer, li, isFirstInLayer}, idx) => {
        const isLast = idx === items.length - 1;
        // A step that was approved before a higher-level rejection (`reopened`) keeps its historical Approved decision in the chain.
        const st = !notSubmitted && step.reopened ? 'APPROVED' : shownStatus(step);
        const isDone = st === 'APPROVED';
        const isNow = st === 'PENDING';
        const isRej = st === 'REJECTED';
        const lastDec = step.decisions[step.decisions.length - 1];
        const note = stripHtml(lastDec?.remarks);
        const nameOf = (s: Step) => (formatStepName ? formatStepName(s) : whoOf(s));
        const peerNames = layer.filter(other => other.id !== step.id).map(nameOf);
        const when = lastDec?.decidedAt
          ? compact
            ? ` · ${fmtDate(lastDec.decidedAt).replace(',', '')}`
            : ` · ${fmtDate(lastDec.decidedAt)}`
          : '';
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
                  : `Starts after level ${li} is complete`;

        const connectorLeft = Math.floor(size.circle / 2) - 0.75;
        return (
          <div
            key={step.id}
            style={{
              display: 'grid',
              gridTemplateColumns: `${size.level}px ${size.circle}px minmax(0, 1fr)`,
              columnGap: compact ? 7 : 10,
              alignItems: 'start',
            }}
          >
            <span
              style={{
                fontSize: compact ? 10 : 11.5,
                fontWeight: 600,
                color: '#94a3b8',
                paddingTop: compact ? 1 : 3,
              }}
            >
              {isFirstInLayer ? `L${li + 1}` : ''}
            </span>

            <div style={{position: 'relative', display: 'flex', justifyContent: 'center', alignSelf: 'stretch'}}>
              {!isLast && (
                <span
                  aria-hidden="true"
                  style={{
                    position: 'absolute',
                    left: connectorLeft,
                    top: size.circle + 2,
                    bottom: -(size.gap + 2),
                    width: 1.5,
                    background: isDone ? '#bbf7d0' : '#e2e8f0',
                  }}
                />
              )}
              <span
                className={`r1-v-num${isDone ? ' done' : isRej ? ' rejected' : isNow ? ' active-blue' : ' waiting-hollow'}`}
                style={{width: size.circle, height: size.circle, marginTop: 1, position: 'relative', zIndex: 1}}
              >
                {isDone ? (
                  <Check size={size.icon} strokeWidth={3} />
                ) : isRej ? (
                  <X size={size.icon} strokeWidth={3} />
                ) : isNow ? (
                  <span style={{width: size.dot, height: size.dot, borderRadius: '50%', background: '#2563eb'}} />
                ) : null}
              </span>
            </div>

            <div style={{flex: 1, minWidth: 0, lineHeight: compact ? 1.35 : undefined}}>
              <div style={{fontSize: size.name, fontWeight: 600, color: '#0f172a'}}>
                {nameOf(step)}
                {isMyTurn(step) ? ' (you)' : ''}
              </div>
              <div
                style={{
                  fontSize: size.line,
                  marginTop: compact ? 1 : 2,
                  color: isDone ? '#15803d' : isRej ? '#dc2626' : isNow ? '#2563eb' : '#64748b',
                  fontWeight: isDone || isNow || isRej ? 500 : 400,
                }}
              >
                {line}
              </div>
              {note && !notSubmitted && (
                <div
                  className="approval-chain-note"
                  style={{
                    marginTop: compact ? 4 : 8,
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
  );
}
