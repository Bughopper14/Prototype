/**
 * ScopeFilter: the form and section filter of Master Data > Form Field Rules.
 * A checklist: ticking a form ticks all its sections; a double click turns a form or a section into an exclusion (a cross).
 * Nothing ticked and nothing crossed means everything. Only ticked sections are shown; with only crosses, everything except those.
 */
import {Check, Minus, X} from 'lucide-react';
import {useRef, useState} from 'react';
import {useClickOutside, useExclusivePopover} from '@/shared/lib/useClickOutside';
import {useEscapeKey} from '@/shared/lib/useEscapeKey';
import {useViewportPopoverPosition} from '@/shared/lib/useViewportPopoverPosition';
import '@/shared/ui/filters.css';

export type ScopeMark = 'in' | 'out';
export type ScopeForm = {code: string; name: string; sections: {code: string; name: string}[]};
/** section code -> mark; a section without a mark is neither ticked nor crossed */
export type ScopeMarks = Record<string, ScopeMark>;

/** Whether a section passes the filter. */
export function sectionPasses(marks: ScopeMarks, sectionCode: string) {
  const values = Object.values(marks);
  if (!values.length) return true;
  const mark = marks[sectionCode];
  if (mark === 'out') return false;
  return values.includes('in') ? mark === 'in' : true;
}

export function ScopeFilter({forms, marks, onChange}: {forms: ScopeForm[]; marks: ScopeMarks; onChange: (marks: ScopeMarks) => void}) {
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);
  const panelRef = useRef<HTMLDivElement>(null);
  const popoverStyle = useViewportPopoverPosition(open, ref, panelRef, {
    fallbackWidth: 340,
    fallbackHeight: 340,
    minHeight: 200,
  });
  useClickOutside(ref, () => setOpen(false), open);
  useEscapeKey(() => setOpen(false), open);
  useExclusivePopover(open, () => setOpen(false));

  const ins = Object.values(marks).filter(m => m === 'in').length;
  const outs = Object.values(marks).filter(m => m === 'out').length;
  const text = !ins && !outs ? 'All forms and sections' : [ins && `${ins} included`, outs && `${outs} excluded`].filter(Boolean).join(', ');

  // one click toggles the tick; a double click always ends on the cross (the two clicks before it cancel each other out)
  const setSections = (codes: string[], mark: ScopeMark | undefined) => {
    const next = {...marks};
    for (const c of codes) {
      if (mark) next[c] = mark;
      else delete next[c];
    }
    onChange(next);
  };
  const clickSections = (codes: string[]) => setSections(codes, codes.every(c => marks[c] === 'in') ? undefined : 'in');
  const crossSections = (codes: string[]) => setSections(codes, 'out');

  const box = (state: ScopeMark | 'some' | undefined) =>
    state === 'in' ? <Check size={12} /> : state === 'out' ? <X size={12} /> : state === 'some' ? <Minus size={12} /> : null;

  return (
    <div className="app-table-select-wrapper" ref={ref}>
      <button
        type="button"
        className={`master-rules-filter master-rules-scope msf-button${ins || outs ? ' is-active' : ''}`}
        aria-expanded={open}
        aria-haspopup="true"
        aria-label="Form and section"
        onClick={() => setOpen(o => !o)}
      >
        {text}
      </button>
      {open && (
        <div ref={panelRef} className="app-branch-dropdown-popover msf-popover-wide" style={popoverStyle}>
          <div className="app-branch-popover-header">
            <span className="app-branch-header-title">Click to include, double click to exclude</span>
          </div>
          <div className="app-branch-list">
            {forms.map(f => {
              const codes = f.sections.map(s => s.code);
              const all = (m: ScopeMark) => codes.every(c => marks[c] === m);
              const state = all('in') ? 'in' : all('out') ? 'out' : codes.some(c => marks[c]) ? 'some' : undefined;
              return (
                <div key={f.code}>
                  <div
                    className={`app-branch-item${state ? ` checked scope-${state}` : ''}`}
                    style={{fontWeight: 600}}
                    onClick={() => clickSections(codes)}
                    onDoubleClick={() => crossSections(codes)}
                  >
                    <span className="app-table-checkbox" aria-hidden style={{display: 'inline-flex', alignItems: 'center', justifyContent: 'center'}}>{box(state)}</span>
                    <span className="msf-option-name">{f.name}</span>
                  </div>
                  {f.sections.map(sec => (
                    <div
                      key={sec.code}
                      className={`app-branch-item${marks[sec.code] ? ` checked scope-${marks[sec.code]}` : ''}`}
                      style={{paddingLeft: 28}}
                      onClick={() => clickSections([sec.code])}
                      onDoubleClick={() => crossSections([sec.code])}
                    >
                      <span className="app-table-checkbox" aria-hidden style={{display: 'inline-flex', alignItems: 'center', justifyContent: 'center'}}>{box(marks[sec.code])}</span>
                      <span className="msf-option-name">{sec.name}</span>
                    </div>
                  ))}
                </div>
              );
            })}
          </div>
          <div className="app-branch-popover-footer">
            <span className="app-branch-count">{text}</span>
            <div className="app-branch-actions">
              <button type="button" className="app-branch-clear-btn" onClick={() => onChange({})}>Clear</button>
              <button type="button" className="app-branch-apply-btn" onClick={() => setOpen(false)}>Done</button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
