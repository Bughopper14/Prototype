import crypto from 'node:crypto';
import {COMPARISON_SECTION, DEED_SECTION, PA_COMPARISON_SECTION, screenOfForm} from '@liugong/shared';
import type {PoolConnection} from 'mysql2/promise';
import {CRM} from '../../../core/db/crm-tables';
import {placeholders} from '../../../core/db/placeholders';
import {pool} from '../../../core/db/pool';
import type {Actor} from '../../../core/http/session-port';
import {actorHasApplicationAdminView, visibleApplicationIdsForActor} from '../applications/application-visibility';
import {PA_DOCUMENT} from '../applications/constants';

/** The items of the audit trail: the tab of the application where it happened (the ids are the screen's tab ids). */
export const ACTIVITY_ITEM = {
  form: {section: 'FAP Form', tabIndex: 0},
  preAnalysis: {section: 'Pre Analysis Form', tabIndex: 8},
  stakeholders: {section: 'Stakeholders', tabIndex: 1},
  legal: {section: 'Legal', tabIndex: 5},
  comparison: {section: 'Document Comparison', tabIndex: 6},
  paComparison: {section: 'Pre-analysis Document Comparison', tabIndex: 6},
  checklist: {section: 'Document Checklist', tabIndex: 9},
  approvals: {section: 'Approvals', tabIndex: 10},
} as const;

/** The signed FAP and the signed Pre-analysis belong to their Document Comparison, every other document to the Document Checklist. */
export const itemOfDocument = (documentCode?: string | null) => {
  const code = String(documentCode || '').toUpperCase();
  return code === 'FAP' ? ACTIVITY_ITEM.comparison : code === PA_DOCUMENT ? ACTIVITY_ITEM.paComparison : ACTIVITY_ITEM.checklist;
};

/** The item of an approval round: the deed, comparison or document it is about; a stage or group is on the Approvals tab. */
export function itemOfScope(scope: string, sectionCode?: string | null) {
  if (scope === 'SECTION' && sectionCode === DEED_SECTION) return ACTIVITY_ITEM.legal;
  if (scope === 'SECTION' && sectionCode === COMPARISON_SECTION) return ACTIVITY_ITEM.comparison;
  if (scope === 'SECTION' && sectionCode === PA_COMPARISON_SECTION) return ACTIVITY_ITEM.paComparison;
  if (scope === 'DOCUMENT') return ACTIVITY_ITEM.checklist;
  return ACTIVITY_ITEM.approvals;
}

/** Who did it: the signed-in user (actor_user_id refers to the users table's id). */
export type ActivityActor = {
  portalUserId?: number;
  name?: string;
  username?: string;
  role?: string;
  displayRole?: string;
};

export type ActivityEntry = {
  applicationId: string;
  stageCode?: string | null;
  section?: string | null;
  tabIndex?: number | null;
  actionType: string;
  title: string;
  details?: string | null;
  previousStatus?: string | null;
  newStatus?: string | null;
  /** Field changes (array) for the feed, or the deed approval record ({deedId, ...}) for DEED_* rows. */
  changes?: unknown;
};

/** Action types of deed approval rows; their changes_json holds {deedId, deedNumber, action, status, comments}. */
export const DEED_APPROVAL_ACTIONS = ['DEED_SUBMIT', 'DEED_APPROVE', 'DEED_REJECT', 'DEED_REMARKS'];

const cut = (v: unknown, n: number) => (v === undefined || v === null ? null : String(v).slice(0, n));

function parseJson(value: unknown) {
  if (value === null || value === undefined) return null;
  if (typeof value === 'object') return value;
  try {
    return JSON.parse(String(value));
  } catch {
    return null;
  }
}

/** Appends an entry to the activity log (the field changes or the deed review record go to changes_json). */
/** `db` is the connection of the caller's transaction (the entry commits with it); without it the pool is used. */
export async function logActivity(entry: ActivityEntry, actor: ActivityActor, db: Pick<PoolConnection, 'execute'> = pool) {
  const userId = Number(actor.portalUserId);
  await db.execute(
    `INSERT INTO ${CRM.applicationActivityLogs}
       (id,application_id,stage_code,section_name,tab_index,action_type,title,details,previous_status,new_status,
        changes_json,actor_user_id,actor_name,actor_role)
     VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?)`,
    [
      crypto.randomUUID(),
      entry.applicationId,
      cut(entry.stageCode, 50),
      cut(entry.section, 100),
      Number.isInteger(entry.tabIndex) ? (entry.tabIndex as number) : null,
      cut(entry.actionType, 50),
      cut(entry.title, 255),
      entry.details ?? null,
      cut(entry.previousStatus, 60),
      cut(entry.newStatus, 60),
      entry.changes === undefined || entry.changes === null ? null : JSON.stringify(entry.changes),
      Number.isInteger(userId) && userId > 0 ? userId : null,
      cut(actor.name || actor.username || 'User', 150),
      cut(actor.displayRole || actor.role || 'USER', 30),
    ],
  );
}

/** Logs the entry without ever failing the action that triggered it: that action is already committed. */
export async function recordActivity(entry: ActivityEntry, actor: ActivityActor, db?: Pick<PoolConnection, 'execute'>) {
  try {
    await logActivity(entry, actor, db);
  } catch (e) {
    console.error('Activity log failed:', (e as Error).message);
  }
}

