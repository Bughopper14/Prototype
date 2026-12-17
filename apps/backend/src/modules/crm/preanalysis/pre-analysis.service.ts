import {
  UPLOAD_DOCUMENT,
  businessToday,
  detectDocumentFileType,
  documentFileTypeMime,
  documentFileTypePrimaryExtension,
  formatDocumentFileTypes,
  formatMegabytes,
  screenOfForm,
} from '@liugong/shared';
import {Injectable} from '@nestjs/common';
import {CRM_STORAGE_MODULE} from '../../../core/db/crm-tables';
import {CrmDatabase} from '../../../core/db/crm-database';
import {ensure} from '../../../core/domain';
import {StorageService} from '../../../core/storage';
import {ApplicationsService} from '../applications/applications.service';
import {PA_QA_DOCUMENT} from '../applications/constants';
import {submittedFiles} from '../applications/workflow/file-approval';
import {FormFileChecklist} from '../documents/form-file-checklist';
import {detectValidUploadType} from '../documents/document-file-validation';
import {allowedUploadTypes} from '../documents/upload-file-types';
import {MAX_UPLOAD_BYTES} from '../../../core/upload-limit';
import type {Actor} from '../../users/auth/session';
import {PreAnalysisFreezeRepository} from './pre-analysis-freeze.repository';
import {PreAnalysisRepository, type StoredPreAnalysis} from './pre-analysis.repository';
import {createBlankPreAnalysisData} from './store/defaults';
import {toWrite, type PaWrite} from './store/form-mapping';
import {generatePreAnalysisNo} from './store/numbering';
import {userId} from '../../../core/db/user-id';
import {ACTIVITY_ITEM, recordActivity} from '../activity/activity-log';
import {footerDateNote} from '../activity/print-note';
import {paDocumentSections, signatureDate} from './comparison/pa-doc-fields';
import {SIGNATORY_DATE} from './comparison/pa-ocr.repository';

/** A value the form has not filled in yet. */
const missing = (v: unknown) => !v || String(v).trim() === '';
const by = (actor: Actor) => userId(actor);

/** The form and its version (the time of its last change, to be sent back when saving). */
export type PreAnalysisForm = {data: any; version: string; /** the stage was submitted or approved: the form cannot be changed */ locked?: boolean};

/**
 * What the QA document may be: the FILE business rule of its document type (UPLOAD_DOCUMENT.QA_DOCUMENT), else the default file-type rule
 * (SVG, HTML and scripts are never allowed). A file stored earlier is sent back with its own type, whatever the rule says now.
 */
const mimeOfExtension = (ext: string) => {
  const type = detectDocumentFileType(`file${ext}`);
  return (type ? documentFileTypeMime(type) : undefined) ?? 'application/octet-stream';
};

/** A file of the form (the QA document): the screens send and read it as a data URL, the table keeps its path in the storage. */
type FileField = {key: 'qaDocumentFile'; column: 'qa_document_path'; jenis: string};
const FILE_FIELDS: FileField[] = [
  {key: 'qaDocumentFile', column: 'qa_document_path', jenis: 'PREANALYSIS_QA'},
];

/**
 * A print can fix a signature date while the form is open on another screen, which still has that box empty. An empty date therefore never erases
 * a stored one, unless the user emptied the box (Reset to Today, `dateCleared`).
 */
function keepStoredDates(sent: unknown, stored: any[] | undefined) {
  if (!Array.isArray(sent) || !stored?.length) return sent;
  const name = (s: any) => String(s?.name ?? '').trim().toLowerCase();
  const left = [...stored];
  return sent.map(s => {
    const at = left.findIndex(x => name(x) === name(s) && String(x.role ?? '').trim() === String(s?.role ?? '').trim());
    const [was] = at < 0 ? [] : left.splice(at, 1);
    return s && !s.signatureDate && !s.dateCleared && was?.signatureDate ? {...s, signatureDate: was.signatureDate} : s;
  });
}

/** Loading and saving the Pre-Analysis of an application. */
@Injectable()
export class PreAnalysisService {
  constructor(
    private readonly db: CrmDatabase,
    private readonly applications: ApplicationsService,
    private readonly repo: PreAnalysisRepository,
    private readonly storage: StorageService,
    private readonly checklist: FormFileChecklist,
    private readonly freezes: PreAnalysisFreezeRepository,
  ) {}

