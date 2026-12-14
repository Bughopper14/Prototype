import type {Pool} from 'mysql2/promise';
import {CRM} from '../../../core/db/crm-tables';
import {Problem} from '../../../core/domain';
import type {Actor} from '../../../core/http/session-port';

export const APPLICATION_ADMIN_VIEW_AUTHORITY = 'CRM_APPLICATION_VIEW_ALL';
export const APPLICATION_VIEW_AUTHORITIES = ['CRM_APPLICATION_VIEW', APPLICATION_ADMIN_VIEW_AUTHORITY] as const;

export function actorHasAuthority(actor: Actor | undefined | null, authorityName: string): boolean {
  return Boolean(actor?.authorities?.includes(authorityName));
}

export type VisibleApplicationRow = {
  id: string;
  workflow_freeze_id?: string | null;
  created_by?: number | null;
  mkt_pic_id?: number | null;
};

export function actorHasApplicationAdminView(actor?: Actor | null): boolean {
  return actorHasAuthority(actor, APPLICATION_ADMIN_VIEW_AUTHORITY);
}

/**
 * Filters applications visible to `actor`:
 * 1. Actors holding `CRM_APPLICATION_VIEW_ALL` see all applications.
 * 2. Otherwise the actor sees an application if they are:
 *    - its creator (`created_by`),
 *    - its assigned Marketing PIC (`mkt_pic_id`), or
 *    - an approver holding any approval authority configured across any scope/layer of its frozen workflow
 *      (or linked to an approval step via `approver_user_id` / `decided_by_user_id` / step `authority_name`).
 */
export async function filterVisibleApplications<T extends VisibleApplicationRow>(
  pool: Pool,
  actor: Actor | undefined | null,
  apps: readonly T[],
  options?: {viewAllAuthority?: string | null},
): Promise<T[]> {
  if (!apps.length) return [];
  const viewAllAuth = options?.viewAllAuthority === undefined ? APPLICATION_ADMIN_VIEW_AUTHORITY : options.viewAllAuthority;
  if (!actor || (viewAllAuth && actorHasAuthority(actor, viewAllAuth))) return [...apps];

  const uid = Number.isInteger(actor.portalUserId) && Number(actor.portalUserId) > 0 ? Number(actor.portalUserId) : null;
  const actorAuths = [...new Set((actor.authorities || []).map(a => String(a || '').trim()).filter(Boolean))];

  const visibleIds = new Set<string>();
  const remaining: T[] = [];

  for (const app of apps) {
    const createdBy = app.created_by === null || app.created_by === undefined ? null : Number(app.created_by);
    const mktPicId = app.mkt_pic_id === null || app.mkt_pic_id === undefined ? null : Number(app.mkt_pic_id);
    if (uid !== null && (createdBy === uid || mktPicId === uid)) {
      visibleIds.add(app.id);
    } else {
      remaining.push(app);
    }
  }

  if (remaining.length && actorAuths.length) {
    const freezeIds = [
      ...new Set(remaining.map(a => a.workflow_freeze_id).filter((id): id is string => Boolean(id))),
    ];
    if (freezeIds.length) {
      const [wfRows] = await pool.query<any[]>(
        `SELECT DISTINCT a.workflow_freeze_id
         FROM ${CRM.frozenWorkflowApprovalAssignments} a
         JOIN ${CRM.frozenApprovalLevels} l ON l.approval_freeze_id = a.approval_freeze_id
         WHERE a.workflow_freeze_id IN (?)
           AND l.is_pic_marketing = 0
           AND l.authority_name IN (?)`,
        [freezeIds, actorAuths],
      );
      const matchedFreezes = new Set((wfRows || []).map(r => String(r.workflow_freeze_id)));
      for (const app of remaining) {
        if (app.workflow_freeze_id && matchedFreezes.has(String(app.workflow_freeze_id))) {
          visibleIds.add(app.id);
        }
      }
    }
  }

  const stillRemainingIds = remaining.filter(a => !visibleIds.has(a.id)).map(a => a.id);
  if (stillRemainingIds.length && (uid !== null || actorAuths.length)) {
    const clauses: string[] = [];
    const params: any[] = [stillRemainingIds];
    if (uid !== null) {
      clauses.push('s.approver_user_id = ? OR s.decided_by_user_id = ?');
      params.push(uid, uid);
    }
    if (actorAuths.length) {
      clauses.push("(s.status <> 'CANCELLED' AND s.is_pic_marketing = 0 AND s.authority_name IN (?))");
      params.push(actorAuths);
    }
    if (clauses.length) {
      const [stepRows] = await pool.query<any[]>(
        `SELECT DISTINCT s.application_id
         FROM ${CRM.applicationApprovalSteps} s
         WHERE s.application_id IN (?)
           AND (${clauses.join(' OR ')})`,
        params,
      );
      for (const r of stepRows || []) {
        if (r.application_id) visibleIds.add(String(r.application_id));
      }
    }
  }

  return apps.filter(a => visibleIds.has(a.id));
}

