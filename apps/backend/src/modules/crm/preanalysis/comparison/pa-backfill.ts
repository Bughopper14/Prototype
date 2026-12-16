import crypto from 'node:crypto';
import {existsSync} from 'node:fs';
import {Injectable, Logger} from '@nestjs/common';
import {CrmDatabase} from '../../../../core/db/crm-database';
import {CRM} from '../../../../core/db/crm-tables';
import {StorageService} from '../../../../core/storage';
import {PA_DOCUMENT} from '../../applications/constants';
import {OcrWorkerService} from '../../ocr/ocr-worker.service';
import {PreAnalysisFreezeRepository} from '../pre-analysis-freeze.repository';
import {alignDocument} from './align-document';
import {paDocumentSections} from './pa-doc-fields';
import {computePaRows} from './pa-diff';
import {PaOcrRepository} from './pa-ocr.repository';
import {paScanTimeout} from './pa-scan-tracker';
import {readFrozenFormOf} from '../store/frozen-reader';

/**
 * Which data a signed Pre-analysis that was uploaded before the comparison existed is compared with (plan 2026-12-05, backfill).
 *  FREEZE      the first freeze of the Pre-analysis (submitted, approved, rejected) made after the upload and before the next file was uploaded: that is the
 *              form as it stood when the file was handed in. It is copied into an UPLOADED freeze whose time is the time of that freeze.
 *  LIVE_EXACT  no such freeze, and the form was not changed after the upload: the form as it is now is the form of that moment (time = the upload).
 *  LIVE_LATER  no such freeze, and the form was changed after the upload: the form as it is now is the best that is known (time = its last change).
 *  NONE        the application has no Pre-analysis form at all.
 */
export type BackfillSource = {rule: 'FREEZE'; freezeId: string; frozenAt: Date} | {rule: 'LIVE_EXACT' | 'LIVE_LATER'; frozenAt: Date} | {rule: 'NONE'};

export type FreezeInfo = {id: string; status: string; frozenAt: Date; version: number};

export function chooseBackfillSource(input: {uploadedAt: Date; nextUploadedAt: Date | null; freezes: FreezeInfo[]; formUpdatedAt: Date | null}): BackfillSource {
  const at = (d: Date) => new Date(d).getTime();
  const after = input.freezes
    .filter(f => f.status !== 'UPLOADED' && at(f.frozenAt) >= at(input.uploadedAt) && (!input.nextUploadedAt || at(f.frozenAt) < at(input.nextUploadedAt)))
    .sort((a, b) => at(a.frozenAt) - at(b.frozenAt) || a.version - b.version);
  if (after[0]) return {rule: 'FREEZE', freezeId: after[0].id, frozenAt: after[0].frozenAt};
  if (!input.formUpdatedAt) return {rule: 'NONE'};
  return at(input.formUpdatedAt) <= at(input.uploadedAt) ? {rule: 'LIVE_EXACT', frozenAt: input.uploadedAt} : {rule: 'LIVE_LATER', frozenAt: input.formUpdatedAt};
}

export type BackfillLine = {
  application: string;
  fileId: string;
  fileName: string;
  active: boolean;
  rule: BackfillSource['rule'] | null;
  /** done: written; would: dry run; skipped: left alone (reason) */
  outcome: 'done' | 'would' | 'skipped';
  reason?: string;
  differences?: number;
  closed?: boolean;
};

const CHILDREN = [
  CRM.frozenPreanalysisInvestmentChoices, CRM.frozenPreanalysisUbos, CRM.frozenPreanalysisMilestones, CRM.frozenPreanalysisUnitCompositions,
  CRM.frozenPreanalysisSuggestions, CRM.frozenPreanalysisCompetitors, CRM.frozenPreanalysisSignatories,
];
const sysActor = {name: 'System (backfill)', username: 'system'} as any;

/** Compares old uploaded signed Pre-analysis files that have no comparison yet. Idempotent: a file with a comparison is left alone. */
@Injectable()
export class PaBackfillService {
  private readonly logger = new Logger(PaBackfillService.name);

  constructor(
    private readonly db: CrmDatabase,
    private readonly freezes: PreAnalysisFreezeRepository,
    private readonly ocr: PaOcrRepository,
    private readonly worker: OcrWorkerService,
    private readonly storage: StorageService,
  ) {}

