import {Injectable, Logger} from '@nestjs/common';
import {Problem, ensure} from '../../../core/domain';
import {htmlToPlain} from '../../../core/domain/normalize';
import {StorageService} from '../../../core/storage';
import type {Actor} from '../../users/auth/session';
import {ApplicationsService} from '../applications/applications.service';
import {DocumentsRepository} from '../documents/documents.repository';
import {checkPdfPassword} from '../documents/pdf-password';
import {OcrWorkerService, toOcrProblem} from '../ocr/ocr-worker.service';
import {computeFapFields, systemValues, type RuleLookup} from './fap-diff';
import {computeSheetFields, termsColumn} from './fap-form-cells';
import {FapFreezeRepository} from './fap-freeze.repository';
import {FapOcrRepository, FINAL_COMPARISON} from './fap-ocr.repository';
import {userId} from '../../../core/db/user-id';
import {ACTIVITY_ITEM, recordActivity} from '../activity/activity-log';

/** How long one scan of a signed FAP may take (validating an upload and the comparison run). */
const FAP_SCAN_TIMEOUT_MS = 120_000;

/**
 * Compares the signed FAP document (OCR) with the application data.
 *
 * Each upload of a signed FAP file freezes the FAP form (crm_frozen_fap_*, UPLOADED): the file is compared with that frozen data, so a
 * comparison does not follow later changes of the form; a new file is frozen and compared with the data of its own moment. Only the
 * differences are stored (crm_fap_document_ocr_discrepancies); a file uploaded before this has no such freeze and uses the current data.
 */
@Injectable()
export class FapComparisonService {
  /** OCR runs in progress, per FAP file (a second request waits for the same run). */
  private readonly running = new Map<string, Promise<any>>();
  private readonly logger = new Logger(FapComparisonService.name);

  constructor(
    private readonly applications: ApplicationsService,
    private readonly documents: DocumentsRepository,
    private readonly ocr: FapOcrRepository,
    private readonly worker: OcrWorkerService,
    private readonly storage: StorageService,
    private readonly freezes: FapFreezeRepository,
  ) {}

  /**
   * The data a file is compared with: its frozen FAP form. A current file from before the upload freezes uses the current data; an earlier
   * one has nothing else to go on (only its stored differences are shown).
   */
  private async formFor(id: string, fileId: string, actor?: Actor, current = true) {
    return (await this.freezes.formOf(fileId)) ?? (current ? await this.withPrintedNames(await this.applications.detail(id, actor)) : {});
  }

  /** The comparison as the screen reads it: every field with the system value it was compared with (matched ones too). */
  private async complete(stored: any, form: any) {
    if (!stored) return stored;
    const rule = await this.ruleLookup();
    const differing = new Map<string, any>([...stored.diffs, ...stored.notedDiffs].map((d: any) => [d.field, d]));
    const all = systemValues(form);
    // with the whole form compared every field is listed, also one that is empty on both sides
    const whole = !!stored.comparedSheet;
    // not compared one by one: the shareholders list (compared cell by cell) and, outside installment financing, the down payment
    const notCompared = new Set(whole ? ['stakeholders', ...(termsColumn(form.proposal?.financingMethod) === 'if' ? [] : ['downPaymentValue'])] : []);
    const matched = all
      .filter(f => (whole || f.value) && !notCompared.has(f.key) && !differing.has(f.key))
      .map(f => {
        const found = f.code ? rule(f.code) : undefined;
        return {field: f.key, label: found?.label || f.label, section: found?.section || f.section || 'FAP', oldValue: f.value, newValue: f.value};
      });
    // the cell-by-cell part: only for a comparison that read it
    const sheet: any[] = stored.comparedSheet ? form.sheet || [] : [];
    for (const f of sheet)
      if (!differing.has(f.key)) matched.push({field: f.key, label: f.label, section: f.section, oldValue: f.value, newValue: f.value});
    const values = [...matched, ...differing.values()];
    return {
      ...stored,
      matched,
      // every field as frozen, an empty one too (it was empty then, whatever the form says now)
      systemValues: {...Object.fromEntries(all.map(f => [f.key, f.value])), ...Object.fromEntries(sheet.map(f => [f.key, f.value])), ...Object.fromEntries(values.map(d => [d.field, d.oldValue]))},
      documentValues: Object.fromEntries(values.map(d => [d.field, d.newValue])),
      frozenAt: form.frozenAt ?? null,
    };
  }

  /** The application with the names printed on the signed FAP instead of ids / codes (branch, province, city, PIC position). */
  private async withPrintedNames(app: any) {
    const pic = app.pic || {};
    const names = await this.ocr.printedNames([app.province, app.city, app.branchCode, pic.province, pic.city, pic.position]);
    const name = (v: any) => names.get(v) ?? v;
    return {
      ...app,
      branchCode: (app.branchCode ? names.get(`branch:${app.branchCode}`) : undefined) ?? app.branchCode,
      branchRawCode: app.branchCode,
      province: name(app.province),
      city: name(app.city),
      pic: {...pic, province: name(pic.province), city: name(pic.city), position: name(pic.position)},
    };
  }

