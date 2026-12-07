import crypto from 'node:crypto';
import {comparisonProfileOfSection, DEED_SECTION} from '@liugong/shared';
import {CRM} from '../../../core/db/crm-tables';
import {pool} from '../../../core/db/pool';
import type {PoolConnection} from 'mysql2/promise';
import type {ActivityActor} from './activity-log';
import {activeOf, authoritiesOfUser, authorityHoldersMap, userDisplayNames} from './users/recipients';
import {placeholders} from '../../../core/db/placeholders';

/** Where a notification is written: the pool, or the connection of the caller's transaction. */
export type Db = Pick<PoolConnection, 'query' | 'execute'>;

export type NotificationType = 'WORKFLOW' | 'DOCUMENT' | 'DEED' | 'COMPARISON' | 'PIC';
export type NotificationAction = 'ACTION' | 'APPROVED' | 'REJECTED' | 'ASSIGNED';

export type NewNotification = {
  applicationId: string;
  stageId?: string | null;
  stageCode?: string | null;
  /** Notification target area (`WORKFLOW`, `DOCUMENT`, `DEED`, `COMPARISON`, `PIC`). */
  type: NotificationType | string;
  /** Notification action (`ACTION`, `APPROVED`, `REJECTED`, `ASSIGNED`). */
  action: NotificationAction | string;
  title: string;
  message: string;
};

type DerivedTarget = {
  tabIndex?: number;
  inboxTab?: 'documents' | 'submit' | 'approvals';
  scopeType?: string | null;
  stageId?: string | null;
  stageCode?: string | null;
  stageName?: string | null;
  documentCode?: string | null;
  checklistId?: string | null;
  stepId?: string | null;
  levelNo?: number | null;
};

function subjectHintFromTitle(title: string): string {
  return String(title || '')
    .replace(/^Waiting for (?:your )?approval:\s*/i, '')
    .replace(/^Legal approved\s+/i, '')
    .replace(/\s*(?:,|\u00b7)\s*level\s+\d+.*$/i, '')
    .replace(/\s+was\s+(?:rejected|approved).*$/i, '')
    .replace(/\s+(?:approved|rejected)(?:\s*—.*)?$/i, '')
    .replace(/\s+stage$/i, '')
    .trim();
}

function levelFromTitle(title: string): number | null {
  const m = String(title || '').match(/\blevel\s+(\d+)\b/i);
  if (!m) return null;
  const n = Number(m[1]);
  return Number.isInteger(n) && n > 0 ? n : null;
}

function pickStep(steps: any[], action: string, levelNo: number | null, predicate: (s: any) => boolean) {
  const matching = steps.filter(predicate);
  if (!matching.length) return null;
  const wantStatus = action === 'ACTION' ? 'PENDING' : action === 'REJECTED' ? 'REJECTED' : 'APPROVED';
  return (
    matching.find(s => s.status === wantStatus && (levelNo === null || Number(s.sort_order) === levelNo)) ||
    matching.find(s => s.status === wantStatus) ||
    matching.find(s => levelNo === null || Number(s.sort_order) === levelNo) ||
    matching[0]
  );
}

/** Resolves `stage_id` (`crm_frozen_workflow_stages.id`) from an explicit `stageId` or `(applicationId, stageCode)`. */
async function resolveNotificationStageId(
  applicationId?: string | null,
  stageId?: string | null,
  stageCode?: string | null,
  db: Db = pool,
): Promise<string | null> {
  if (stageId) return stageId;
  if (!applicationId || !stageCode) return null;
  const [rows] = await db.query<any[]>(
    `SELECT st.id
     FROM ${CRM.frozenWorkflowStages} st
     JOIN ${CRM.applications} a ON a.workflow_freeze_id = st.workflow_freeze_id
     WHERE a.id=? AND st.code=?
     LIMIT 1`,
    [applicationId, stageCode],
  );
  return rows[0]?.id ? String(rows[0].id) : null;
}

