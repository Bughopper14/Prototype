/**
 * The SQL of the Pre-analysis comparison, against the real crm_liugong database. Every test works inside a transaction that is rolled back (the repositories
 * get a CrmDatabase whose transaction() runs on that connection), so nothing is kept. Skipped when the database cannot be reached or has no signed file.
 */
import assert from 'node:assert/strict';
import {after, before, describe, it} from 'node:test';
import type {PoolConnection} from 'mysql2/promise';
import {CrmDatabase} from '../src/core/db/crm-database';
import {pool} from '../src/core/db/pool';
import {ApplicationFreezeRepository} from '../src/modules/crm/freeze/application-freeze.repository';
import {PaOcrRepository} from '../src/modules/crm/preanalysis/comparison/pa-ocr.repository';
import type {PaRow} from '../src/modules/crm/preanalysis/comparison/pa-diff';
import {newestSignedFileId} from '../src/modules/crm/preanalysis/newest-signed-file';
import {PreAnalysisFreezeRepository} from '../src/modules/crm/preanalysis/pre-analysis-freeze.repository';
import {DocumentsRepository} from '../src/modules/crm/documents/documents.repository';

let up = false;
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

/** A CrmDatabase whose transactions run on one open connection that the test rolls back. */
const onConnection = (conn: PoolConnection) => {
  const real = new CrmDatabase();
  return Object.assign(Object.create(real), {
    pool: conn,
    transaction: <T>(fn: (c: PoolConnection) => Promise<T>) => fn(conn),
    within: <T>(c: PoolConnection | undefined, fn: (c: PoolConnection) => Promise<T>) => fn(c ?? conn),
  }) as CrmDatabase;
};

async function rolledBack(fn: (conn: PoolConnection, db: CrmDatabase) => Promise<void>) {
  const conn = await pool.getConnection();
  try {
    await conn.beginTransaction();
    await fn(conn, onConnection(conn));
  } finally {
    await conn.rollback().catch(() => undefined);
    conn.release();
  }
}

const row = (field: string): PaRow => ({field, label: field, section: '1', oldValue: 'a', newValue: 'b', matched: false, similarity: 0.5, statusDetail: null, kind: 'text'});

/** An active signed Pre-analysis file of an application whose form exists. */
async function signedFile() {
  const [rows] = await pool.query<any[]>(
    `SELECT f.id,f.application_id FROM crm_application_document_files f
     JOIN crm_application_document_checklists c ON c.id=f.checklist_id
     JOIN crm_master_document_types t ON t.id=c.document_type_id AND t.code='PREANALYSIS'
     JOIN crm_preanalysis_forms pf ON pf.application_id=f.application_id
     WHERE f.deleted_at IS NULL AND f.is_active=1 LIMIT 1`,
  );
  return rows[0] as {id: string; application_id: string} | undefined;
}

/** Takes away the stored comparison of a file inside the open transaction, so a test starts from none. */
async function noComparison(conn: PoolConnection, fileId: string) {
  await conn.query('DELETE d FROM crm_preanalysis_document_ocr_discrepancies d JOIN crm_preanalysis_document_ocr_comparisons c ON c.id=d.comparison_id WHERE c.document_file_id=?', [fileId]);
  await conn.query('DELETE FROM crm_preanalysis_document_ocr_comparisons WHERE document_file_id=?', [fileId]);
}

