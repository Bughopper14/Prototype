/** What the workflow pages derive from a definition: names, approvals, summaries, what is still missing and what changed. */
import {toCode} from '@liugong/shared';
import {approverLabel, type ApprovalAssignment, type Catalog, type Definition, type Group, type MasterApproval, type Stage} from './api';
import {sortStages, stepsOf} from './definition-ops';

/** One colour per step, used by the step numbers and the stage chips. */
export const STEP_COLORS = ['#002c5f', '#6d28d9', '#c2410c', '#047857', '#be185d', '#0e7490', '#a16207'];
export const STEP_CHIP_TINTS = [
  {bg: '#e8f0fa', fg: '#002c5f'},
  {bg: '#f1ebfe', fg: '#6d28d9'},
  {bg: '#ffedd5', fg: '#c2410c'},
  {bg: '#d1fae5', fg: '#047857'},
  {bg: '#fce7f3', fg: '#be185d'},
  {bg: '#cffafe', fg: '#0e7490'},
  {bg: '#fef3c7', fg: '#a16207'},
];
export const stepColor = (index: number) => STEP_COLORS[index % STEP_COLORS.length];
export const stepChipTint = (index: number) => STEP_CHIP_TINTS[index % STEP_CHIP_TINTS.length];

export const plural = (n: number, noun: string) => `${n} ${noun}${n === 1 ? '' : 's'}`;
export const dateOf = (v: string) => new Date(v).toLocaleDateString('en-GB', {day: 'numeric', month: 'short', year: 'numeric'});
export const timeOf = (v: string) => new Date(v).toLocaleTimeString('en-GB', {hour: '2-digit', minute: '2-digit'});
export const dateTimeOf = (v: string) => `${dateOf(v)}, ${timeOf(v)}`;

/** "A", "A and B", "A, B and C". */
export const listOf = (names: string[]) => (names.length < 2 ? names.join('') : `${names.slice(0, -1).join(', ')} and ${names[names.length - 1]}`);

/* ---------- names ---------- */

export const teamName = (catalog: Catalog, code?: string | null) => (code ? (catalog.departments.find(d => d.code === code)?.name ?? code) : '');
export const formName = (catalog: Catalog, code?: string | null) => (code ? (catalog.forms.find(f => f.code === code)?.name ?? code) : '');
export const docName = (catalog: Catalog, code: string) => catalog.documents.find(d => d.code === code)?.name ?? code;
export const stagesOf = (def: Definition, groupKey: string) => sortStages(def.stages.filter(s => s.groupKey === groupKey));

/** The team(s) that work on a group: the departments of its stages. */
export function groupTeams(def: Definition, catalog: Catalog, groupKey: string) {
  return listOf([...new Set(stagesOf(def, groupKey).map(s => teamName(catalog, s.departmentCode)).filter(Boolean))]);
}

/** Every stage with the number of the step it is in, in running order. */
export function orderedStages(def: Definition): {stage: Stage; group: Group; stepIndex: number}[] {
  return stepsOf(def).flatMap((step, stepIndex) => step.groups.flatMap(group => stagesOf(def, group.key).map(stage => ({stage, group, stepIndex}))));
}

/* ---------- approvals ---------- */

export type ApprovalTarget =
  | {scope: 'GROUP'; groupKey: string}
  | {scope: 'STAGE'; stageKey: string}
  | {scope: 'SECTION'; stageKey: string; sectionCode: string}
  | {scope: 'DOCUMENT'; stageKey: string; documentCode: string};

const matches = (a: ApprovalAssignment, t: ApprovalTarget) =>
  a.scope === t.scope &&
  (t.scope === 'GROUP'
    ? a.groupKey === t.groupKey
    : t.scope === 'STAGE'
      ? a.stageKey === t.stageKey
      : t.scope === 'SECTION'
        ? a.stageKey === t.stageKey && a.sectionCode === t.sectionCode
        : a.stageKey === t.stageKey && a.documentCode === t.documentCode);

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