/** Reconstructs structured routing targets from `type`, `action`, `stage_id`, and live workflow/checklist records. */
async function enrichNotificationTargets(rows: any[]): Promise<Map<string, DerivedTarget>> {
  const out = new Map<string, DerivedTarget>();
  const appIds = [...new Set(rows.map(r => r.application_id).filter(Boolean).map(String))];
  if (!appIds.length) return out;

  const ph = placeholders(appIds.length);
  const [[stepRows], [docRows], [stageRows], [groupRows]] = await Promise.all([
    pool.query<any[]>(
      `SELECT id, application_id, scope_type, stage_code, group_code, section_code, subject_id,
              document_checklist_id, document_code, status, sort_order
       FROM ${CRM.applicationApprovalSteps}
       WHERE application_id IN (${ph})
       ORDER BY round_no DESC, sort_order ASC`,
      appIds,
    ),
    pool.query<any[]>(
      `SELECT c.id, c.application_id, c.stage_code,
              COALESCE(t.code, c.document_code) AS document_code,
              COALESCE(t.name, o.custom_name, c.document_code) AS document_name
       FROM ${CRM.applicationDocumentChecklists} c
       LEFT JOIN ${CRM.masterDocumentTypes} t ON t.id = c.document_type_id
       LEFT JOIN ${CRM.applicationDocumentOverrides} o ON o.id = c.override_id
       WHERE c.application_id IN (${ph})`,
      appIds,
    ),
    pool.query<any[]>(
      `SELECT a.id AS application_id, st.id AS stage_id, st.code AS stage_code, st.name AS stage_name
       FROM ${CRM.applications} a
       JOIN ${CRM.frozenWorkflowStages} st ON st.workflow_freeze_id = a.workflow_freeze_id
       WHERE a.id IN (${ph})`,
      appIds,
    ),
    pool.query<any[]>(
      `SELECT a.id AS application_id, g.code AS group_code, g.name AS group_name
       FROM ${CRM.applications} a
       JOIN ${CRM.frozenWorkflowStageGroups} g ON g.workflow_freeze_id = a.workflow_freeze_id
       WHERE a.id IN (${ph})`,
      appIds,
    ),
  ]);

  const byApp = <T extends {application_id: string}>(items: T[]) => {
    const m = new Map<string, T[]>();
    for (const item of items) {
      const k = String(item.application_id);
      m.set(k, [...(m.get(k) ?? []), item]);
    }
    return m;
  };

  const stepsByApp = byApp(stepRows);
  const docsByApp = byApp(docRows);
  const stagesByApp = byApp(stageRows);
  const groupsByApp = byApp(groupRows);

  for (const r of rows) {
    const appId = r.application_id ? String(r.application_id) : '';
    if (!appId) continue;

    const type = String(r.type || '').toUpperCase();
    const action = String(r.action || '').toUpperCase();
    const rowStageId = r.stage_id ? String(r.stage_id) : null;
    const rowStageCode = r.stage_code ? String(r.stage_code) : null;
    const rowStageName = r.stage_name ? String(r.stage_name) : null;
    const title = String(r.title || '');
    const hint = subjectHintFromTitle(title);
    const lowerHint = hint.toLowerCase();
    const levelNo = levelFromTitle(title);
    const isPending = action === 'ACTION';
    const isRejected = action === 'REJECTED';
    const steps = stepsByApp.get(appId) ?? [];
    const stages = stagesByApp.get(appId) ?? [];

    const stageMetaOf = (code?: string | null) => {
      if (rowStageId && (!code || code === rowStageCode)) {
        return {stageId: rowStageId, stageCode: rowStageCode, stageName: rowStageName};
      }
      if (!code) return {stageId: rowStageId, stageCode: rowStageCode, stageName: rowStageName};
      const found = stages.find(st => st.stage_code === code);
      return {
        stageId: found?.stage_id ? String(found.stage_id) : rowStageId,
        stageCode: code,
        stageName: found?.stage_name ?? rowStageName,
      };
    };

    if (type === 'PIC') {
      out.set(r.id, {
        tabIndex: 0,
        inboxTab: 'documents',
        stageId: rowStageId,
        stageCode: rowStageCode,
        stageName: rowStageName,
        levelNo,
      });
      continue;
    }

    if (type === 'DEED') {
      const step = pickStep(
        steps,
        action,
        levelNo,
        s =>
          s.scope_type === 'SECTION' &&
          s.section_code === DEED_SECTION &&
          (!rowStageCode || s.stage_code === rowStageCode),
      );
      const st = stageMetaOf(rowStageCode ?? step?.stage_code ?? null);
      out.set(r.id, {
        tabIndex: 5,
        inboxTab: isPending ? 'approvals' : 'documents',
        scopeType: 'SECTION',
        ...st,
        documentCode: 'DEED',
        stepId: step?.id ?? null,
        levelNo,
      });
      continue;
    }

    if (type === 'COMPARISON' || /document comparison/i.test(title)) {
      const step = pickStep(
        steps,
        action,
        levelNo,
        s =>
          s.scope_type === 'SECTION' &&
          !!comparisonProfileOfSection(s.section_code) &&
          (!rowStageCode || s.stage_code === rowStageCode),
      );
      const st = stageMetaOf(rowStageCode ?? step?.stage_code ?? null);
      out.set(r.id, {
        tabIndex: 6,
        inboxTab: isPending ? 'approvals' : 'documents',
        scopeType: 'SECTION',
        ...st,
        documentCode: comparisonProfileOfSection(step?.section_code)?.document ?? 'FAP',
        stepId: step?.id ?? null,
        levelNo,
      });
      continue;
    }

    const docs = docsByApp.get(appId) ?? [];
    const scopedDocs = rowStageCode ? docs.filter(d => d.stage_code === rowStageCode) : docs;
    const matchDocIn = (list: any[]) =>
      lowerHint
        ? list.find(
            d =>
              String(d.document_name || '').toLowerCase() === lowerHint ||
              String(d.document_code || '').toLowerCase() === lowerHint,
          ) ||
          list.find(
            d =>
              String(d.document_name || '').toLowerCase().includes(lowerHint) ||
              lowerHint.includes(String(d.document_name || '').toLowerCase()),
          )
        : null;
    const matchedDoc = matchDocIn(scopedDocs) || matchDocIn(docs);

    if (type === 'DOCUMENT' || matchedDoc) {
      const step = matchedDoc
        ? pickStep(steps, action, levelNo, s => s.scope_type === 'DOCUMENT' && s.document_checklist_id === matchedDoc.id)
        : pickStep(steps, action, levelNo, s => s.scope_type === 'DOCUMENT' && (!rowStageCode || s.stage_code === rowStageCode));
      const st = stageMetaOf(rowStageCode ?? matchedDoc?.stage_code ?? step?.stage_code ?? null);
      out.set(r.id, {
        tabIndex: 9,
        inboxTab: isPending ? 'approvals' : 'documents',
        scopeType: 'DOCUMENT',
        ...st,
        documentCode: matchedDoc?.document_code ?? step?.document_code ?? null,
        checklistId: matchedDoc?.id ?? step?.document_checklist_id ?? null,
        stepId: step?.id ?? null,
        levelNo,
      });
      continue;
    }

    const cleanStage = (s: string) => s.toLowerCase().replace(/\s+stage$/i, '').trim();
    const matchedStage = rowStageCode
      ? stages.find(st => st.stage_code === rowStageCode) ?? null
      : lowerHint
        ? stages.find(
            st =>
              cleanStage(String(st.stage_name || '')) === cleanStage(lowerHint) ||
              String(st.stage_code || '').toLowerCase() === lowerHint,
          ) ?? null
        : null;

    const groups = groupsByApp.get(appId) ?? [];
    const matchedGroup = !matchedStage && lowerHint
      ? groups.find(
          g =>
            String(g.group_name || '').toLowerCase() === lowerHint ||
            String(g.group_code || '').toLowerCase() === lowerHint,
        )
      : null;

    const step = matchedStage
      ? pickStep(steps, action, levelNo, s => s.scope_type === 'STAGE' && s.stage_code === matchedStage.stage_code)
      : matchedGroup
        ? pickStep(steps, action, levelNo, s => s.scope_type === 'GROUP' && s.group_code === matchedGroup.group_code)
        : pickStep(steps, action, levelNo, s => s.scope_type === 'STAGE' || s.scope_type === 'GROUP');

    const st = stageMetaOf(matchedStage?.stage_code ?? step?.stage_code ?? null);
    out.set(r.id, {
      tabIndex: 10,
      inboxTab: isPending ? 'approvals' : isRejected ? 'submit' : 'documents',
      scopeType: step?.scope_type ?? (matchedGroup ? 'GROUP' : matchedStage ? 'STAGE' : null),
      ...st,
      stepId: step?.id ?? null,
      levelNo,
    });
  }

  return out;
}

