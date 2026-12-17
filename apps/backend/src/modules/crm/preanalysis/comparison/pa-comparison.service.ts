import {Injectable, Logger} from '@nestjs/common';
import {screenOfForm} from '@liugong/shared';
import {CrmDatabase} from '../../../../core/db/crm-database';
import {userId} from '../../../../core/db/user-id';
import {Problem, ensure} from '../../../../core/domain';
import {htmlToPlain} from '../../../../core/domain/normalize';
import {StorageService} from '../../../../core/storage';
import type {Actor} from '../../../users/auth/session';
import {ACTIVITY_ITEM, recordActivity} from '../../activity/activity-log';
import {notifyUsers} from '../../activity/notifications';
import {ApplicationsService} from '../../applications/applications.service';
import {PA_DOCUMENT} from '../../applications/constants';
import {DocumentsRepository} from '../../documents/documents.repository';
import {checkPdfPassword} from '../../documents/pdf-password';
import {OcrWorkerService, toOcrProblem} from '../../ocr/ocr-worker.service';
import {PreAnalysisFreezeRepository} from '../pre-analysis-freeze.repository';
import {alignDocument} from './align-document';
import {paDocumentSections, type DocPiece, type DocSection} from './pa-doc-fields';
import {computePaRows, projectListSubSection, subSectionOf, type PaRow} from './pa-diff';
import {FINAL_PA_COMPARISON, PaOcrRepository} from './pa-ocr.repository';
import {PaScanTracker, paScanTimeout} from './pa-scan-tracker';

/** Longest verification remarks text (the HTML of the editor). */
const MAX_REMARKS = 100_000;

/**
 * Compares the signed Pre-analysis document (read by the Python reader into one stream of words) with the Pre-analysis form as it was when the
 * file was uploaded (the UPLOADED freeze, crm_frozen_preanalysis_*). Same life cycle as the FAP comparison (FapComparisonService): one run per
 * file, the file is compared with its own frozen data, an earlier file is history.
 */
@Injectable()
export class PaComparisonService {
  private readonly running = new Map<string, Promise<any>>();
  /** Files of an upload whose freeze and comparison are still being started (they show as processing). */
  private readonly starting = new Set<string>();
  private readonly logger = new Logger(PaComparisonService.name);

  constructor(
    private readonly db: CrmDatabase,
    private readonly applications: ApplicationsService,
    private readonly documents: DocumentsRepository,
    private readonly ocr: PaOcrRepository,
    private readonly worker: OcrWorkerService,
    private readonly storage: StorageService,
    private readonly freezes: PreAnalysisFreezeRepository,
    private readonly scans: PaScanTracker,
  ) {}

  /** The signed Pre-analysis file a request is about: the one asked for (it must be a file of this application's document), else the current one. */
  private async paFile(id: string, fileId?: string) {
    const docs = await this.documents.read(id);
    const doc = docs.find(d => d.documentCode === PA_DOCUMENT);
    const current = doc?.files.find(f => f.isCurrent) || doc?.files[doc.files.length - 1];
    const file = fileId ? [...(doc?.files || []), ...(doc?.historicalFiles || [])].find((f: any) => f.id === fileId) : current;
    // a file id that is not a Pre-analysis file of this application is not found (not an empty comparison)
    ensure(!fileId || file, 'File not found', 404);
    return {file, current};
  }

  /** The stage that shows the Pre-analysis form in the workflow of the application. */
  private paStage(detail: any): string {
    return ((detail.workflow?.stages || []) as any[]).find(s => screenOfForm(s.formCode) === 'PRE_ANALYSIS')?.code || detail.stage || '';
  }

