/** Explanation for items reopened from above (e.g. Group/Stage rejection), never for direct rejections on the item itself. */
import {rejectedPart, reopenCauses, stageTitle, type Step} from '@/modules/crm/applications/components/workspace/approval-shared';
import {ChevronDown} from 'lucide-react';
import {useState} from 'react';

export function ReopenedDetails({
  steps,
  past,
  stage,
  actionLabel,
  nextRound,
  flush,
}: {
  steps: Step[];
  past?: boolean;
  stage?: string;
  actionLabel?: string;
  nextRound?: number;
  flush?: boolean;
}) {
  const causes = reopenCauses(steps);
  if (!causes.length) return null;

  const targetText = stage ? stageTitle(stage) : actionLabel || '';
  const roundSuffix = nextRound ? ` to start Round ${nextRound}` : '';
  const actionText = targetText
    ? `Submit ${targetText} again${roundSuffix}.`
    : `Needs to be submitted again${roundSuffix}.`;

  return (
    <div
      className="r1-reopened-disclosure is-open"
      style={flush ? {marginTop: 0, border: 0, borderRadius: 0, background: 'transparent'} : undefined}
    >
      {causes.map(c => {
        const reason = String(c.remarks || '')
          .replace(/<[^>]*>/g, '')
          .replace(/&nbsp;/gi, ' ')
          .trim();
        const decidedOn = c.decidedAt
          ? new Date(c.decidedAt).toLocaleString('en-GB', {day: '2-digit', month: 'short', hour: '2-digit', minute: '2-digit'})
          : '';
        return (
          <div key={`${c.name}-${c.decidedAt}`} className="r1-reopened-body" style={{borderTop: 0, paddingLeft: 12}}>
            <div className="r1-reopened-meta" style={{fontWeight: 700, color: '#991b1b'}}>
              {rejectedPart(c)} was rejected by {c.by}{decidedOn ? ` on ${decidedOn}` : ''}
            </div>
            {reason && <div className="r1-reopened-quote">“{reason}”</div>}
            {!past && <div className="r1-reopened-again">{actionText}</div>}
          </div>
        );
      })}
    </div>
  );
}

export function ReopenedNotice({
  steps,
  past,
  stage,
  actionLabel,
  nextRound,
  pillLabel,
}: {
  steps: Step[];
  past?: boolean;
  stage?: string;
  actionLabel?: string;
  nextRound?: number;
  pillLabel?: string;
}) {
  const [open, setOpen] = useState(false);
  const causes = reopenCauses(steps);
  if (!causes.length) return null;

  const c = causes[0];
  const label = pillLabel || `Rejected by ${c.by} (${rejectedPart(c)})`;

  return (
    <div style={{marginTop: 6}}>
      <button
        type="button"
        className="doc-inspect-pill is-rejected"
        aria-expanded={open}
        onClick={e => {
          e.stopPropagation();
          setOpen(v => !v);
        }}
        style={{border: 0, cursor: 'pointer', display: 'inline-flex', alignItems: 'center', gap: 5, fontFamily: 'inherit'}}
      >
        <span>• {label}</span>
        <ChevronDown size={13} style={{transform: open ? 'rotate(180deg)' : 'none', transition: 'transform 0.16s ease'}} />
      </button>
      {open && <ReopenedDetails steps={steps} past={past} stage={stage} actionLabel={actionLabel} nextRound={nextRound} />}
    </div>
  );
}