/** In-app notifications, one row per recipient (personal notifications). */
export async function newNotification(recipientUserIds: number[], n: NewNotification, db: Db = pool) {
  const ids = [...new Set(recipientUserIds.filter(id => Number.isInteger(id) && id > 0))];
  if (!ids.length) return;
  const stageId = await resolveNotificationStageId(n.applicationId, n.stageId, n.stageCode, db);
  const type = String(n.type || '').trim().toUpperCase() || null;
  const action = String(n.action || '').trim().toUpperCase() || null;
  for (const userId of ids)
    await db.execute(
      `INSERT INTO ${CRM.applicationNotifications}
         (id,recipient_user_id,authority_name,application_id,stage_id,type,action,title,message) VALUES (?,?,NULL,?,?,?,?,?,?)`,
      [
        crypto.randomUUID(),
        userId,
        n.applicationId,
        stageId,
        type,
        action,
        n.title.slice(0, 255),
        n.message,
      ],
    );
}

/** Creates one authority-targeted notification shared by every active user holding `authorityName`. */
export async function notifyAuthority(authorityName: string, n: NewNotification, db: Db = pool) {
  const auth = String(authorityName || '').trim();
  if (!auth) return;
  try {
    const stageId = await resolveNotificationStageId(n.applicationId, n.stageId, n.stageCode, db);
    const type = String(n.type || '').trim().toUpperCase() || null;
    const action = String(n.action || '').trim().toUpperCase() || null;
    await db.execute(
      `INSERT INTO ${CRM.applicationNotifications}
         (id,recipient_user_id,authority_name,application_id,stage_id,type,action,title,message) VALUES (?,NULL,?,?,?,?,?,?,?)`,
      [
        crypto.randomUUID(),
        auth,
        n.applicationId,
        stageId,
        type,
        action,
        n.title.slice(0, 255),
        n.message,
      ],
    );
  } catch (e) {
    console.error('Authority notification failed:', (e as Error).message);
  }
}