  /**
   * Validates an uploaded file in memory before it is stored: refuses a document that is not a Pre-analysis (422). A scanned file is checked on
   * page 1 only, so the upload does not wait for every page; the whole file is then read in the background. A digital PDF is read whole at once and
   * what was read is returned, so it is not read twice.
   */
  async validateUpload(filename: string, buffer: Buffer, pdfPassword?: string): Promise<Record<string, any> | null> {
    const result = await this.worker.runBuffer(filename, buffer, 'preanalysis', paScanTimeout(filename), {quick: true, ...(pdfPassword ? {password: pdfPassword} : {})}).catch(err => {
      throw toOcrProblem(err);
    });
    if (result?.status === 'wrong_document') throw new Problem(422, result.error || 'The uploaded document is not a Pre-analysis document. Upload the signed Pre-analysis document.');
    return result?.data || {};
  }

  /**
   * Freezes the form as it is now with the new file (UPLOADED): the file is compared with this, also when the form changes later.
   * False (nothing frozen) when the file was deleted or replaced meanwhile: its row is locked here, so a delete or a replace is either before or after.
   */
  async freezeForUpload(id: string, actor: Actor, fileId: string): Promise<boolean> {
    const detail = await this.applications.detail(id, actor);
    return this.db.transaction(async conn => {
      if (!(await this.ocr.lockActiveFile(conn, id, fileId))) return false;
      await this.freezes.freezeForUpload(conn, id, this.paStage(detail), actor, fileId);
      return true;
    });
  }

  /**
   * After an upload: freezes the form and compares the file in the background. The returned promise ends with the comparison; the caller waits a
   * moment for it and then answers `processing` (the screen polls GET). A failure is logged and leaves no comparison.
   */
  begin(id: string, actor: Actor, fileId: string, preExtracted: Record<string, any> | null, pdfPassword?: string) {
    const key = `${id}:${fileId}`;
    this.starting.add(key);
    const task = this.scans.track(
      id,
      (async () => {
        // the upload froze the form with the file (SignedDocumentFreeze); a file saved without that snapshot is frozen now
        if (!(await this.freezes.formOf(fileId)) && !(await this.freezeForUpload(id, actor, fileId))) return null;
        return this.run(id, actor, fileId, preExtracted, false, pdfPassword);
      })(),
    );
    task.then(
      () => this.starting.delete(key),
      err => {
        this.starting.delete(key);
        this.logger.error(`Pre-analysis comparison of ${key} failed after upload: ${err instanceof Error ? err.message : String(err)}`);
      },
    );
    return task;
  }

  /** The frozen form of a file never changes while the file lives, so it is kept for the polls of the screen (dropped by `forget`). */
  private readonly frozenCache = new Map<string, {frozen: NonNullable<Awaited<ReturnType<PreAnalysisFreezeRepository['formOf']>>>; sections: DocSection[]}>();

  /** The frozen form of a file, with the sections of the printed document built from it. */
  private async frozen(fileId: string) {
    const cached = this.frozenCache.get(fileId);
    if (cached) return cached;
    const frozen = await this.freezes.formOf(fileId);
    if (!frozen) return null;
    const made = {frozen, sections: paDocumentSections(frozen.form, frozen.names)};
    if (this.frozenCache.size >= 50) this.frozenCache.delete(this.frozenCache.keys().next().value!);
    this.frozenCache.set(fileId, made);
    return made;
  }

