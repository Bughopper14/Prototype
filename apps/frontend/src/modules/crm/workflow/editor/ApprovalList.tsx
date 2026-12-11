/**
 * The approval of ONE place, shown where that place is edited: a whole group, one stage, a section of the stage's form, or one document of
 * a stage. The workflow does not build approvals: it points at ONE master approval (made in Master approval, with its levels and the
 * authority of each level). The same approval can be used in many places. Only a place flagged is_approval in the masters can have one.
 */
import {Check, ChevronDown, Plus, Search} from 'lucide-react';
import {useState} from 'react';
import {Modal} from '@/shared/ui/Modal';
import {approverLabel, type ApprovalAssignment, type Catalog, type Definition, type MasterApproval} from '../api';

export type ApprovalTarget =
  | {scope: 'GROUP'; groupKey: string}
  | {scope: 'STAGE'; stageKey: string}
  | {scope: 'SECTION'; stageKey: string; sectionCode: string}
  | {scope: 'DOCUMENT'; stageKey: string; documentCode: string};

export const matches = (a: ApprovalAssignment, t: ApprovalTarget) =>
  a.scope === t.scope &&
  (t.scope === 'GROUP'
    ? a.groupKey === t.groupKey
    : t.scope === 'STAGE'
      ? a.stageKey === t.stageKey
      : t.scope === 'SECTION'
        ? a.stageKey === t.stageKey && a.sectionCode === t.sectionCode
        : a.stageKey === t.stageKey && a.documentCode === t.documentCode);

const WORD = {GROUP: 'the whole group', STAGE: 'this stage', SECTION: 'this section', DOCUMENT: 'this document'} as const;

/** The approval a place points at (an empty code = chosen to need one, but not picked yet). */
export const approvalOf = (def: Definition, t: ApprovalTarget) => def.approvals.find(a => matches(a, t));

/** The definition with this place pointing at `approvalCode` (a place has one approval); null removes it. */
export function setApproval(def: Definition, t: ApprovalTarget, approvalCode: string | null): Definition {
  const others = def.approvals.filter(a => !matches(a, t));
  if (approvalCode === null) return {...def, approvals: others};
  const next: ApprovalAssignment = {
    scope: t.scope,
    groupKey: t.scope === 'GROUP' ? t.groupKey : null,
    stageKey: t.scope === 'GROUP' ? null : t.stageKey,
    sectionCode: t.scope === 'SECTION' ? t.sectionCode : null,
    documentCode: t.scope === 'DOCUMENT' ? t.documentCode : null,
    approvalCode,
  };
  return {...def, approvals: [...others, next]};
}

/** The levels of a master approval grouped: the same level number is approved at the same time, the next number starts after it. */
export function levelsOf(approval: MasterApproval) {
  const out: {levelNo: number; authorities: string[]}[] = [];
  for (const l of [...approval.levels].sort((a, b) => a.levelNo - b.levelNo || approverLabel(a).localeCompare(approverLabel(b)))) {
    const last = out[out.length - 1];
    if (last && last.levelNo === l.levelNo) last.authorities.push(approverLabel(l));
    else out.push({levelNo: l.levelNo, authorities: [approverLabel(l)]});
  }
  return out;
}

/** Can this place have an approval? Only the places flagged is_approval in the masters (a group always can). */
export function canHaveApproval(def: Definition, catalog: Catalog, t: ApprovalTarget): boolean {
  if (t.scope === 'GROUP') return true;
  if (t.scope === 'STAGE') {
    const form = def.stages.find(s => s.key === t.stageKey)?.formCode;
    return !form || !!catalog.forms.find(f => f.code === form)?.isApproval;
  }
  if (t.scope === 'SECTION') return !!catalog.sections.find(s => s.code === t.sectionCode)?.isApproval;
  // a document is dynamic master data and has no flag: any document of the master list can have an approval
  return !!catalog.documents.find(d => d.code === t.documentCode);
}

/** The steps of an approval: Level 1, Level 2, each with vertically stacked pill chips and a `same time` bracket when > 1. */
function StepsList({approval}: {approval: MasterApproval}) {
  return (
    <div className="wf-pick-levels inline">
      {levelsOf(approval).map((layer, i) => (
        <div key={layer.levelNo} className="wf-pick-level-row">
          <span className="wf-pick-level-num">Level {i + 1}</span>
          <div className="wf-pick-level-group">
            <div className="wf-pick-level-chips">
              {layer.authorities.map(a => (
                <span key={a} className="wf-pick-level-chip">
                  {a}
                </span>
              ))}
            </div>
            {layer.authorities.length > 1 && (
              <span className="wf-step-sametime">
                <span className="wf-step-bracket" aria-hidden="true" />
                same time
              </span>
            )}
          </div>
        </div>
      ))}
    </div>
  );
}

export function approvalSummary(approval: MasterApproval): string {
  const layers = levelsOf(approval).map(layer => {
    const a = layer.authorities;
    if (a.length <= 1) return a[0] ?? '';
    if (a.length === 2) return `${a[0]} dan ${a[1]}`;
    return `${a.slice(0, -1).join(', ')} dan ${a[a.length - 1]}`;
  }).filter(Boolean);
  if (layers.length <= 1) return layers[0] ?? '';
  return `${layers.slice(0, -1).join(', ')}, lalu ${layers[layers.length - 1]}`;
}