/** Notifies every active user holding one of the authorities (one shared row per authority). Never fails the triggering action. */
export async function notifyHolders(authorities: string[], _except: ActivityActor, n: NewNotification, db: Db = pool) {
  for (const auth of new Set(authorities.map(a => String(a || '').trim()).filter(Boolean))) {
    await notifyAuthority(auth, n, db);
  }
}

/** Notifies the given users (by id) who are still active, except the actor. Never fails the triggering action. */
export async function notifyUsers(userIds: number[], except: ActivityActor, n: NewNotification, db: Db = pool) {
  try {
    await newNotification((await activeOf(userIds)).filter(id => id !== Number(except.portalUserId)), n, db);
  } catch (e) {
    console.error('Notification failed:', (e as Error).message);
  }
}

function formatNotificationRow(
  r: any,
  target?: DerivedTarget,
  meta?: {
    targetRecipient?: string;
    targetRecipients?: {userId: number; name: string}[];
  },
) {
  const recipientUserId =
    r.recipient_user_id === null || r.recipient_user_id === undefined ? null : Number(r.recipient_user_id);
  const authorityName = r.authority_name ? String(r.authority_name) : null;
  const readAt = r.user_read_at ?? null;
  return {
    id: r.id,
    applicationId: r.application_id,
    applicationNumber: r.application_number ?? null,
    stageId: r.stage_id ?? null,
    stageCode: r.stage_code ?? null,
    stageName: r.stage_name ?? null,
    type: r.type ? String(r.type).toUpperCase() : null,
    action: r.action ? String(r.action).toUpperCase() : null,
    companyName: r.company_name || '',
    recipientUserId,
    authorityName,
    ...(meta?.targetRecipient !== undefined ? {targetRecipient: meta.targetRecipient} : {}),
    ...(meta?.targetRecipients !== undefined ? {targetRecipients: meta.targetRecipients} : {}),
    title: r.title,
    message: r.message,
    ...(target ?? {}),
    isRead: !!readAt,
    readAt,
    createdAt: r.created_at,
  };
}

