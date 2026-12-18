import {Injectable, Logger} from '@nestjs/common';
import {OTHER_DOCUMENT_CODE} from '@liugong/shared';
import {CRM, CRM_STORAGE_MODULE} from '../../../core/db/crm-tables';
import {CrmDatabase} from '../../../core/db/crm-database';
import {Problem, ensure} from '../../../core/domain';
import type {ApiRequest, ApiResponse} from '../../../core/http/api-request';
import {StorageService} from '../../../core/storage';
import {itemOfDocument, recordActivity} from '../activity/activity-log';
import {ApplicationsService} from '../applications/applications.service';
import {DEED_DOCUMENT, NPWP_COMPANY_KIND, PA_DOCUMENT} from '../applications/constants';
import {submittedFiles} from '../applications/workflow/file-approval';
import {FapComparisonService} from '../fap/fap-comparison.service';
import {PaComparisonService} from '../preanalysis/comparison/pa-comparison.service';
import {PreAnalysisService} from '../preanalysis/pre-analysis.service';
import {userId} from '../../../core/db/user-id';
import {OcrWorkerService, toOcrProblem} from '../ocr/ocr-worker.service';
import {validateUploadedDocumentFile} from './document-file-validation';
import {hashPdfPassword, pdfPasswordOf, pdfPasswordWrong} from './pdf-password';
import {allowedUploadTypes} from './upload-file-types';
import {DocumentsRepository, FAP_DOCUMENT_CODE, uploadPlaceOf} from './documents.repository';
import {SignedDocumentFreeze} from './signed-document-freeze';

export type UploadScreen = 'CHECKLIST' | 'COMPARISON' | 'PA_COMPARISON' | 'LEGAL';

/** Receives an uploaded document file: checks, stores the file, saves its row, and starts what follows (comparison, approval restart). */
@Injectable()
export class DocumentUploadService {
  private readonly logger = new Logger(DocumentUploadService.name);

  constructor(
    private readonly db: CrmDatabase,
    private readonly applications: ApplicationsService,
    private readonly documents: DocumentsRepository,
    private readonly comparisons: FapComparisonService,
    private readonly storage: StorageService,
    private readonly paComparisons: PaComparisonService,
    private readonly signed: SignedDocumentFreeze,
    private readonly preAnalysis: PreAnalysisService,
    private readonly ocr: OcrWorkerService,
  ) {}

  /** The result of `work` when it comes within 6 seconds, else `fallback`; a failure of `work` also gives `fallback`. The timer is cleared, so none stays alive. */
  private async withinMoment<T, F>(work: Promise<T>, fallback: F): Promise<T | F> {
    let timer: NodeJS.Timeout | undefined;
    try {
      return await Promise.race([work, new Promise<F>(resolve => (timer = setTimeout(() => resolve(fallback), 6000)))]);
    } catch {
      return fallback;
    } finally {
      if (timer) clearTimeout(timer);
    }
  }