  /** The comparison as the screen reads it: every piece with the system value it was compared with (matched ones too). */
  private async complete(stored: any, file: any) {
    if (!stored) return stored;
    const made = await this.frozen(file.id);
    const pieces = new Map<string, DocPiece>();
    for (const s of made?.sections || []) for (const p of s.pieces) pieces.set(p.key, p);
    const enrich = (r: any) => {
      const piece = pieces.get(r.field);
      return {...r, kind: piece?.kind ?? 'rich', subSection: piece ? subSectionOf(piece) : projectListSubSection(r.label || '')};
    };
    // the stored rows come back in the order of their ids: put them in the order of the printed document, a text the system has no field for
    // (`extra-N@field`) right after the field it follows on the document
    const position = new Map<string, number>();
    for (const s of made?.sections || []) for (const p of s.pieces) position.set(p.key, position.size);
    const place = (field: string): number => {
      if (position.has(field)) return position.get(field)!;
      const hit = /^extra-(\d+)(?:@(.+))?$/.exec(field);
      const after = hit?.[2] !== undefined ? position.get(hit[2]) : undefined;
      return after !== undefined ? after + 0.5 + Number(hit![1]) / 1e6 : Number.MAX_SAFE_INTEGER;
    };
    const byPrint = (a: any, b: any) => place(a.field) - place(b.field);
    // pieces that are not compared (the signatory dates, see also SIGNATORY_DATE of pa-ocr.repository.ts): no row of theirs is shown
    const notCompared = new Set<string>();
    for (const s of made?.sections || []) for (const p of s.pieces) if (p.notCompared) notCompared.add(p.key);
    const compared = (r: any) => !notCompared.has(r.field);
    const diffs = stored.diffs.filter(compared).map(enrich).sort(byPrint);
    const notedDiffs = stored.notedDiffs.filter(compared).map(enrich).sort(byPrint);
    const near = new Map<string, any>(stored.nearMatches.filter(compared).map((r: any) => [r.field, enrich(r)]));
    const listed = new Set<string>([...diffs, ...notedDiffs].map((d: any) => d.field));
    const matched: any[] = [];
    for (const section of made?.sections || [])
      for (const p of section.pieces) {
        if (p.printedLabel || p.kind === 'fixed' || p.kind === 'image' || p.notCompared || !p.text || listed.has(p.key)) continue;
        matched.push(near.get(p.key) ?? {field: p.key, label: p.label, section: section.id, subSection: subSectionOf(p), oldValue: p.text, newValue: p.text, matched: true, similarity: 1, statusDetail: null, kind: p.kind});
      }
    const all = [...matched, ...diffs, ...notedDiffs].sort(byPrint);
    const {nearMatches: _near, ...rest} = stored;
    return {
      ...rest,
      diffs,
      notedDiffs,
      matched,
      systemValues: Object.fromEntries(all.map((r: any) => [r.field, r.oldValue])),
      documentValues: Object.fromEntries(all.map((r: any) => [r.field, r.newValue])),
      systemForm: made ? {data: made.frozen.form, names: made.frozen.names} : null,
      frozenAt: made?.frozen.frozenAt ?? null,
      signedFile: {id: file.id, fileName: file.originalFileName || file.fileName, size: file.size ?? file.fileSize ?? null, uploadedAt: file.uploadedAt ?? file.createdAt ?? null, uploadedBy: file.uploadedByName ?? file.uploadedBy ?? null},
    };
  }