function userScopeClause(auths: string[]) {
  return auths.length
    ? `(n.recipient_user_id=? OR n.authority_name IN (${placeholders(auths.length)}))`
    : 'n.recipient_user_id=?';
}

/** The most notifications one list answers with (newest first). */
const NOTIFICATION_LIMIT = 500;

export async function notificationsOf(userId: number) {
  const auths = await authoritiesOfUser(userId);
  const [rows] = await pool.query<any[]>(
    `SELECT n.*,p.company_name,a.application_number,st.code AS stage_code,st.name AS stage_name,
            r.read_at AS user_read_at
     FROM ${CRM.applicationNotifications} n
     LEFT JOIN ${CRM.applications} a ON a.id=n.application_id
     LEFT JOIN ${CRM.fapApplicationProfiles} p ON p.application_id=n.application_id
     LEFT JOIN ${CRM.frozenWorkflowStages} st ON st.id=n.stage_id
     LEFT JOIN ${CRM.applicationNotificationReadsPerUser} r ON r.notification_id=n.id AND r.user_id=?
     WHERE ${userScopeClause(auths)}
       AND (a.id IS NULL OR a.deleted_at IS NULL)
     ORDER BY n.created_at DESC
     LIMIT ${NOTIFICATION_LIMIT}`,
    [userId, userId, ...auths],
  );
  const targets = await enrichNotificationTargets(rows);
  return rows.map(r => formatNotificationRow(r, targets.get(r.id)));
}

/** Admin overview: returns all notifications across personal & authority targets along with resolved recipient names. */
export async function notificationsOfAll(viewerUserId?: number) {
  const viewerId = Number.isInteger(viewerUserId) && Number(viewerUserId) > 0 ? Number(viewerUserId) : 0;
  const [rows] = await pool.query<any[]>(
    `SELECT n.*,p.company_name,a.application_number,st.code AS stage_code,st.name AS stage_name,
            r.read_at AS user_read_at
     FROM ${CRM.applicationNotifications} n
     LEFT JOIN ${CRM.applications} a ON a.id=n.application_id
     LEFT JOIN ${CRM.fapApplicationProfiles} p ON p.application_id=n.application_id
     LEFT JOIN ${CRM.frozenWorkflowStages} st ON st.id=n.stage_id
     LEFT JOIN ${CRM.applicationNotificationReadsPerUser} r
       ON r.notification_id=n.id AND r.user_id=COALESCE(n.recipient_user_id, ?)
     WHERE (a.id IS NULL OR a.deleted_at IS NULL)
     ORDER BY n.created_at DESC
     LIMIT ${NOTIFICATION_LIMIT}`,
    [viewerId],
  );
  const personalUserIds = rows
    .map(r => r.recipient_user_id)
    .filter((id): id is number | string => id !== null && id !== undefined)
    .map(Number);
  const authNames = rows
    .map(r => r.authority_name)
    .filter((a): a is string => Boolean(a));
  const [names, holdersByAuth, targets] = await Promise.all([
    userDisplayNames(personalUserIds),
    authorityHoldersMap(authNames),
    enrichNotificationTargets(rows),
  ]);
  return rows.map(r => {
    const auth = r.authority_name ? String(r.authority_name) : null;
    const recipientUserId =
      r.recipient_user_id === null || r.recipient_user_id === undefined ? null : Number(r.recipient_user_id);
    if (auth) {
      const holders = holdersByAuth.get(auth) ?? [];
      const targetRecipient = holders.length
        ? holders.length > 3
          ? `${holders.slice(0, 3).map(h => h.name).join(', ')} +${holders.length - 3} more`
          : holders.map(h => h.name).join(', ')
        : `No active user (${auth})`;
      return formatNotificationRow(r, targets.get(r.id), {
        targetRecipient,
        targetRecipients: holders,
      });
    }
    if (recipientUserId !== null) {
      const name = names.get(recipientUserId) ?? `User #${recipientUserId}`;
      return formatNotificationRow(r, targets.get(r.id), {
        targetRecipient: name,
        targetRecipients: [{userId: recipientUserId, name}],
      });
    }
    return formatNotificationRow(r, targets.get(r.id));
  });
}