  /** The stored form with its files as data URLs; the first time it is opened it is created from the application. */
  async get(id: string, actor: Actor): Promise<PreAnalysisForm> {
    const app: any = await this.applications.detailOr404(id, actor);
    let stored = await this.repo.load(id);
    if (!stored) {
      stored = await this.ensureForm(id, actor, app);
    } else {
      // The company name that was still empty when the form was created follows the application (without counting as the user's own save).
      const company = app.customer?.companyName || app.companyName;
      if (company && !stored.data.customerProjectName && (await this.repo.fillCustomerName(id, company))) stored = (await this.repo.load(id))!;
    }
    return {data: await this.withFiles(stored), version: stored.version, locked: !!stored.locked};
  }

  /**
   * The stored form, made from the application the first time it is needed: when the form is first opened, and before a signed Pre-analysis is
   * stored (that file is frozen against the form, so it must be the form the screen will show, not an empty one). `app` is the application detail.
   */
  async ensureForm(id: string, actor: Actor, app?: any): Promise<StoredPreAnalysis> {
    const existing = await this.repo.load(id);
    if (existing) return existing;
    const detail = app ?? (await this.applications.detailOr404(id, actor));
    // The form starts without a Pre-Analysis number; it is made on request (generateNumber).
    try {
      await this.repo.save(id, toWrite(createBlankPreAnalysisData(await this.withNames(detail))), by(actor), null, true);
    } catch (e: any) {
      // another request made the form at the same moment: use that one
      if (e?.errno !== 1062) throw e;
    }
    return (await this.repo.load(id))!;
  }

  /** The application with the names the form shows (area, PIC position) instead of the ids / codes it stores. */
  private async withNames(app: any) {
    const names = await this.repo.names([app.province, app.city, app.pic?.position]);
    const name = (v: unknown) => (typeof v === 'string' ? (names.get(v) ?? v) : v);
    return {
      ...app,
      province: name(app.province),
      city: name(app.city),
      pic: app.pic && {...app.pic, position: name(app.pic.position)},
    };
  }

  /** The form as the screens read it: the files of the table are put back as data URLs. */
  private async withFiles(stored: StoredPreAnalysis) {
    const data = {...stored.data};
    for (const field of FILE_FIELDS) {
      const key = stored.rows.header[field.column] as string | null;
      data[field.key] = '';
      if (!key) continue;
      try {
        const body = await this.storage.read(key);
        const ext = key.slice(key.lastIndexOf('.')).toLowerCase();
        data[field.key] = `data:${mimeOfExtension(ext)};base64,${body.toString('base64')}`;
      } catch {
        // a file that is gone from the storage shows as no file
      }
    }
    return data;
  }

  /**
   * Stores the files a screen sent as data URLs (and removes the ones it cleared). A file that is the same as the stored one is left alone, so
   * saving again does not make a copy. Returns the column values to write, whether anything changed, the new files written (to remove again when the save
   * fails) and the old files to put in the bin once it succeeded: the bin is only used after the form points to the new file.
   */
  private async storeFiles(applicationNumber: string, data: any, stored: StoredPreAnalysis | null) {
    const columns: Record<string, string | null> = {};
    const written: string[] = [];
    const toBin: string[] = [];
    let changed = false;
    for (const field of FILE_FIELDS) {
      const incoming = typeof data[field.key] === 'string' ? (data[field.key] as string) : undefined;
      if (incoming === undefined) continue;
      const current = (stored?.rows.header[field.column] as string | null | undefined) ?? null;
      if (!incoming) {
        if (current) {
          toBin.push(current);
          columns[field.column] = null;
          changed = true;
        }
        continue;
      }
      const match = /^data:([^;,]+);base64,(.*)$/s.exec(incoming);
      if (!match) continue; // not a file payload: leave what is stored
      const declared = detectDocumentFileType(null, match[1]);
      const allowed = await allowedUploadTypes(this.db.pool, UPLOAD_DOCUMENT.QA_DOCUMENT);
      ensure(allowed.length > 0, 'Unable to upload the QA document. Please contact the IT team.', 422);
      const typeError = `This file type is not accepted here. Accepted files: ${formatDocumentFileTypes(allowed)}.`;
      ensure(declared && allowed.includes(declared), typeError, 422);
      const tooBig = `The file is larger than the ${formatMegabytes(MAX_UPLOAD_BYTES)} limit.`;
      ensure(Math.floor((match[2].length * 3) / 4) <= MAX_UPLOAD_BYTES, tooBig, 422);
      const body = Buffer.from(match[2], 'base64');
      ensure(body.length <= MAX_UPLOAD_BYTES, tooBig, 422);
      // the content decides, not the type the screen declared: the first bytes must be the file type that was declared
      const ext = documentFileTypePrimaryExtension(declared!);
      const real = detectValidUploadType({buffer: body, mimetype: match[1].toLowerCase(), originalname: `file${ext}`}, allowed);
      ensure(real === declared, typeError, 422);
      if (current && (await this.storage.read(current).then(old => old.equals(body), () => false))) continue;
      const saved = await this.storage.saveDocument(CRM_STORAGE_MODULE, applicationNumber, field.jenis, ext, body);
      written.push(saved.key);
      if (current) toBin.push(current);
      columns[field.column] = saved.key;
      changed = true;
    }
    return {columns, changed, written, toBin};
  }