  async run(options: {dryRun: boolean; read: boolean; applicationNumber?: string}): Promise<BackfillLine[]> {
    const [files] = await this.db.pool.query<any[]>(
      `SELECT f.id,f.application_id,f.file_name,f.original_file_name,f.storage_path,f.is_active,f.uploaded_at,f.pdf_password_hash,a.application_number,a.workflow_freeze_id
       FROM ${CRM.applicationDocumentFiles} f
       JOIN ${CRM.applicationDocumentChecklists} k ON k.id=f.checklist_id
       JOIN ${CRM.masterDocumentTypes} t ON t.id=k.document_type_id AND t.code='${PA_DOCUMENT}'
       JOIN ${CRM.applications} a ON a.id=f.application_id
       WHERE f.deleted_at IS NULL ${options.applicationNumber ? 'AND a.application_number=?' : ''}
       ORDER BY a.application_number,f.uploaded_at,f.id`,
      options.applicationNumber ? [options.applicationNumber] : [],
    );
    const lines: BackfillLine[] = [];
    for (const [i, f] of files.entries()) {
      const line: BackfillLine = {application: f.application_number, fileId: f.id, fileName: f.original_file_name || f.file_name, active: !!Number(f.is_active), rule: null, outcome: 'skipped'};
      lines.push(line);
      try {
        await this.one(f, files.filter(x => x.application_id === f.application_id), i, line, options);
      } catch (err) {
        line.outcome = 'skipped';
        line.reason = `error: ${err instanceof Error ? err.message : String(err)}`;
        this.logger.error(`Backfill of ${f.id}: ${line.reason}`);
      }
    }
    return lines;
  }

  private async one(f: any, siblings: any[], _index: number, line: BackfillLine, options: {dryRun: boolean; read: boolean}) {
    const q = async (sql: string, args: unknown[]) => (await this.db.pool.query<any[]>(sql, args))[0];
    if ((await q(`SELECT 1 FROM ${CRM.preanalysisDocumentOcrComparisons} WHERE document_file_id=? LIMIT 1`, [f.id])).length) {
      line.reason = 'already compared';
      return;
    }
    // a password-protected file is only read with its password, which is not stored (user, 2026-12-16): a Re-scan OCR on the screen reads it
    if (f.pdf_password_hash) {
      line.reason = 'the PDF is password-protected';
      return;
    }
    const absolute = this.storage.absolutePath(f.storage_path);
    if (!existsSync(absolute)) {
      line.reason = 'file is not in the storage';
      return;
    }
    const later = siblings.filter(x => new Date(x.uploaded_at) > new Date(f.uploaded_at)).sort((a, b) => +new Date(a.uploaded_at) - +new Date(b.uploaded_at))[0];
    const freezes = (await q(`SELECT id,status_code_at_freeze,frozen_at,freeze_version FROM ${CRM.frozenPreanalysisForms} WHERE source_application_id=?`, [f.application_id])).map(r => ({
      id: r.id as string, status: r.status_code_at_freeze as string, frozenAt: r.frozen_at as Date, version: Number(r.freeze_version),
    }));
    const [form] = await q(`SELECT COALESCE(updated_at,created_at) AS at FROM ${CRM.preanalysisForms} WHERE application_id=?`, [f.application_id]);
    const source = chooseBackfillSource({uploadedAt: f.uploaded_at, nextUploadedAt: later?.uploaded_at ?? null, freezes, formUpdatedAt: form?.at ?? null});
    line.rule = source.rule;
    if (source.rule === 'NONE') {
      line.reason = 'the application has no Pre-analysis form';
      return;
    }
    // an UPLOADED freeze of this file may exist from an earlier, interrupted run: it is used, not made again
    const [existing] = await q(`SELECT id FROM ${CRM.frozenPreanalysisForms} WHERE signed_document_file_id=? AND status_code_at_freeze='UPLOADED' LIMIT 1`, [f.id]);
    let read: Record<string, any> | null = null;
    if (options.read || !options.dryRun) {
      const result = await this.worker.run(absolute, 'preanalysis', paScanTimeout(f.file_name)).catch(err => {
        throw new Error(`the reader failed: ${err instanceof Error ? err.message : String(err?.message ?? err)}`);
      });
      if (result?.status === 'wrong_document') {
        line.reason = `not a Pre-analysis document (${String(result.error || 'wrong document').slice(0, 80)})`;
        return;
      }
      read = result?.data || {};
      if (!Array.isArray(read!.tokens) || !read!.tokens.length) {
        line.reason = 'the reader found no text';
        return;
      }
    }
    if (options.dryRun) {
      line.outcome = 'would';
      return;
    }
    // 1. the UPLOADED freeze
    if (!existing) {
      await this.db.transaction(async conn => {
        if (source.rule === 'FREEZE') await this.cloneAsUploaded(conn, source.freezeId, f.id, source.frozenAt);
        else {
          const [[prev]] = await conn.query<any[]>(`SELECT id,freeze_version FROM ${CRM.frozenPreanalysisForms} WHERE source_application_id=? AND is_latest_freeze=1`, [f.application_id]);
          const [[stage]] = await conn.query<any[]>(`SELECT code FROM ${CRM.frozenWorkflowStages} WHERE workflow_freeze_id=? AND form_code='PRE-ANALYSIS-FORM' LIMIT 1`, [f.workflow_freeze_id]);
          const made = await this.freezes.freezeForUpload(conn, f.application_id, stage?.code || '', sysActor, f.id);
          // the new freeze is older than the ones that exist: it is not the latest, and the live form keeps pointing at its newest version
          await conn.query(`UPDATE ${CRM.frozenPreanalysisForms} SET frozen_at=? WHERE id=?`, [source.frozenAt, made.freezeId]);
          if (prev) {
            await conn.query(`UPDATE ${CRM.frozenPreanalysisForms} SET is_latest_freeze=0 WHERE id=?`, [made.freezeId]);
            await conn.query(`UPDATE ${CRM.frozenPreanalysisForms} SET is_latest_freeze=1 WHERE id=?`, [prev.id]);
            await conn.query(`UPDATE ${CRM.preanalysisForms} SET updated_at=updated_at,latest_freeze_version=? WHERE application_id=?`, [prev.freeze_version, f.application_id]);
          }
        }
      });
    }
    // 2. the comparison
    const frozen = await readFrozenFormOf(this.db.pool, f.id);
    if (!frozen) throw new Error('the freeze of the file was not found');
    const {paDocumentSections: sections} = {paDocumentSections: paDocumentSections(frozen.form, frozen.names)};
    const rows = computePaRows(sections, alignDocument(sections, read!.tokens || [], read!.sections || [], undefined, read!.anchors || []), {ocr: read!.source !== 'text-layer'});
    await this.ocr.saveResult(f.application_id, f.id, rows, null as any, read!.pages ?? null, true);
    line.differences = rows.filter(r => !r.matched).length;
    // 3. the newest file of an application whose Pre-analysis was handed in has its review closed, like the submit of the stage does
    const newest = siblings.filter(x => Number(x.is_active)).sort((a, b) => +new Date(b.uploaded_at) - +new Date(a.uploaded_at))[0];
    if (source.rule === 'FREEZE' && newest?.id === f.id) {
      await this.ocr.close(f.application_id, f.id, undefined, null as any);
      await this.db.pool.execute(`UPDATE ${CRM.preanalysisDocumentOcrComparisons} SET reviewed_at=? WHERE document_file_id=?`, [source.frozenAt, f.id]);
      line.closed = true;
    }
    line.outcome = 'done';
  }