  /** The rules that close a document to a new file (locks, approvals in progress). Run before the check scan and once more after it, because the scan can take minutes. */
  private async assertAllowed(id: string, current: any, row: any, code: string, checklistCode: string) {
    // a document of a stage that is shown locked (an earlier stage or group is not approved yet) takes no file
    const doc = row
      ? (current.documentChecks as any[]).find(d => d.id === row.id)
      : (current.documentChecks as any[]).find(d => String(d.documentCode).toUpperCase() === code);
    this.applications.assertStageOpen(current, doc?.stageCode ?? row?.stage_code);
    // A closed document takes nothing new, administrators included (see applications/workflow/file-locks).
    const rowLocked = row
      ? (current.documentChecks as any[]).some(d => d.id === row.id && d.addLocked)
      : (current.documentChecks as any[]).some(d => String(d.documentCode).toUpperCase() === code && d.addLocked);
    ensure(!rowLocked, 'This document is locked. Nothing can be added or replaced.', 409, undefined, 'LOCKED');
    if (!row && code === DEED_DOCUMENT) {
      const canAddDeed = !(current.fapStageApproved || current.fapFormLocked) || ((current.legal?.deeds || []) as any[]).some((d: any) => !d.frozen);
      ensure(canAddDeed, 'The FAP stage is submitted, so no new deed file can be uploaded.', 409, undefined, 'LOCKED');
    }
    // a signed FAP or Pre-analysis taken off the checklist comes back with its upload, but not once its stage is submitted
    if (!row && code === FAP_DOCUMENT_CODE) ensure(!(current.fapStageApproved || current.fapFormLocked), 'The FAP stage is submitted, so no FAP file can be uploaded.', 409, undefined, 'LOCKED');
    if (!row && code === PA_DOCUMENT) ensure(!((current as any).paStageApproved || (current as any).paFormLocked), 'The Pre-analysis is submitted, so no file can be uploaded.', 409, undefined, 'LOCKED');
    if (row && row.approval_status === 'IN_APPROVAL') {
      throw new Problem(409, 'The document is in approval, so no new file can be uploaded.', [], undefined, 'LOCKED');
    }
    // the FAP has one signed file: it is not replaced while an approval about it runs, nor after the FAP stage is approved
    if (checklistCode === FAP_DOCUMENT_CODE && (current.documentChecks as any[]).some(d => d.documentCode === FAP_DOCUMENT_CODE && d.replaceLocked)) {
      throw new Problem(409, 'The FAP document is in approval or the FAP stage is approved, so it cannot be replaced.', [], undefined, 'LOCKED');
    }
    // the Document Comparison approval is about the signed FAP file: it cannot change while that approval runs
    if (checklistCode === FAP_DOCUMENT_CODE && (await this.documents.comparisonRunning(id))) {
      throw new Problem(409, 'The document is in approval, so no new file can be uploaded.', [], undefined, 'LOCKED');
    }
    // the signed Pre-analysis has one file too, the same rule as the FAP: not replaced while an approval about it runs, nor after its stage is
    // submitted or approved; a rejected stage opens it again
    if (checklistCode === PA_DOCUMENT && (current.documentChecks as any[]).some(d => d.documentCode === PA_DOCUMENT && d.replaceLocked)) {
      throw new Problem(409, 'The Pre-analysis document is in approval or the Pre-analysis stage is submitted or approved, so it cannot be replaced.', [], undefined, 'LOCKED');
    }
  }

