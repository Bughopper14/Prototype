/**
 * The audit trail from the server (crm_application_activity_logs), and the per-browser "seen" markers of the notifications.
 * The server logs every change itself, also what a save of the FAP form, the Pre-analysis form or the legal data changed.
 */
import {api} from '@/shared/lib/api';
import {resolveSubSectionName} from './sub-section';
import {SystemActivity} from './types';

/** Fired after the feed changed (an activity was recorded). */
export const ACTIVITY_EVENT = 'crm-activity-state-change';

/** Every change row names its section and sub section, so the cards can show Bagian › Sub Section › Kolom. */
function normalize(a: SystemActivity): SystemActivity {
  if (!a.changes?.length) return a;
  return {
    ...a,
    changes: a.changes.map(ch => ({
      ...ch,
      section: ch.section || a.section,
      subSection: ch.subSection || resolveSubSectionName(ch.field || ch.label, ch.section || a.section),
    })),
  };
}

/** Activity page: newest entries of every application. */
export async function fetchActivities(): Promise<SystemActivity[]> {
  const rows: SystemActivity[] = await api('/activity');
  return rows.map(normalize);
}

/** Activity tab: entries of one application. */
export async function fetchApplicationActivities(applicationId: string): Promise<SystemActivity[]> {
  const rows: SystemActivity[] = await api(`/applications/${applicationId}/activity`);
  return rows.map(normalize);
}