  /** Copies a freeze (header and rows) into a new UPLOADED freeze of a file: same data, same application snapshot, a version number after the existing ones, never the latest. */
  private async cloneAsUploaded(conn: any, sourceId: string, fileId: string, frozenAt: Date) {
    const [[head]] = await conn.query(`SELECT * FROM ${CRM.frozenPreanalysisForms} WHERE id=?`, [sourceId]);
    await conn.query(`SELECT id FROM ${CRM.applications} WHERE id=? FOR UPDATE`, [head.source_application_id]);
    const [[last]] = await conn.query(`SELECT COALESCE(MAX(freeze_version),0) AS v FROM ${CRM.frozenPreanalysisForms} WHERE source_application_id=?`, [head.source_application_id]);
    const newId = crypto.randomUUID();
    const put = async (table: string, row: Record<string, unknown>) => {
      const cols = Object.keys(row);
      await conn.execute(`INSERT INTO ${table} (${cols.join(',')}) VALUES (${cols.map(() => '?').join(',')})`, cols.map(c => (row[c] === undefined ? null : row[c])));
    };
    await put(CRM.frozenPreanalysisForms, {...head, id: newId, freeze_version: Number(last.v) + 1, is_latest_freeze: 0, status_code_at_freeze: 'UPLOADED', signed_document_file_id: fileId, frozen_at: frozenAt});
    const copy = async (table: string, remap: Record<string, Map<string, string>> = {}, own?: Map<string, string>) => {
      const [rows] = await conn.query(`SELECT * FROM ${table} WHERE preanalysis_freeze_id=?`, [sourceId]);
      for (const r of rows as any[]) {
        const id = crypto.randomUUID();
        own?.set(r.id, id);
        const copyRow: Record<string, unknown> = {...r, id, preanalysis_freeze_id: newId};
        for (const [col, map] of Object.entries(remap)) if (r[col]) copyRow[col] = map.get(r[col]) ?? null;
        await put(table, copyRow);
      }
    };
    const groups = new Map<string, string>();
    const slik = new Map<string, string>();
    await copy(CRM.frozenPreanalysisProjectGroups, {}, groups);
    await copy(CRM.frozenPreanalysisProjects, {frozen_group_id: groups});
    await copy(CRM.frozenPreanalysisSlikReviews, {}, slik);
    await copy(CRM.frozenPreanalysisLenderExposures, {frozen_slik_review_id: slik});
    for (const table of CHILDREN) await copy(table);
  }
}