describe('Pre-analysis comparison storage', () => {
  it('stores a result for an active file', async t => {
    const file = up ? await signedFile() : undefined;
    if (!file) return t.skip('database not reachable or no signed Pre-analysis file');
    await rolledBack(async (conn, db) => {
      const ocr = new PaOcrRepository(db);
      await noComparison(conn, file.id);
      await conn.query('UPDATE crm_preanalysis_forms SET is_preanalysis_form_locked=0,updated_at=updated_at WHERE application_id=?', [file.application_id]);
      assert.equal(await ocr.saveResult(file.application_id, file.id, [row('x')], null as any, 1), true);
      const stored = await ocr.read(file.application_id, file.id);
      assert.equal(stored?.status, 'HAS_DIFFERENCES');
      assert.deepEqual(stored?.diffs.map(d => d.field), ['x']);
    });
  });

  it('stores nothing for a file that was deleted meanwhile (A-2)', async t => {
    const file = up ? await signedFile() : undefined;
    if (!file) return t.skip('database not reachable or no signed Pre-analysis file');
    await rolledBack(async (conn, db) => {
      const ocr = new PaOcrRepository(db);
      await noComparison(conn, file.id);
      await conn.query('UPDATE crm_application_document_files SET deleted_at=CURRENT_TIMESTAMP(3),is_active=0 WHERE id=?', [file.id]);
      assert.equal(await ocr.saveResult(file.application_id, file.id, [row('x')], null as any, 1), false);
      assert.equal(await ocr.read(file.application_id, file.id), null);
    });
  });

  it('stores nothing for a file that was replaced meanwhile (A-2)', async t => {
    const file = up ? await signedFile() : undefined;
    if (!file) return t.skip('database not reachable or no signed Pre-analysis file');
    await rolledBack(async (conn, db) => {
      const ocr = new PaOcrRepository(db);
      await noComparison(conn, file.id);
      await conn.query('UPDATE crm_application_document_files SET is_active=0 WHERE id=?', [file.id]);
      assert.equal(await ocr.saveResult(file.application_id, file.id, [row('x')], null as any, 1), false);
    });
  });

  it('stores nothing once the stage is submitted and the form locked (A-3), unless the backfill says so', async t => {
    const file = up ? await signedFile() : undefined;
    if (!file) return t.skip('database not reachable or no signed Pre-analysis file');
    await rolledBack(async (conn, db) => {
      const ocr = new PaOcrRepository(db);
      await noComparison(conn, file.id);
      await conn.query('UPDATE crm_preanalysis_forms SET is_preanalysis_form_locked=1,updated_at=updated_at WHERE application_id=?', [file.application_id]);
      assert.equal(await ocr.saveResult(file.application_id, file.id, [row('x')], null as any, 1), false);
      assert.equal(await ocr.read(file.application_id, file.id), null);
      assert.equal(await ocr.saveResult(file.application_id, file.id, [row('x')], null as any, 1, true), true);
    });
  });

  it('does not overwrite a review that was closed meanwhile', async t => {
    const file = up ? await signedFile() : undefined;
    if (!file) return t.skip('database not reachable or no signed Pre-analysis file');
    await rolledBack(async (conn, db) => {
      const ocr = new PaOcrRepository(db);
      await noComparison(conn, file.id);
      await conn.query('UPDATE crm_preanalysis_forms SET is_preanalysis_form_locked=0,updated_at=updated_at WHERE application_id=?', [file.application_id]);
      await ocr.saveResult(file.application_id, file.id, [row('x')], null as any, 1);
      await ocr.close(file.application_id, file.id, undefined, null as any);
      assert.equal(await ocr.saveResult(file.application_id, file.id, [row('y')], null as any, 1), false);
      const stored = await ocr.read(file.application_id, file.id);
      assert.equal(stored?.status, 'APPROVED');
      assert.deepEqual(stored?.notedDiffs.map(d => d.field), ['x']);
    });
  });

  it('closeCurrent closes the review of the newest signed file only', async t => {
    const file = up ? await signedFile() : undefined;
    if (!file) return t.skip('database not reachable or no signed Pre-analysis file');
    await rolledBack(async (conn, db) => {
      const ocr = new PaOcrRepository(db);
      const newest = await newestSignedFileId(conn, file.application_id);
      assert.ok(newest);
      await noComparison(conn, newest!);
      await conn.query('UPDATE crm_preanalysis_forms SET is_preanalysis_form_locked=0,updated_at=updated_at WHERE application_id=?', [file.application_id]);
      await ocr.saveResult(file.application_id, newest!, [row('x')], null as any, 1);
      await ocr.closeCurrent(conn, file.application_id, undefined, null as any);
      assert.equal((await ocr.read(file.application_id, newest!))?.status, 'APPROVED');
    });
  });

  it('closeCurrent does nothing when the newest file has no comparison (the scan is still running)', async t => {
    const file = up ? await signedFile() : undefined;
    if (!file) return t.skip('database not reachable or no signed Pre-analysis file');
    await rolledBack(async (conn, db) => {
      const ocr = new PaOcrRepository(db);
      const newest = await newestSignedFileId(conn, file.application_id);
      await noComparison(conn, newest!);
      await ocr.closeCurrent(conn, file.application_id, undefined, null as any);
      assert.equal(await ocr.read(file.application_id, newest!), null);
    });
  });

  it('saving remarks of a file with no comparison stores nothing and says so (B-3)', async t => {
    const file = up ? await signedFile() : undefined;
    if (!file) return t.skip('database not reachable or no signed Pre-analysis file');
    await rolledBack(async (conn, db) => {
      const ocr = new PaOcrRepository(db);
      await noComparison(conn, file.id);
      assert.equal(await ocr.saveRemarks(file.application_id, file.id, '<p>x</p>', null as any), false);
      await ocr.saveResult(file.application_id, file.id, [row('x')], null as any, 1, true);
      assert.equal(await ocr.saveRemarks(file.application_id, file.id, '<p>x</p><script>alert(1)</script>', null as any), true);
      assert.equal((await ocr.read(file.application_id, file.id))?.remarks, '<p>x</p>');
    });
  });

  it('refuses remarks edits once the review is closed (APPROVED) and marks the file as submitted', async t => {
    const file = up ? await signedFile() : undefined;
    if (!file) return t.skip('database not reachable or no signed Pre-analysis file');
    await rolledBack(async (conn, db) => {
      const ocr = new PaOcrRepository(db);
      const docs = new DocumentsRepository(db);
      await noComparison(conn, file.id);
      await conn.query('UPDATE crm_preanalysis_forms SET is_preanalysis_form_locked=0,updated_at=updated_at WHERE application_id=?', [file.application_id]);
      await ocr.saveResult(file.application_id, file.id, [row('x')], null as any, 1);
      await ocr.saveRemarks(file.application_id, file.id, '<p>initial</p>', null as any);
      await ocr.close(file.application_id, file.id, undefined, null as any);
      assert.equal(await ocr.saveRemarks(file.application_id, file.id, '<p>changed</p>', null as any), false);
      assert.equal((await ocr.read(file.application_id, file.id))?.remarks, '<p>initial</p>');
      assert.equal(await docs.wasSubmitted(conn, file.id), true);
    });
  });
});