/**
 * The same rule as filterVisibleApplications, as one SQL condition on crm_applications (table alias `alias`, which must
 * not be deleted-filtered here: add `alias.deleted_at IS NULL` yourself). Use it in a WHERE or an EXISTS so no list of
 * applications has to be loaded first. Placeholders are filled from `params`; run it with pool.query (not execute).
 */
export function visibleApplicationSql(actor: Actor | undefined | null, alias = 'a'): {sql: string; params: any[]} {
  if (!actor || actorHasApplicationAdminView(actor)) return {sql: '1=1', params: []};
  const uid = Number.isInteger(actor.portalUserId) && Number(actor.portalUserId) > 0 ? Number(actor.portalUserId) : null;
  const auths = [...new Set((actor.authorities || []).map(a => String(a || '').trim()).filter(Boolean))];
  const any: string[] = [];
  const params: any[] = [];
  if (uid !== null) {
    any.push(`${alias}.created_by = ? OR ${alias}.mkt_pic_id = ?`);
    params.push(uid, uid);
  }
  if (auths.length) {
    any.push(
      `${alias}.workflow_freeze_id IN (SELECT w.workflow_freeze_id FROM ${CRM.frozenWorkflowApprovalAssignments} w
         JOIN ${CRM.frozenApprovalLevels} l ON l.approval_freeze_id = w.approval_freeze_id
         WHERE l.is_pic_marketing = 0 AND l.authority_name IN (?))`,
    );
    params.push(auths);
  }
  const stepClauses: string[] = [];
  if (uid !== null) {
    stepClauses.push('s.approver_user_id = ? OR s.decided_by_user_id = ?');
    params.push(uid, uid);
  }
  if (auths.length) {
    stepClauses.push("(s.status <> 'CANCELLED' AND s.is_pic_marketing = 0 AND s.authority_name IN (?))");
    params.push(auths);
  }
  if (stepClauses.length) {
    any.push(
      `${alias}.id IN (SELECT s.application_id FROM ${CRM.applicationApprovalSteps} s WHERE ${stepClauses.join(' OR ')})`,
    );
  }
  if (!any.length) return {sql: '1=0', params: []};
  return {sql: `(${any.join(' OR ')})`, params};
}

export async function visibleApplicationIdsForActor<T extends VisibleApplicationRow>(
  pool: Pool,
  actor: Actor | undefined | null,
  apps: readonly T[],
): Promise<Set<string>> {
  const visible = await filterVisibleApplications(pool, actor, apps);
  return new Set(visible.map(a => a.id));
}

export async function canActorViewApplication(
  pool: Pool,
  actor: Actor | undefined | null,
  app: VisibleApplicationRow,
): Promise<boolean> {
  const visible = await filterVisibleApplications(pool, actor, [app]);
  return visible.length > 0;
}

export async function assertCanViewApplication(
  pool: Pool,
  actor: Actor | undefined | null,
  app: VisibleApplicationRow | null | undefined,
): Promise<void> {
  if (!app) return;
  if (!(await canActorViewApplication(pool, actor, app))) {
    throw new Problem(
      403,
      'You cannot open this application. Ask its PIC Marketing or an administrator for access.',
      [],
      undefined,
      'APPLICATION_ACCESS_DENIED',
    );
  }
}