/** Newest entries first, for the Activity page (filtered by applications visible to `actor`) or one application's Activity tab. */
export async function activityFeed(options: {applicationId?: string; limit?: number; actor?: Actor} = {}) {
  const limit = Math.min(Math.max(Number(options.limit) || 200, 1), 500);
  let whereSql = '';
  let params: any[] = [];
  if (options.applicationId) {
    whereSql = 'WHERE l.application_id=?';
    params = [options.applicationId];
  } else if (options.actor && !actorHasApplicationAdminView(options.actor)) {
    const [apps] = await pool.query<any[]>(
      `SELECT id,workflow_freeze_id,created_by,mkt_pic_id FROM ${CRM.applications} WHERE deleted_at IS NULL`,
    );
    const visibleIds = [...(await visibleApplicationIdsForActor(pool, options.actor, apps))];
    if (!visibleIds.length) return [];
    whereSql = `WHERE l.application_id IN (${visibleIds.map(() => '?').join(',')})`;
    params = visibleIds;
  }
  const [rows] = await pool.query<any[]>(
    `SELECT l.*,p.company_name,a.application_number,a.workflow_freeze_id
     FROM ${CRM.applicationActivityLogs} l
     JOIN ${CRM.applications} a ON a.id=l.application_id AND a.deleted_at IS NULL
     LEFT JOIN ${CRM.fapApplicationProfiles} p ON p.application_id=a.id
     ${whereSql}
     ORDER BY l.action_timestamp DESC,l.id LIMIT ${limit}`,
    params,
  );
  const stageOf = await stagesOfEntries(rows);
  return rows.map(r => {
    const changes = parseJson(r.changes_json);
    const stage = stageOf(r);
    return {
      id: r.id,
      applicationId: r.application_id,
      applicationNumber: r.application_number ?? null,
      companyName: r.company_name || '',
      stage: stage?.code ?? null,
      stageName: stage?.name ?? null,
      stageOrder: stage?.order ?? null,
      section: r.section_name || '',
      tabIndex: r.tab_index,
      actionType: r.action_type,
      title: r.title || '',
      details: r.details || '',
      changes: Array.isArray(changes) ? changes : undefined,
      previousStatus: r.previous_status,
      newStatus: r.new_status,
      actionBy: r.actor_name,
      userRole: r.actor_role,
      timestamp: new Date(r.action_timestamp).toISOString(),
    };
  });
}

/** Items that belong to a form even when their entry names no stage (a scan made while filling in the form). */
const FAP_FORM_ITEMS: string[] = [ACTIVITY_ITEM.form, ACTIVITY_ITEM.stakeholders, ACTIVITY_ITEM.legal, ACTIVITY_ITEM.comparison].map(i => i.section);

/**
 * The stage of an entry, in the workflow of its application: the one it names, else the stage whose form its item or tab belongs to. A
 * decision about a whole group has none.
 */
async function stagesOfEntries(rows: any[]) {
  const freezes = [...new Set(rows.map(r => r.workflow_freeze_id).filter(Boolean))];
  const [stages] = freezes.length
    ? await pool.query<any[]>(
        `SELECT s.workflow_freeze_id,s.code,s.name,s.form_code FROM ${CRM.frozenWorkflowStages} s
         JOIN ${CRM.frozenWorkflowStageGroups} g ON g.workflow_freeze_id=s.workflow_freeze_id AND g.code=s.group_code
         WHERE s.workflow_freeze_id IN (?) ORDER BY s.workflow_freeze_id,g.sort_order,s.sort_order,s.name`,
        [freezes],
      )
    : [[] as any[]];
  return (r: any) => {
    const mine = (stages as any[]).filter(s => s.workflow_freeze_id === r.workflow_freeze_id);
    const ofForm = (screen: string) => mine.find(s => screenOfForm(s.form_code) === screen);
    const found = r.stage_code
      ? mine.find(s => s.code === r.stage_code)
      : r.tab_index === 8
        ? ofForm('PRE_ANALYSIS')
        : FAP_FORM_ITEMS.includes(r.section_name) || [0, 1, 5].includes(r.tab_index)
          ? ofForm('FAP')
          : undefined;
    return found ? {code: found.code as string, name: found.name as string, order: mine.indexOf(found)} : null;
  };
}

/** Approval history of each deed of an application, oldest first (deed id → entries). */
export async function deedHistory(applicationId: string) {
  const [rows] = await pool.query<any[]>(
    `SELECT action_type,changes_json,actor_name,action_timestamp FROM ${CRM.applicationActivityLogs}
     WHERE application_id=? AND action_type IN (${placeholders(DEED_APPROVAL_ACTIONS.length)})
     ORDER BY action_timestamp,id`,
    [applicationId, ...DEED_APPROVAL_ACTIONS],
  );
  const history = new Map<string, any[]>();
  for (const r of rows) {
    const c: any = parseJson(r.changes_json);
    if (!c?.deedId) continue;
    if (!history.has(c.deedId)) history.set(c.deedId, []);
    history.get(c.deedId)!.push({
      action: c.action,
      status: c.status,
      comments: c.comments || '',
      actor: r.actor_name,
      at: new Date(r.action_timestamp).toISOString(),
    });
  }
  return history;
}