/** Can this place have an approval? A form or section only when it is flagged is_approval in the masters; a group, a stage without a form and any document always can. */
export function canHaveApproval(def: Definition, catalog: Catalog, t: ApprovalTarget): boolean {
  if (t.scope === 'GROUP') return true;
  if (t.scope === 'STAGE') {
    const form = def.stages.find(s => s.key === t.stageKey)?.formCode;
    return !form || !!catalog.forms.find(f => f.code === form)?.isApproval;
  }
  if (t.scope === 'SECTION') return !!catalog.sections.find(s => s.code === t.sectionCode)?.isApproval;
  return !!catalog.documents.find(d => d.code === t.documentCode);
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

export const levelChain = (approval: MasterApproval) => levelsOf(approval).map(l => l.authorities.join(' & ')).join(' → ');

export const approvalSummary = (catalog: Catalog, code: string) => {
  const found = catalog.approvals.find(a => a.code === code);
  if (!found) return code;
  const chain = levelChain(found);
  return chain || found.name;
};

export const approvalName = (catalog: Catalog, code: string) => catalog.approvals.find(a => a.code === code)?.name ?? code;

/** The approvals that finish a step, in words: of its groups, else of its stages. */
export function stepApprovalNames(def: Definition, catalog: Catalog, groups: Group[]): string[] {
  const keys = new Set(groups.map(g => g.key));
  const ofGroups = def.approvals.filter(a => a.scope === 'GROUP' && a.groupKey && keys.has(a.groupKey));
  const stageKeys = new Set(def.stages.filter(s => keys.has(s.groupKey)).map(s => s.key));
  const ofStages = def.approvals.filter(a => a.scope === 'STAGE' && a.stageKey && stageKeys.has(a.stageKey));
  return [...new Set([...ofGroups, ...ofStages].map(a => approvalSummary(catalog, a.approvalCode)))];
}

/** Does anybody approve this group: the group itself, or one of its stages or form sections? */
export function groupIsApproved(def: Definition, groupKey: string) {
  const stageKeys = new Set(def.stages.filter(s => s.groupKey === groupKey).map(s => s.key));
  return def.approvals.some(a => (a.scope === 'GROUP' && a.groupKey === groupKey) || ((a.scope === 'STAGE' || a.scope === 'SECTION') && !!a.stageKey && stageKeys.has(a.stageKey)));
}

/* ---------- progress and checks ---------- */

export const requiredCount = (def: Definition, stageKey: string) => def.fields.filter(f => f.stageKey === stageKey && f.mandatory).length;
export const documentsOf = (def: Definition, stageKey: string) => def.documents.filter(d => d.stageKey === stageKey);
/** A stage is set up when it asks for something: a required field or a document. */
export const stageDone = (def: Definition, stageKey: string) => requiredCount(def, stageKey) > 0 || documentsOf(def, stageKey).length > 0;

export type Todo = {message: string; crumb: string; step: 1 | 2 | 3; stageKey?: string};

/** `blocking`: the workflow cannot be set active. `warnings`: worth fixing, but it can still be activated. */
export function checkWorkflow(name: string, def: Definition): {blocking: Todo[]; warnings: Todo[]} {
  const blocking: Todo[] = [];
  const warnings: Todo[] = [];
  if (!name.trim()) blocking.push({message: 'The workflow has no name', crumb: 'Name', step: 1});
  if (!def.groups.length || !def.stages.length) blocking.push({message: 'Add at least one step', crumb: 'Process order', step: 2});
  const steps = stepsOf(def);
  steps.forEach((step, i) => {
    for (const g of step.groups) {
      const crumb = `Process order › Step ${i + 1}`;
      if (!def.stages.some(s => s.groupKey === g.key)) blocking.push({message: `Step ${i + 1} (${g.name}) has no form or stage`, crumb, step: 2});
      else if (!groupIsApproved(def, g.key)) warnings.push({message: `Nobody approves step ${i + 1} (${g.name})`, crumb, step: 2});
    }
  });
  for (const {stage, stepIndex} of orderedStages(def)) {
    if (!stage.departmentCode) blocking.push({message: `${stage.name} has no team`, crumb: `Process order › Step ${stepIndex + 1}`, step: 2});
    if (!stageDone(def, stage.key)) warnings.push({message: `${stage.name} has no required fields or documents`, crumb: `Set up each stage › ${stage.name}`, step: 3, stageKey: stage.key});
  }
  for (const [list, noun] of [[def.groups, 'steps'], [def.stages, 'stages']] as const) {
    const codes = list.map(x => toCode(x.name));
    for (const code of new Set(codes.filter((c, i) => codes.indexOf(c) !== i))) {
      blocking.push({message: `Two ${noun} have the same name (${list.find(x => toCode(x.name) === code)!.name})`, crumb: 'Process order', step: 2});
    }
  }
  return {blocking, warnings};
}

export type Draft = {name: string; description: string; def: Definition};
export const emptyDraft = (): Draft => ({name: '', description: '', def: {groups: [], stages: [], fields: [], documents: [], approvals: []}});

/** How many things differ between the saved workflow and what is on screen. */
export function changeCount(saved: Draft, now: Draft): number {
  let n = Number(saved.name.trim() !== now.name.trim()) + Number(saved.description.trim() !== now.description.trim());
  const compare = <T,>(a: T[], b: T[], key: (t: T) => string, value: (t: T) => unknown[]) => {
    const old = new Map(a.map(t => [key(t), JSON.stringify(value(t))]));
    const cur = new Map(b.map(t => [key(t), JSON.stringify(value(t))]));
    for (const [k, v] of cur) if (old.get(k) !== v) n += 1;
    for (const k of old.keys()) if (!cur.has(k)) n += 1;
  };
  const a = saved.def;
  const b = now.def;
  compare(a.groups, b.groups, g => g.key, g => [g.name, g.order]);
  compare(a.stages, b.stages, s => s.key, s => [s.name, s.groupKey, s.order, s.departmentCode ?? null, s.formCode ?? null]);
  compare(a.fields, b.fields, f => `${f.stageKey}|${f.code}`, f => [f.mandatory]);
  compare(a.documents, b.documents, d => `${d.stageKey}|${d.documentCode}`, d => [d.isDefault, d.isMandatory]);
  compare(a.approvals, b.approvals, x => `${x.scope}|${x.groupKey ?? ''}|${x.stageKey ?? ''}|${x.sectionCode ?? ''}|${x.documentCode ?? ''}`, x => [x.approvalCode]);
  return n;
}