/** Marks one notification as read for its owner (or holder of its authority) via per-user read receipts; admin viewing another user's notification succeeds without mutating that user's DB read state. */
export async function markNotificationRead(id: string, userId: number, allowAdminView = false) {
  if (String(id).startsWith('approval:')) return true;
  const auths = await authoritiesOfUser(userId);
  const [owned] = await pool.query<any[]>(
    `SELECT n.id FROM ${CRM.applicationNotifications} n
     WHERE n.id=? AND ${userScopeClause(auths)}
     LIMIT 1`,
    [id, userId, ...auths],
  );
  if (owned.length > 0) {
    await pool.execute(
      `INSERT IGNORE INTO ${CRM.applicationNotificationReadsPerUser} (notification_id,user_id,read_at)
       VALUES (?,?,CURRENT_TIMESTAMP(3))`,
      [id, userId],
    );
    return true;
  }
  if (allowAdminView) {
    const [exists] = await pool.query<any[]>(
      `SELECT id FROM ${CRM.applicationNotifications} WHERE id=? LIMIT 1`,
      [id],
    );
    return exists.length > 0;
  }
  return false;
}

/** Marks all unread notifications belonging to the signed-in user (personal or by authority) as read for that user only. */
export async function markAllNotificationsRead(userId: number) {
  const auths = await authoritiesOfUser(userId);
  await pool.execute(
    `INSERT IGNORE INTO ${CRM.applicationNotificationReadsPerUser} (notification_id,user_id,read_at)
     SELECT n.id, ?, CURRENT_TIMESTAMP(3)
     FROM ${CRM.applicationNotifications} n
     LEFT JOIN ${CRM.applicationNotificationReadsPerUser} r
       ON r.notification_id=n.id AND r.user_id=?
     WHERE r.notification_id IS NULL
       AND ${userScopeClause(auths)}`,
    [userId, userId, userId, ...auths],
  );
  return true;
}

/** Marks a specific batch of notifications as read for the signed-in user (personal or by authority) in one query. */
export async function markNotificationsRead(ids: string[], userId: number) {
  const cleanIds = [...new Set(ids.map(id => String(id || '').trim()).filter(id => id && !id.startsWith('approval:')))];
  if (!cleanIds.length) return true;
  const auths = await authoritiesOfUser(userId);
  await pool.execute(
    `INSERT IGNORE INTO ${CRM.applicationNotificationReadsPerUser} (notification_id,user_id,read_at)
     SELECT n.id, ?, CURRENT_TIMESTAMP(3)
     FROM ${CRM.applicationNotifications} n
     WHERE n.id IN (${placeholders(cleanIds.length)})
       AND ${userScopeClause(auths)}`,
    [userId, ...cleanIds, userId, ...auths],
  );
  return true;
}
