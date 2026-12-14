/**
 * Rules that live in SQL, run against the real crm_liugong database. Every test works inside a transaction that is rolled back, so nothing is kept.
 * Skipped when the database cannot be reached.
 */
import assert from 'node:assert/strict';
import {after, before, describe, it} from 'node:test';
import type {PoolConnection} from 'mysql2/promise';
import {CrmDatabase} from '../src/core/db/crm-database';
import {pool} from '../src/core/db/pool';
import {ApprovalsRepository} from '../src/modules/crm/approvals/approvals.repository';
import {DocumentsRepository} from '../src/modules/crm/documents/documents.repository';
import {LegalRepository} from '../src/modules/crm/fap/legal/legal.repository';

let up = false;
const db = new CrmDatabase();

before(async () => {
  try {
    await pool.query('SELECT 1 FROM crm_applications LIMIT 1');
    up = true;
  } catch {
    up = false;
  }
});
after(async () => {
  try {
    await pool.end();
  } catch {
    // no pool was ever created (database not configured)
  }
});

/** Runs `fn` in a transaction and always rolls it back. */
async function rolledBack(fn: (conn: PoolConnection) => Promise<void>) {
  const conn = await pool.getConnection();
  try {
    await conn.beginTransaction();
    await fn(conn);
  } finally {
    await conn.rollback().catch(() => undefined);
    conn.release();
  }
}

describe('checklist: removing a default document (BE-2)', () => {
  it('does not put the document back', async t => {
    if (!up) return t.skip('database not reachable');
    const [rows] = await pool.query<any[]>(
      `SELECT c.application_id,c.workflow_freeze_id,c.stage_code,c.document_code
       FROM crm_application_document_checklists c
       JOIN crm_frozen_workflow_stage_documents sd ON sd.workflow_freeze_id=c.workflow_freeze_id AND sd.stage_code=c.stage_code AND sd.document_code=c.document_code AND sd.is_default=1
       WHERE c.status='PENDING' AND c.approval_status='NOT_STARTED'
         AND NOT EXISTS (SELECT 1 FROM crm_application_document_files f WHERE f.checklist_id=c.id)
         AND NOT EXISTS (SELECT 1 FROM crm_application_document_overrides o WHERE o.application_id=c.application_id AND o.stage_code=c.stage_code AND o.document_code=c.document_code AND o.is_active=1)
       LIMIT 1`,
    );
    if (!rows[0]) return t.skip('no untouched default document to remove');
    const r = rows[0];
    const documents = new DocumentsRepository(db);
    await rolledBack(async conn => {
      await documents.addOverride(conn, {
        applicationId: r.application_id,
        workflowFreezeId: r.workflow_freeze_id,
        stageCode: r.stage_code,
        action: 'REMOVE',
        workflowDocumentCode: r.document_code,
        reason: 'test',
        by: null,
      });
      const [after] = await conn.query<any[]>(
        'SELECT id FROM crm_application_document_checklists WHERE application_id=? AND stage_code=? AND document_code=?',
        [r.application_id, r.stage_code, r.document_code],
      );
      assert.equal(after.length, 0, 'the removed document is not on the checklist');
      // taking the customisation back puts it on the checklist again
      const [[ov]] = await conn.query<any[]>(
        'SELECT id FROM crm_application_document_overrides WHERE application_id=? AND stage_code=? AND document_code=? AND action=? AND is_active=1',
        [r.application_id, r.stage_code, r.document_code, 'REMOVE'],
      );
      await documents.cancelOverride(conn, r.application_id, r.workflow_freeze_id, ov.id, null);
      const [back] = await conn.query<any[]>(
        'SELECT id FROM crm_application_document_checklists WHERE application_id=? AND stage_code=? AND document_code=?',
        [r.application_id, r.stage_code, r.document_code],
      );
      assert.equal(back.length, 1, 'cancelling the customisation brings it back');
    });
  });
});

describe('approval steps of a deleted deed (BE-1)', () => {
  it('are ignored by the readers', async t => {
    if (!up) return t.skip('database not reachable');
    const [rows] = await pool.query<any[]>(
      `SELECT s.application_id,s.subject_id FROM crm_application_approval_steps s
       JOIN crm_fap_legal_deeds d ON d.id=s.subject_id AND d.deleted_at IS NULL
       WHERE s.scope_type='SECTION' LIMIT 1`,
    );
    if (!rows[0]) return t.skip('no deed with an approval round');
    const approvals = new ApprovalsRepository(db);
    const r = rows[0];
    await rolledBack(async conn => {
      const before = (await approvals.stepsOf(r.application_id, conn)).filter(s => s.subjectId === r.subject_id).length;
      assert.ok(before > 0);
      await conn.query('UPDATE crm_fap_legal_deeds SET deleted_at=CURRENT_TIMESTAMP(3) WHERE id=?', [r.subject_id]);
      const after = (await approvals.stepsOf(r.application_id, conn)).filter(s => s.subjectId === r.subject_id).length;
      assert.equal(after, 0, 'steps of the deleted deed are no longer read');
      const many = (await approvals.stepsOfMany([r.application_id], conn)).filter(s => s.subjectId === r.subject_id).length;
      assert.equal(many, 0);
    });
  });
});

describe('Legal save lock (BE-3)', () => {
  it('refuses a save made from an older view when somebody else changed the data', async t => {
    if (!up) return t.skip('database not reachable');
    const [rows] = await pool.query<any[]>(`SELECT application_id,MAX(updated_at) AS t,SUBSTRING_INDEX(GROUP_CONCAT(updated_by ORDER BY updated_at DESC),',',1) AS u FROM crm_fap_legal_deeds GROUP BY application_id LIMIT 1`);
    if (!rows[0]) return t.skip('no application with deeds');
    const legal = new LegalRepository(db, null as any);
    const r = rows[0];
    await rolledBack(async conn => {
      // somebody else is the last one who changed it: a view older than that change is refused
      const other = 987654321;
      await conn.query(`UPDATE crm_fap_legal_deeds SET updated_at=CURRENT_TIMESTAMP(3) WHERE application_id=? AND id=(SELECT id FROM (SELECT id FROM crm_fap_legal_deeds WHERE application_id=? LIMIT 1) x)`, [r.application_id, r.application_id]);
      await assert.rejects(() => legal.lockAndCheck(conn, r.application_id, 1, other), /changed by/);
      // no revision sent: nothing is checked
      await legal.lockAndCheck(conn, r.application_id, undefined, other);
    });
  });
});