  /**
   * Runs the reader on a file (the current one unless `fileId` is given; one run per file at a time) and stores the result. `preExtracted` is what
   * the upload check already read. A password-protected file that has to be read is opened with `pdfPassword`, checked against its hash first
   * (PDF_PASSWORD_REQUIRED / PDF_PASSWORD_WRONG).
   */
  async run(id: string, actor: Actor, fileId?: string, preExtracted?: Record<string, any> | null, rescan = false, pdfPassword?: string) {
    const {file, current: currentFile} = await this.paFile(id, fileId);
    if (!file) return null;
    const isCurrent = file.id === currentFile?.id;
    if (isCurrent) {
      const detail: any = await this.applications.detail(id, actor);
      ensure(!detail?.paComparisonLocked, 'The Pre-analysis document is submitted or approved, so the comparison cannot be changed.', 409, undefined, 'LOCKED');
      ensure(!detail?.paComparisonReviewLocked, 'The Pre-analysis document was already submitted, so the comparison cannot be changed. Upload a new file to scan again.', 409, undefined, 'LOCKED');
    }
    else throw new Problem(409, 'An earlier file cannot be scanned again; its comparison is read only.');
    const key = `${id}:${file.id}`;
    const busy = this.running.get(key);
    if (busy) return busy;
    const needsRead = !preExtracted || !Array.isArray(preExtracted.tokens);
    const password = needsRead ? await checkPdfPassword(await this.documents.pdfPasswordHash(file.id), pdfPassword) : undefined;
    const task = (async () => {
      const t0 = Date.now();
      const lap = (what: string) => this.logger.log(`Pre-analysis comparison ${key}: ${what} after ${Date.now() - t0} ms`);
      try {
        let read = preExtracted;
        if (!read || !Array.isArray(read.tokens)) {
          const result = await this.worker.run(this.storage.absolutePath(file.storagePath), 'preanalysis', paScanTimeout(file.fileName), password ? {password} : undefined);
          if (result?.status === 'wrong_document') throw new Problem(422, result.error || 'The uploaded document is not a Pre-analysis document.');
          read = result?.data || {};
        }
        lap(preExtracted ? 'read reused' : 'read done');
        // the review of this file was closed while the scan ran: the decision stands
        const closed = await this.ocr.read(id, file.id);
        if (closed && FINAL_PA_COMPARISON.includes(closed.status)) return {...(await this.complete(closed, file)), isCurrent, needsRerun: await this.applications.signedFileOutOfDate(id, 'pa', actor)};
        // a file uploaded before the freeze existed is frozen now
        if (!(await this.freezes.formOf(file.id)) && !(await this.freezeForUpload(id, actor, file.id))) return null;
        const made = (await this.frozen(file.id))!;
        lap('frozen form ready');
        // let the answers waiting on the event loop go first: the alignment below is plain CPU work
        await new Promise(resolve => setImmediate(resolve));
        const alignment = alignDocument(made.sections, read!.tokens || [], read!.sections || [], undefined, read!.anchors || []);
        const rows = computePaRows(made.sections, alignment, {ocr: read!.source !== 'text-layer'});
        lap('aligned');
        // false: the file was deleted or replaced while the scan ran (or the stage was submitted): nothing is written, so no comparison is left for a file that is gone
        if (!(await this.ocr.saveResult(id, file.id, rows, userId(actor), read!.pages ?? null))) {
          this.logger.log(`Pre-analysis comparison ${key}: result dropped (the file is gone or the stage is locked)`);
          return null;
        }
        await this.logScan(id, file, rows, rescan, actor);
        await this.notifyRead(id, actor, true);
        // a re-scan compares with the same frozen form again: a form changed since the upload is still out of date
        return {...(await this.complete(await this.ocr.read(id, file.id), file)), isCurrent, needsRerun: await this.applications.signedFileOutOfDate(id, 'pa', actor)};
      } catch (err) {
        await this.notifyRead(id, actor, false);
        if (err instanceof Problem) throw err;
        this.logger.error(`Pre-analysis comparison of ${key} failed: ${err instanceof Error ? err.message : String(err)}`, err instanceof Error ? err.stack : undefined);
        throw toOcrProblem(err);
      }
    })();
    this.running.set(key, task);
    void this.scans.track(id, task).catch(() => undefined);
    return task.finally(() => this.running.delete(key));
  }

  /**
   * The signed document is read in the background (after an upload or a Re-scan OCR): the user who started it is told when it is ready or when it
   * failed; the notification opens the Document Comparison tab of the Pre-analysis stage. User, 2026-12-08: only the uploader, also on a failure,
   * no count of differences in the text.
   */
  private async notifyRead(id: string, actor: Actor, ok: boolean) {
    try {
      const detail = await this.applications.detail(id, actor);
      const company = detail?.companyName || detail?.applicationNumber || 'The application';
      await notifyUsers([Number(actor.portalUserId)], actor, {
        applicationId: id,
        stageCode: this.paStage(detail) || null,
        type: 'COMPARISON',
        action: ok ? 'INFO' : 'ERROR',
        title: ok ? 'Pre-analysis comparison is ready' : 'Pre-analysis comparison failed',
        message: ok ? `${company}: the signed Pre-analysis has been read.` : `${company}: the signed document could not be read. Upload it again or use Re-scan OCR.`,
      }, undefined, {includeActor: true});
    } catch (err) {
      this.logger.warn(`Pre-analysis comparison notification of ${id} not sent: ${err instanceof Error ? err.message : String(err)}`);
    }
  }