/**
 * The approval of ONE place: clean row showing its label, assigned approval + approver chain summary (with expandable steps),
 * and Change / Remove or + Add approval layer actions.
 */
export function ApprovalList({def, setDef, catalog, locked, target, title}: {def: Definition; setDef: (d: Definition) => void; catalog: Catalog; locked: boolean; target: ApprovalTarget; title?: string}) {
  const [open, setOpen] = useState(false);
  const [steps, setSteps] = useState(false);
  const mine = approvalOf(def, target);
  const approval = mine?.approvalCode ? catalog.approvals.find(a => a.code === mine.approvalCode) : undefined;
  const eligible = canHaveApproval(def, catalog, target);
  if (locked && !mine) return null;
  if (!eligible && !mine) return null;

  const stepCount = approval ? levelsOf(approval).length : 0;

  return (
    <div className={`wf-apl ${mine ? 'has' : ''}`}>
      <div className="wf-apl-label">{title ?? 'Approval'}</div>
      <div className="wf-apl-row">
        <div className="wf-apl-info">
          {mine ? (
            <>
              <div className="wf-apl-name">
                {approval ? approval.name : mine.approvalCode ? 'This approval no longer exists' : 'Not chosen yet'}
              </div>
              {approval && (
                <button type="button" className="wf-apl-steps-btn" aria-expanded={steps} onClick={() => setSteps(!steps)}>
                  {stepCount} step{stepCount === 1 ? '' : 's'} <ChevronDown size={13} className={steps ? 'up' : ''} />
                </button>
              )}
            </>
          ) : (
            <div className="wf-apl-nobody">Nobody has to approve {WORD[target.scope]}</div>
          )}
        </div>
        <div className="wf-apl-actions">
          {mine ? (
            <>
              <button type="button" className="wf-apl-link primary" onClick={() => setOpen(true)}>
                {locked ? 'View' : 'Change'}
              </button>
              {!locked && (
                <button type="button" className="wf-apl-link muted" onClick={() => setDef(setApproval(def, target, null))}>
                  Remove
                </button>
              )}
            </>
          ) : (
            !locked && (
              <button type="button" className="wf-apl-link add" onClick={() => setOpen(true)}>
                <Plus size={14} /> Add approval layer
              </button>
            )
          )}
        </div>
      </div>
      {mine && approval && steps && <StepsList approval={approval} />}
      {open && <ApprovalPicker def={def} setDef={setDef} catalog={catalog} locked={locked} target={target} onClose={() => setOpen(false)} />}
    </div>
  );
}

/** Choosing the master approval of one place: a list of names; click one to choose it. The steps of an approval open with the small arrow. */
function ApprovalPicker({def, setDef, catalog, locked, target, onClose}: {def: Definition; setDef: (d: Definition) => void; catalog: Catalog; locked: boolean; target: ApprovalTarget; onClose: () => void}) {
  const mine = approvalOf(def, target);
  const [q, setQ] = useState('');
  const [shown, setShown] = useState<string | null>(mine?.approvalCode ?? null);
  const list = catalog.approvals.filter(a => !q.trim() || `${a.name} ${a.levels.map(approverLabel).join(' ')}`.toLowerCase().includes(q.trim().toLowerCase()));
  const pick = (code: string) => {
    if (locked) return;
    setDef(setApproval(def, target, code));
    onClose();
  };
  return (
    <Modal title="Choose an approval" onClose={onClose} className="wf-apl-modal">
      <div className="wf-apl-modal-body">
        <p className="wf-pick-sub">Pick who approves. Choosing one applies it right away.</p>
        <label className="wf-pick-search">
          <Search size={16} />
          <input name="approvalSearch" type="search" value={q} onChange={e => setQ(e.target.value)} placeholder="Search an approval or an authority…" aria-label="Search approvals" autoFocus />
        </label>
        {!catalog.approvals.length && <p className="wf-apl-warn block">No approval exists yet. Make one in Master Approval first.</p>}
        <ul className="wf-pick">
          {list.map(a => {
            const chosen = mine?.approvalCode === a.code;
            const layers = levelsOf(a);
            const isOpen = shown === a.code;
            return (
              <li key={a.code} className={chosen ? 'on' : ''}>
                <div className="wf-pick-row">
                  <button type="button" className="wf-pick-main" disabled={locked} onClick={() => pick(a.code)}>
                    <span className="wf-pick-radio" aria-hidden>
                      {chosen && <Check size={12} />}
                    </span>
                    <b>{a.name}</b>
                  </button>
                  <button type="button" className="wf-pick-toggle" aria-expanded={isOpen} aria-label="Show the steps" title="Show the steps" onClick={() => setShown(isOpen ? null : a.code)}>
                    <span>
                      {layers.length} step{layers.length === 1 ? '' : 's'}
                    </span>
                    <ChevronDown size={15} className={isOpen ? 'up' : ''} />
                  </button>
                </div>
                {isOpen && <StepsList approval={a} />}
              </li>
            );
          })}
          {!list.length && <li className="wf-muted">Nothing matches.</li>}
        </ul>
      </div>
    </Modal>
  );
}