  /** Finds the master field (label and section) of a field code. */
  private async ruleLookup(): Promise<RuleLookup> {
    const rules = await this.ocr.fieldRules();
    return code => rules.get(code);
  }

  /** The FAP file a request is about: the one asked for (it must be a file of this application's FAP), else the current one. */
  private async fapFile(id: string, fileId?: string) {
    const {fap, file: current} = await this.documents.currentFapFile(id);
    // an earlier file (in the history) has its own comparison too
    const file = fileId ? [...(fap?.files || []), ...(fap?.historicalFiles || [])].find((f: any) => f.id === fileId) : current;
    // a file id that is not a FAP file of this application is not found (not an empty comparison)
    ensure(!fileId || file, 'File not found', 404);
    return {file, current};
  }

  /**
   * Validates an uploaded FAP file in memory before storing it.
   * Rejects with HTTP 422 if the document does not match the standard FAP form template;
   * otherwise returns the extracted OCR data so the caller can reuse it without scanning twice.
   */
  async validateFapUpload(filename: string, buffer: Buffer, pdfPassword?: string): Promise<Record<string, any> | null> {
    const checkboxes = await this.freezes.masterCheckboxOptions().catch(() => []);
    const options = {...(checkboxes.length ? {checkboxes} : {}), ...(pdfPassword ? {password: pdfPassword} : {})};
    // a full scanner pool is a 503 for the caller, not a 500
    const result = await this.worker.runBuffer(filename, buffer, 'fap', FAP_SCAN_TIMEOUT_MS, Object.keys(options).length ? options : undefined).catch(err => {
      throw toOcrProblem(err);
    });
    if (result?.status === 'wrong_document') {
      throw new Problem(
        422,
        result.error || 'The uploaded document is not a FAP (Financing Application Form). Upload the correct FAP document.',
      );
    }
    return result?.data || {};
  }

  /**
   * Runs the OCR of a FAP file (the current one unless `fileId` is given; once per file at a time) and stores the differences. A password-protected
   * file that has to be read is opened with `pdfPassword`, checked against its hash first (PDF_PASSWORD_REQUIRED / PDF_PASSWORD_WRONG).
   */
  async run(id: string, actor?: Actor, fileId?: string, preExtracted?: Record<string, any> | null, rescan = false, pdfPassword?: string) {
    const {file, current: currentFile} = await this.fapFile(id, fileId);
    if (!file) return null;
    const isCurrent = file.id === currentFile?.id;
    // a comparison that was handed in, and the one of an earlier file, are read only
    if (isCurrent) {
      const detail: any = await this.applications.detail(id, actor);
      ensure(!detail?.comparisonLocked, 'The FAP document is submitted or approved, so the comparison cannot be changed.', 409, undefined, 'LOCKED');
      ensure(!detail?.comparisonReviewLocked, 'The FAP document was already submitted, so the comparison cannot be changed. Upload a new file to scan again.', 409, undefined, 'LOCKED');
    }
    // an earlier file is not scanned again: it would be compared with the data of today
    else throw new Problem(409, 'An earlier file cannot be scanned again; its comparison is read only.');
    const key = `${id}:${file.id}`;
    const busy = this.running.get(key);
    if (busy) return busy;
    const password = preExtracted ? undefined : await checkPdfPassword(await this.documents.pdfPasswordHash(file.id), pdfPassword);
    const task = (async () => {
      try {
        let extractedData = preExtracted;
        if (!extractedData) {
          const checkboxes = await this.freezes.masterCheckboxOptions().catch(() => []);
          const options = {...(checkboxes.length ? {checkboxes} : {}), ...(password ? {password} : {})};
          const result = await this.worker.run(this.storage.absolutePath(file.storagePath), 'fap', FAP_SCAN_TIMEOUT_MS, Object.keys(options).length ? options : undefined);
          if (result?.status === 'wrong_document') {
            throw new Problem(
              422,
              result.error || 'The uploaded document is not a FAP (Financing Application Form).',
            );
          }
          extractedData = result.data || {};
        }
        // The review of this file was closed while the OCR ran (approved / dismissed): the decision stands.
        const current = await this.ocr.read(id, file.id);
        if (current && FINAL_COMPARISON.includes(current.status)) return {...current, isCurrent, needsRerun: await this.applications.signedFileOutOfDate(id, 'fap', actor)};
        const form = await this.formFor(id, file.id, actor);
        const comparedSheet = !!(form.sheet && extractedData!.cells);
        const fields = [
          ...computeFapFields(form, extractedData, await this.ruleLookup()).map(d => ({...d, section: d.section || 'FAP'})),
          ...(comparedSheet ? computeSheetFields(form.sheet, extractedData!.cells, extractedData!.unread || []) : []),
        ];
        await this.ocr.saveResult(id, file.id, fields, userId(actor), comparedSheet);
        // the audit trail: every field the scan read, the system value it was compared with and what the document says
        if (actor) {
          // cells that are empty on both sides are compared but not listed
          const filled = fields.filter(f => !f.matched || f.oldValue || f.newValue);
          const differing = fields.filter(f => !f.matched).length;
          await recordActivity(
            {
              applicationId: id,
              ...ACTIVITY_ITEM.comparison,
              actionType: 'OCR_SCAN',
              title: `${rescan ? 'Re-scan OCR' : 'OCR scan'} of the signed FAP: ${file.fileName}`,
              details: `${fields.length} fields read (${filled.length} with a value), ${differing} differ from the system data`,
              changes: filled.map(f => ({section: f.section, field: f.field, label: `${f.label}${f.matched ? '' : ' (differs)'}`, oldValue: f.oldValue, newValue: f.newValue})),
            },
            actor,
          );
        }
        // a re-scan compares with the same frozen form again: a form changed since the upload is still out of date
        return {...(await this.complete(await this.ocr.read(id, file.id), form)), isCurrent, needsRerun: await this.applications.signedFileOutOfDate(id, 'fap', actor)};
      } catch (err) {
        if (err instanceof Problem) throw err;
        // a full scanner pool is a 503; any other failure is logged and reported, never turned into "no comparison"
        this.logger.error(`FAP OCR comparison of ${key} failed: ${err instanceof Error ? err.message : String(err)}`, err instanceof Error ? err.stack : undefined);
        throw toOcrProblem(err);
      }
    })();
    this.running.set(key, task);
    return task.finally(() => this.running.delete(key));
  }