  /** The audit trail of a scan: every piece the scan compared and what the document says. */
  private async logScan(id: string, file: any, rows: PaRow[], rescan: boolean, actor: Actor) {
    const differing = rows.filter(r => !r.matched);
    await recordActivity(
      {
        applicationId: id,
        ...ACTIVITY_ITEM.paComparison,
        actionType: 'OCR_SCAN',
        title: `${rescan ? 'Re-scan OCR' : 'OCR scan'} of the signed Pre-analysis: ${file.fileName}`,
        details: `${differing.length} differences (${differing.filter(r => r.statusDetail === 'NOT_READ').length} not read)`,
        changes: differing.map(r => ({section: ACTIVITY_ITEM.paComparison.section, subSection: r.subSection, field: r.field, label: `${r.label} (${r.statusDetail ?? 'differs'})`, oldValue: r.oldValue, newValue: r.newValue})),
      },
      actor,
    );
  }

  /**
   * The comparison of a signed Pre-analysis file (the current file unless `fileId` is given): `processing` while the reader runs, null when the file
   * was never compared. `isCurrent` is false for an earlier file (history, read only). `needsRerun`: what is compared changed in the form after the file was uploaded.
   */
  async get(id: string, actor?: Actor, fileId?: string) {
    const {file, current: currentFile} = await this.paFile(id, fileId);
    if (!file) return null;
    const isCurrent = file.id === currentFile?.id;
    const stored = await this.ocr.read(id, file.id);
    if (this.running.has(`${id}:${file.id}`) || this.starting.has(`${id}:${file.id}`))
      return {...(stored ? await this.complete(stored, file) : {hasDifferences: false, diffs: [], notedDiffs: [], matched: [], systemValues: {}, documentValues: {}, remarks: '', notReadCount: 0, pages: null}), status: 'processing', isCurrent, needsRerun: false};
    if (!stored) return null;
    const full = await this.complete(stored, file);
    if (!isCurrent) return {...full, isCurrent, needsRerun: false};
    // also after the file was submitted, the same check as the Submit tab
    return {...full, isCurrent, needsRerun: await this.applications.signedFileOutOfDate(id, 'pa', actor)};
  }

  async saveRemarks(id: string, remarks: string, actor: Actor) {
    const {file} = await this.paFile(id);
    if (!file) throw new Problem(404, 'No Pre-analysis document has been uploaded yet.');
    const detail: any = await this.applications.detail(id, actor);
    ensure(!detail?.paComparisonLocked, 'The Pre-analysis document is submitted or approved, so the verification remarks cannot be changed.', 409, undefined, 'LOCKED');
    ensure(!detail?.paComparisonReviewLocked, 'The Pre-analysis document was already submitted, so the verification remarks cannot be changed.', 409, undefined, 'LOCKED');
    const plain = (html?: string | null) => htmlToPlain(html, {lines: false});
    const before = plain((await this.ocr.read(id, file.id))?.remarks);
    ensure(remarks.length <= MAX_REMARKS, 'The verification remarks are too long.', 422);
    ensure(await this.ocr.saveRemarks(id, file.id, remarks, userId(actor)), 'The signed Pre-analysis has not been read yet, so there is nothing to add remarks to. Scan it again first.', 409);
    const after = plain((await this.ocr.read(id, file.id))?.remarks);
    if (before === after) return;
    await recordActivity(
      {
        applicationId: id,
        ...ACTIVITY_ITEM.paComparison,
        actionType: 'UPDATE',
        title: `Verification remarks saved for ${file.fileName}`,
        details: after,
        changes: [{section: ACTIVITY_ITEM.paComparison.section, subSection: 'Signed Pre-analysis', field: 'remarks', label: 'Verification remarks', oldValue: before, newValue: after}],
      },
      actor,
    );
  }

  /** A signed file was removed or replaced before it was submitted: its comparison and its UPLOADED snapshot go with it. */
  async forget(fileId: string) {
    this.frozenCache.delete(fileId);
    await this.ocr.clear(fileId);
  }
}