  /** Saves the form; `expectedVersion` is the version the screen loaded (a newer one made by someone else is refused). */
  async save(id: string, body: unknown, actor: Actor, expectedVersion?: string | null): Promise<PreAnalysisForm> {
    ensure(body && typeof body === 'object' && !Array.isArray(body), 'The Pre-Analysis data is not valid.', 422);
    const app: any = await this.applications.detailOr404(id, actor);
    const data: any = {...(body as object)};
    const stored = await this.repo.load(id);
    ensure(!stored?.locked, 'The Pre-Analysis is submitted or approved and cannot be changed.', 409, undefined, 'LOCKED');
    // The Pre-Analysis number is never saved from a form (whatever the screen sends is ignored): it is made on request (generateNumber). The company follows the application when empty
    if (missing(data.customerProjectName))
      data.customerProjectName = app.customer?.companyName || app.companyName || data.customerProjectName;

    data.signatories = keepStoredDates(data.signatories, stored?.data.signatories);

    // business rules: only values changed by this save are checked (a stored value stays valid)
    await this.applications.assertBusinessRules({preAnalysis: stored?.data ?? {}}, {preAnalysis: {...(stored?.data ?? {}), ...data}}, 'PRE_ANALYSIS');
    const write = toWrite(data);
    const files = await this.storeFiles(app.applicationNumber || app.application_number || id, data, stored);
    Object.assign(write.header, files.columns);
    // the QA file is named like every document of the checklist (PREANALYSIS_QA_<application number>_NNN): the name the screen sends is never kept
    const qaKey = 'qa_document_path' in files.columns ? files.columns.qa_document_path : ((stored?.rows.header.qa_document_path as string | null | undefined) ?? null);
    if (qaKey) write.header.qa_document_name = qaKey.slice(qaKey.lastIndexOf('/') + 1);

    // nothing to write when the stored form already says the same (blank values and key order do not count)
    const same = (a: PaWrite, b: PaWrite) => JSON.stringify(a) === JSON.stringify(b);
    if (stored && !files.changed && same(write, toWrite(stored.data))) return {data: await this.withFiles(stored), version: stored.version};

    try {
      await this.repo.save(id, write, by(actor), expectedVersion);
    } catch (e) {
      // the form was not saved (for instance a newer version by someone else): the files written for it are put away again, the old ones stay where they are
      for (const key of files.written) await this.storage.moveToBin(key).catch(() => undefined);
      throw e;
    }
    // the QA file is also a file of the document checklist: it is put there, and what the checklist replaced or kept as history is not moved to the bin here
    let handled = new Set<string>();
    try {
      if (files.changed || qaKey) handled = (await this.checklist.sync(id, PA_QA_DOCUMENT, qaKey, by(actor), submittedFiles(app.documentChecks || []))).handled;
    } catch (e) {
      // the form is saved: the checklist catches up with the next save (the step only acts when the two differ)
      console.error(`The QA file of ${id} could not be put in the document checklist:`, e instanceof Error ? e.message : e);
    }
    for (const key of files.toBin) if (!handled.has(key)) await this.storage.moveToBin(key).catch(() => undefined);
    await this.applications.touchScreenStage(null, id, 'PRE_ANALYSIS', actor);
    const saved = (await this.repo.load(id))!;
    await this.recordChanges(id, app, stored?.data ?? null, saved.data, actor);
    return {data: await this.withFiles(saved), version: saved.version};
  }

  /**
   * What a save changed, field by field, for the Activity tab: the fields are the pieces of the printed Pre-analysis (pa-doc-fields), so
   * every field of the form counts, with the label and value as the document shows them. A save that changed nothing is not recorded.
   * The save is committed already: a failure here is only logged.
   */
  private async recordChanges(id: string, app: any, before: any, after: any, actor: Actor) {
    try {
      const changes = this.changedFields(before, after);
      if (!changes.length) return;
      const short = (v: string) => (v.length > 80 ? `${v.slice(0, 80)}...` : v);
      await recordActivity(
        {
          applicationId: id,
          stageCode: this.stageCodeOf(app),
          ...ACTIVITY_ITEM.preAnalysis,
          actionType: 'UPDATE',
          title: `${ACTIVITY_ITEM.preAnalysis.section} saved: ${changes.length} ${changes.length === 1 ? 'field' : 'fields'} changed`,
          details: changes.slice(0, 3).map(c => `${c.subSection}, ${c.label}: ${short(c.oldValue)} to ${short(c.newValue)}`).join('; '),
          changes: changes.slice(0, 500),
        },
        actor,
      );
    } catch (e) {
      console.error('Activity log failed:', (e as Error).message);
    }
  }