  /**
   * The comparison of a FAP file for the Documents tab (the current file unless `fileId` is given): `processing` while the OCR
   * runs, null when the file was never compared. `isCurrent` is false for an earlier file: its comparison is history, read only.
   * While the review of the current file is open the stored differences are checked against the current data.
   */
  async get(id: string, actor?: Actor, fileId?: string) {
    const {file, current: currentFile} = await this.fapFile(id, fileId);
    if (!file) return null;
    const isCurrent = file.id === currentFile?.id;
    const stored = await this.ocr.read(id, file.id);
    if (this.running.has(`${id}:${file.id}`))
      return {...(stored || {isFap: true, hasDifferences: false, diffs: [], notedDiffs: []}), status: 'processing', isCurrent};
    if (!stored) return null;
    const form = await this.formFor(id, file.id, actor, isCurrent);
    const full = await this.complete(stored, form);
    if (!isCurrent) return {...full, isCurrent};
    // compared with the data frozen at the upload: the screen says when the form changed since, also after the file was submitted (the same check as the Submit tab)
    return {...full, isCurrent, needsRerun: await this.applications.signedFileOutOfDate(id, 'fap', actor)};
  }

  /** The review is closed or edited on the current file only: an earlier file is history. */
  private async currentFileOrRefuse(id: string) {
    const {file} = await this.documents.currentFapFile(id);
    if (!file) throw new Problem(404, 'No FAP document has been uploaded yet.');
    return file;
  }

  async saveRemarks(id: string, remarks: string, actor: Actor) {
    const file = await this.currentFileOrRefuse(id);
    const detail: any = await this.applications.detail(id, actor);
    ensure(!detail?.comparisonLocked, 'The FAP document is submitted or approved, so the verification remarks cannot be changed.', 409, undefined, 'LOCKED');
    ensure(!detail?.comparisonReviewLocked, 'The FAP document was already submitted, so the verification remarks cannot be changed.', 409, undefined, 'LOCKED');
    const plain = (html?: string | null) => htmlToPlain(html, {lines: false});
    const before = plain((await this.ocr.read(id, file.id))?.remarks);
    await this.ocr.saveRemarks(id, file.id, remarks, userId(actor));
    // remarks of a file whose scan is not ready are not stored: the trail records what is there now
    const after = plain((await this.ocr.read(id, file.id))?.remarks);
    if (before === after) return;
    await recordActivity(
      {
        applicationId: id,
        ...ACTIVITY_ITEM.comparison,
        actionType: 'UPDATE',
        title: `Verification remarks saved for ${file.fileName}`,
        details: after,
        changes: [{section: ACTIVITY_ITEM.comparison.section, subSection: 'Signed FAP', field: 'remarks', label: 'Verification remarks', oldValue: before, newValue: after}],
      },
      actor,
    );
  }

  /** A FAP file was removed: its stored comparison goes with it. */
  forget(fileId: string) {
    return this.ocr.clear(fileId);
  }
}
