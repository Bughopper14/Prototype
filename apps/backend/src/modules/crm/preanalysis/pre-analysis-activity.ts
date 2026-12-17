/** What changed in a Pre-Analysis, field by field, for the Activity tab. */
import {screenOfForm} from '@liugong/shared';
import type {Actor} from '../../users/auth/session';
import {ACTIVITY_ITEM, recordActivity} from '../activity/activity-log';
import {paDocumentSections} from './comparison/pa-doc-fields';

/**
 * The fields are the pieces of the printed Pre-analysis (pa-doc-fields), so every field of the form counts, with the label and value as the
 * document shows them.
 */
export function changedFields(before: any, after: any) {
  const fields = (form: any) =>
    new Map(
      paDocumentSections(form || {}).flatMap(s =>
        s.pieces.filter(p => !p.printedLabel && p.kind !== 'fixed').map(p => [p.key, {label: p.label, section: s.title, text: p.text.trim()}] as const),
      ),
    );
  const old = fields(before);
  const now = fields(after);
  return [...new Set([...old.keys(), ...now.keys()])].flatMap(key => {
    const o = old.get(key)?.text ?? '';
    const n = now.get(key)?.text ?? '';
    if (o === n) return [];
    const f = (now.get(key) ?? old.get(key))!;
    return [{section: ACTIVITY_ITEM.preAnalysis.section, subSection: f.section, field: key, label: f.label, oldValue: o || '(empty)', newValue: n || '(empty)'}];
  });
}

/** The code of the stage that shows the Pre-Analysis form. */
export function preAnalysisStageOf(app: any): string | null {
  return ((app?.workflow?.stages || []) as any[]).find(st => screenOfForm(st.formCode) === 'PRE_ANALYSIS')?.code ?? null;
}

/**
 * Writes a change of the form to the Activity tab ("Pre Analysis Form saved: 2 fields changed"). A save that changed nothing is not recorded.
 * The save is committed already: a failure here is only logged.
 */
export async function recordPreAnalysisChanges(id: string, app: any, before: any, after: any, actor: Actor, what = 'saved') {
  try {
    const changes = changedFields(before, after);
    if (!changes.length) return;
    const short = (v: string) => (v.length > 80 ? `${v.slice(0, 80)}...` : v);
    await recordActivity(
      {
        applicationId: id,
        stageCode: preAnalysisStageOf(app),
        ...ACTIVITY_ITEM.preAnalysis,
        actionType: 'UPDATE',
        title: `${ACTIVITY_ITEM.preAnalysis.section} ${what}: ${changes.length} ${changes.length === 1 ? 'field' : 'fields'} changed`,
        details: changes.slice(0, 3).map(c => `${c.subSection}, ${c.label}: ${short(c.oldValue)} to ${short(c.newValue)}`).join('; '),
        changes: changes.slice(0, 500),
      },
      actor,
    );
  } catch (e) {
    console.error('Activity log failed:', (e as Error).message);
  }
}