describe('Pre-analysis freeze of an uploaded file', () => {
  it('dropUploaded removes the UPLOADED freeze of a file and leaves exactly one latest freeze', async t => {
    if (!up) return t.skip('database not reachable');
    const [heads] = await pool.query<any[]>(
      `SELECT signed_document_file_id AS file_id,source_application_id AS app FROM crm_frozen_preanalysis_forms f
       WHERE status_code_at_freeze='UPLOADED' AND signed_document_file_id IS NOT NULL
         AND EXISTS (SELECT 1 FROM crm_frozen_preanalysis_forms g WHERE g.source_application_id=f.source_application_id AND g.id<>f.id) LIMIT 1`,
    );
    if (!heads[0]) return t.skip('no UPLOADED freeze next to another freeze');
    await rolledBack(async (conn, db) => {
      const freezes = new PreAnalysisFreezeRepository(db, new ApplicationFreezeRepository(null as any));
      await freezes.dropUploaded(heads[0].file_id);
      const [left] = await conn.query<any[]>(`SELECT 1 FROM crm_frozen_preanalysis_forms WHERE signed_document_file_id=? AND status_code_at_freeze='UPLOADED'`, [heads[0].file_id]);
      assert.equal(left.length, 0);
      const [[latest]] = await conn.query<any[]>('SELECT SUM(is_latest_freeze) AS n FROM crm_frozen_preanalysis_forms WHERE source_application_id=?', [heads[0].app]);
      assert.equal(Number(latest.n), 1);
    });
  });
});