  private changedFields(before: any, after: any) {
    const fields = (form: any) =>
      new Map(
        paDocumentSections(form || {}).flatMap(s =>
          s.pieces.filter(p => !p.printedLabel && p.kind !== 'fixed').map(p => [p.key, {label: p.label, section: s.title, text: p.text.trim()}] as const),
        ),
      );
    const old = fields(before);
    const now = fields(after);
    return [...new Set([...old.keys(), ...now.keys()])].flatMap(key => {
      const o = old.get(key)?.text ?? '';
      const n = now.get(key)?.text ?? '';
      if (o === n) return [];
      const f = (now.get(key) ?? old.get(key))!;
      return [{section: ACTIVITY_ITEM.preAnalysis.section, subSection: f.section, field: key, label: f.label, oldValue: o || '(empty)', newValue: n || '(empty)'}];
    });
  }

  private stageCodeOf(app: any): string | null {
    return ((app?.workflow?.stages || []) as any[]).find(st => screenOfForm(st.formCode) === 'PRE_ANALYSIS')?.code ?? null;
  }

  /**
   * The form is being printed: a signatory box without a chosen date gets today and keeps it, so the system says what the paper says. Every print
   * is an entry of the Activity tab, with the dates on the paper. `footerDate` is the date in the footer when the user changed it. The browser
   * does not say whether the print dialog was cancelled, so the entry is of the Print button. Returns the signatories as they are stored now.
   */
  async print(id: string, actor: Actor, footerDate?: unknown): Promise<{signatories: any[]}> {
    const app: any = await this.applications.detailOr404(id, actor);
    const before = await this.ensureForm(id, actor, app);
    await this.freezes.fillSignatureDatesOfOpenForm(id, by(actor));
    const after = (await this.repo.load(id))!;
    const day = (iso: unknown) => signatureDate(iso).replace(/\s/g, '');
    const signatories = (after.data.signatories || []) as any[];
    const dates = signatories.filter(s => s.signatureDate).map(s => `${s.name || s.position} ${day(s.signatureDate)}`);
    const changes = this.changedFields(before.data, after.data).filter(c => SIGNATORY_DATE.test(c.field));
    await recordActivity(
      {
        applicationId: id,
        stageCode: this.stageCodeOf(app),
        ...ACTIVITY_ITEM.preAnalysis,
        actionType: 'PRINT',
        title: `Pre-Analysis ${after.data.preAnalysisNo || ''}`.trim() + ' printed',
        details: [
          dates.length ? `Signature dates: ${dates.join(', ')}` : '',
          footerDateNote(footerDate),
        ].filter(Boolean).join('; '),
        changes: changes.length ? changes : undefined,
      },
      actor,
    );
    return {signatories};
  }

  /**
   * Makes the Pre-Analysis number on request: the next one of the year, under a named lock so two applications never
   * share a number. A form that already has a number keeps it (409).
   */
  async generateNumber(id: string, actor: Actor): Promise<PreAnalysisForm> {
    const form = await this.get(id, actor);
    const stored = (await this.repo.load(id))!;
    ensure(!stored.locked, 'The Pre-Analysis is submitted or approved and cannot be changed.', 409, undefined, 'LOCKED');
    ensure(missing(form.data.preAnalysisNo), 'The Pre-Analysis number was already generated.', 409, undefined, 'DUPLICATE');
    const today = businessToday();
    return this.db.withNamedLock(
      `crm_preanalysis_number_${today.slice(0, 4)}`,
      async () => {
        // checked again under the lock: another request may have made the number, or the form was submitted, since the first check
        const now = (await this.repo.load(id))!;
        ensure(!now.locked, 'The Pre-Analysis is submitted or approved and cannot be changed.', 409, undefined, 'LOCKED');
        ensure(missing(now.data.preAnalysisNo), 'The Pre-Analysis number was already generated.', 409, undefined, 'DUPLICATE');
        await this.repo.setNumber(id, generatePreAnalysisNo(await this.repo.numbers(), today), by(actor));
        await this.applications.touchScreenStage(null, id, 'PRE_ANALYSIS', actor);
        const saved = (await this.repo.load(id))!;
        return {data: await this.withFiles(saved), version: saved.version};
      },
      'The Pre-Analysis number is being made by another user. Try again.',
    );
  }
}