  async receive(req: ApiRequest, res: ApiResponse, screen: UploadScreen) {
    const id = req.params.id;
    const file = req.file;
    ensure(file, 'Choose a file');
    let current = await this.applications.detailOr404(id, req.actor);
    const subType = String(req.body.subType || req.body.sub_type || '').trim().toUpperCase();
    let row = await this.documents.checklistRow(this.db.pool, id, String(req.body.checklistId || req.body.documentCode || ''));
    const code = String(row?.code || req.body.documentCode || '').toUpperCase();
    const checklistCode = (row?.code || String(req.body.documentCode || req.body.checklistId || '')).toUpperCase();
    // each document type (and OTHER for custom typed checklist items without a master code) uses its own FILE business rules, else the default
    const uploadDocCode = row ? String(row.code || OTHER_DOCUMENT_CODE).toUpperCase() : checklistCode || OTHER_DOCUMENT_CODE;
    const validated = validateUploadedDocumentFile(file, await allowedUploadTypes(this.db.pool, uploadDocCode));
    await this.assertAllowed(id, current, row, code, checklistCode);
    // one file of a checklist document replaced by the new one (the signed FAP and Pre-analysis replace their one file on their own): a file of this
    // document that is not locked; a file that was handed in before stays as history, one that never was is thrown away like a deleted file
    const replaceFileId = String(req.body.replaceFileId || '').trim() || null;
    let replacedName: string | null = null;
    if (replaceFileId) {
      ensure(row && checklistCode !== FAP_DOCUMENT_CODE && checklistCode !== PA_DOCUMENT, 'Only a file of a checklist document can be replaced here.', 422);
      const target = ((current.documentChecks as any[]).find(d => d.id === row.id)?.files || []).find((f: any) => f.id === replaceFileId);
      ensure(target, 'The file to replace is not in this document.', 404);
      ensure(!target.locked, 'The file is submitted or approved, so it cannot be replaced.', 409, undefined, 'LOCKED');
      replacedName = String(target.originalFileName || target.fileName || '');
    }
    // which documents only come in through their form is set in crm_master_mapping_documents (block_manual_upload)
    const mappings = await this.documents.mappings();
    if (screen === 'COMPARISON') ensure(checklistCode === FAP_DOCUMENT_CODE, 'Only the FAP document can be uploaded here.', 422);
    else if (screen === 'PA_COMPARISON') ensure(checklistCode === PA_DOCUMENT, 'Only the Pre-analysis document can be uploaded here.', 422);
    else if (screen === 'LEGAL') ensure(checklistCode === DEED_DOCUMENT, 'Only deed documents can be uploaded here.', 422);
    else if (mappings.get(checklistCode)?.blockManualUpload || mappings.get(subType)?.blockManualUpload) {
      const via = mappings.get(checklistCode)?.blockManualUpload ? mappings.get(checklistCode)! : mappings.get(subType)!;
      throw new Problem(
        422,
        checklistCode === FAP_DOCUMENT_CODE
          ? 'The FAP document can only be uploaded through Document Comparison.'
          : checklistCode === PA_DOCUMENT
            ? 'The Pre-analysis document can only be uploaded through Document Comparison.'
            : `This document cannot be uploaded manually in the Document Checklist. Upload it through ${uploadPlaceOf(via)}.`,
      );
    }

    let jenisDoc = subType;
    if (!jenisDoc) {
      if (checklistCode === 'NPWP') {
        jenisDoc = NPWP_COMPANY_KIND;
      } else if (checklistCode === 'NIB') {
        jenisDoc = 'NIB';
      } else {
        jenisDoc = checklistCode.replace(/[^A-Z0-9_]/g, '') || 'DOC';
      }
    }

    let appNumber = current.applicationNumber || current.application_number;
    if (!appNumber) {
      const [appRows] = await this.db.pool.execute<any[]>(
        `SELECT application_number FROM ${CRM.applications} WHERE id = ? LIMIT 1`,
        [id],
      );
      appNumber = appRows[0]?.application_number || id;
    }

    // a password-protected signed FAP or Pre-analysis: without a password its scan below is refused with PDF_PASSWORD_REQUIRED and the screen asks for
    // it; with one the file is stored as uploaded and the password only as a hash (see pdf-password.ts). Other documents are not asked (user, 2026-12-16).
    let pdfPassword: string | undefined;
    let pdfPasswordHash: string | null = null;
    if ((checklistCode === FAP_DOCUMENT_CODE || checklistCode === PA_DOCUMENT) && validated.detectedType === 'PDF' && pdfPasswordOf(req.body)) {
      const check = await this.ocr.pdfPassword(file.buffer, pdfPasswordOf(req.body)).catch(err => {
        throw toOcrProblem(err);
      });
      if (check.protected) {
        if (!check.opens) throw pdfPasswordWrong();
        pdfPassword = pdfPasswordOf(req.body);
        pdfPasswordHash = await hashPdfPassword(pdfPassword!);
      }
    }

    // For FAP uploads, verify it is an actual FAP form before saving to storage/DB (also reuses the OCR result so it is scanned only once).
    let preExtractedFap: Record<string, any> | null = null;
    // what kind of document this is comes from the checklist row on the server, never from the sub type the client sends (it only names the stored file)
    if (checklistCode === FAP_DOCUMENT_CODE) {
      preExtractedFap = await this.comparisons.validateFapUpload(file.originalname, file.buffer, pdfPassword);
    }

    // the same for the signed Pre-analysis: a document that is not one is refused before it is stored (what was read is used for the comparison)
    let preExtractedPa: Record<string, any> | null = null;
    if (checklistCode === PA_DOCUMENT) {
      preExtractedPa = await this.paComparisons.validateUpload(file.originalname, file.buffer, pdfPassword);
    }

    // the scan above can take minutes: a submit or an approval that started meanwhile is looked at again before anything is stored
    if (checklistCode === FAP_DOCUMENT_CODE || checklistCode === PA_DOCUMENT) {
      current = await this.applications.detailOr404(id, req.actor);
      row = await this.documents.checklistRow(this.db.pool, id, String(req.body.checklistId || req.body.documentCode || ''));
      await this.assertAllowed(id, current, row, code, checklistCode);
    }
    // a signed Pre-analysis is frozen against the form: a form never opened yet is made now from the application, as its first open does,
    // so the file is not out of date the moment the form is opened
    if (checklistCode === PA_DOCUMENT) await this.preAnalysis.ensureForm(id, req.actor, current);

    // ONE copy, under the folder of the application, named <JENIS>_<application number>_<NNN>; the name the user uploaded is kept in the database only, never shown.
    const storedExt = validated.extension;
    const storedMime = validated.mimeType;
    const stored = await this.storage.saveDocument(CRM_STORAGE_MODULE, appNumber, jenisDoc, storedExt, file.buffer);
    const fileName = stored.fileName;
    const storagePath = stored.key;
    const by = userId(req.actor);
    const isSingleDoc = checklistCode === FAP_DOCUMENT_CODE || checklistCode === PA_DOCUMENT;
    let saved!: {id: string; checklistId: string; documentCode: string; removed: string[]; binMoves: {id: string; storagePath: string}[]};
    try {
      saved = await this.db.transaction(async conn => {
        const targetRow =
          row || (code === DEED_DOCUMENT || code === FAP_DOCUMENT_CODE || code === PA_DOCUMENT ? await this.documents.ensureMasterChecklistRow(conn, id, code, by) : null);
        const targetKey = targetRow?.id || String(req.body.checklistId || req.body.documentCode || '');
        const submitted = isSingleDoc ? submittedFiles(current.documentChecks || []) : undefined;
        if (submitted) {
          for (const [docCode, locked] of [
            [FAP_DOCUMENT_CODE, current.comparisonReviewLocked],
            [PA_DOCUMENT, current.paComparisonReviewLocked],
          ] as const) {
            if (!locked) continue;
            const doc = (current.documentChecks as any[]).find(d => String(d.documentCode).toUpperCase() === docCode);
            const cur = doc?.files?.find((x: any) => x.isCurrent) || doc?.files?.[doc.files.length - 1];
            if (cur?.id) submitted.add(cur.id);
          }
        }
        const added = await this.documents.addFile(
          conn,
          id,
          targetKey,
          {fileName, originalFileName: String(file.originalname || '').slice(0, 255) || null, storagePath, size: file.size, mimeType: storedMime, pdfPasswordHash},
          by,
          isSingleDoc
            ? {mode: 'SINGLE_DOC', plainReplace: true, submitted}
            : replaceFileId
              ? {mode: 'FILE', fileId: replaceFileId, plainReplace: true, submitted: submittedFiles(current.documentChecks || [])}
              : undefined,
        );
        // a signed FAP or Pre-analysis: the form it is compared with is frozen with the file, in this transaction
        await this.signed.freezeUpload(conn, added.documentCode, id, current, req.actor, added.id);
        return added;
      });
    } catch (e) {
      // the file was written before the save: without its row it goes to the bin, so no file is left that no document points at
      await this.storage.moveToBin(storagePath).catch(() => undefined);
      throw e;
    }
    // what the commit leaves to do comes first and does not depend on the audit trail: a step after it that throws must not lose the freeze and the scan of a saved file
    // the replaced files that were never submitted go to the bin now (never inside the transaction: a rollback would leave their rows pointing at nothing)
    await this.documents.moveRemovedToBin(saved.binMoves, key => this.storage.moveToBin(key));
    // the signed file it replaced was never submitted: its comparison and its upload snapshot go with it (the activity log keeps what happened)
    for (const old of saved.removed) {
      try {
        await this.signed.forget(old);
      } catch (e) {
        this.logger.error(`The comparison of the replaced file ${old} could not be removed: ${e instanceof Error ? e.message : String(e)}`);
      }
    }
    // the Pre-analysis is compared from the moment the file is saved, in the background (its form was frozen with the file)
    // (a scanned file is read whole in the background: it gets the password of this upload, kept in memory only)
    const paStarted = saved.documentCode === PA_DOCUMENT ? this.paComparisons.begin(id, req.actor, saved.id, preExtractedPa, pdfPassword) : null;

    // the audit entries and the restart of the stage approval are logged when they fail: the file is saved, the answer must say so
    try {
      // the entry names the file as the user chose it, the name it is stored under in brackets (for support), and the document by its name
      const checklistRow = (current.documentChecks as any[]).find(d => d.id === saved.checklistId);
      const original = String(file.originalname || '').trim() || fileName;
      await recordActivity(
        {
          applicationId: id,
          stageCode: checklistRow?.stageCode || current.workflowStage?.code,
          ...itemOfDocument(saved.documentCode),
          actionType: 'UPDATE',
          title: `Document uploaded: ${original === fileName ? fileName : `${original} (${fileName})`}`,
          details: `${checklistRow?.documentName || saved.documentCode}, ${file.mimetype}, ${file.size} bytes${replacedName ? `, replaces ${replacedName}` : ''}`,
          previousStatus: current.status,
          newStatus: current.status,
        },
        req.actor,
      );

      // the signed Pre-analysis has one current file: a new one takes its place, and the audit trail says so (the earlier file stays as history or is removed)
      if (saved.documentCode === PA_DOCUMENT) {
        const before = ((current.documentChecks as any[]).find(d => String(d.documentCode).toUpperCase() === PA_DOCUMENT)?.files || []) as any[];
        const previous = before.find(f => f.isCurrent) || before[before.length - 1];
        if (previous)
          await recordActivity(
            {applicationId: id, ...itemOfDocument(PA_DOCUMENT), actionType: 'UPDATE', title: `Signed Pre-analysis replaced: ${fileName}`, details: `It takes the place of ${previous.fileName}.`},
            req.actor,
          );
      }

      // a file added under a stage that waits for its approval (only what is connected to a section can be) starts that approval again
      if (
        screen === 'COMPARISON' ||
        screen === 'PA_COMPARISON' ||
        (current.documentChecks as any[]).some(d => String(d.documentCode).toUpperCase() === saved.documentCode && d.mappedSection) ||
        mappings.get(saved.documentCode)?.targetType === 'SECTION'
      )
        await this.applications.restartStageApproval(id, req.actor);
    } catch (e) {
      this.logger.error(`The file ${saved.id} was saved but a step after it failed: ${e instanceof Error ? e.stack || e.message : String(e)}`);
    }

    // Note: Do not auto-submit document approval here.
    // The user must manually click "Submit for Approval" on the document card to start the approval flow.

    let fapComparison: unknown = null;
    if (saved.documentCode === FAP_DOCUMENT_CODE) {
      // Give the OCR comparison a few seconds (reuses preExtractedFap when already validated above).
      fapComparison = await this.withinMoment(this.comparisons.run(id, req.actor, undefined, preExtractedFap, false, pdfPassword), {isFap: true, status: 'processing', diffs: []});
    }
    let paComparison: unknown = null;
    if (paStarted) {
      // the freeze and the comparison go on in the background; the answer waits a moment for them only when the file is already read (digital PDF)
      const processing = {fileId: saved.id, status: 'processing', isCurrent: true, diffs: [], notedDiffs: [], matched: [], systemValues: {}, documentValues: {}, remarks: '', notReadCount: 0, pages: null};
      paComparison = Array.isArray(preExtractedPa?.tokens) ? await this.withinMoment(paStarted, processing) : processing;
    }
    res.status(201);
    return {
      id: saved.id,
      checklistId: saved.checklistId,
      fileName,
      storagePath,
      fileSize: file.size,
      mimeType: file.mimetype,
      uploadedBy: by,
      fapComparison,
      paComparison,
    };
  }
}
