import {businessToday} from '@liugong/shared';
import {Injectable} from '@nestjs/common';
import {CrmDatabase} from '../../core/db/crm-database';
import {ensure} from '../../core/domain';
import {StorageService} from '../../core/storage';
import {ApplicationsService} from '../applications/applications.service';
import type {Actor} from '../auth/session';
import {PreAnalysisRepository, type StoredPreAnalysis} from './pre-analysis.repository';
import {createBlankPreAnalysisData} from './store/defaults';
import {toWrite, type PaWrite} from './store/form-mapping';
import {generatePreAnalysisNo} from './store/numbering';
import {userId} from '../../core/db/user-id';

/** A value the form has not filled in yet (empty, or the "Auto (generated on save)" placeholder). */
const missing = (v: unknown) => !v || String(v).includes('Auto') || String(v).trim() === '';
const by = (actor: Actor) => userId(actor);

/** The form and its version (the time of its last change, to be sent back when saving). */
export type PreAnalysisForm = {data: any; version: string; /** the stage was submitted or approved: the form cannot be changed */ locked?: boolean};

const MIME_EXT: Record<string, string> = {
  'image/png': '.png', 'image/jpeg': '.jpg', 'image/jpg': '.jpg', 'image/gif': '.gif', 'image/webp': '.webp', 'image/svg+xml': '.svg',
  'application/pdf': '.pdf',
};
const EXT_MIME: Record<string, string> = Object.fromEntries(Object.entries(MIME_EXT).map(([mime, ext]) => [ext, mime]));
EXT_MIME['.jpeg'] = 'image/jpeg';

/** A file of the form (the QA document and the group chart): the screens send and read it as a data URL, the table keeps its path in the storage. */
type FileField = {key: 'qaDocumentFile' | 'groupStructureImage'; column: 'qa_document_path' | 'group_structure_image_path'; jenis: string};
const FILE_FIELDS: FileField[] = [
  {key: 'qaDocumentFile', column: 'qa_document_path', jenis: 'PREANALYSIS_QA'},
  {key: 'groupStructureImage', column: 'group_structure_image_path', jenis: 'PREANALYSIS_GROUP'},
];

/** Loading and saving the Pre-Analysis of an application. */
@Injectable()
export class PreAnalysisService {
  constructor(
    private readonly db: CrmDatabase,
    private readonly applications: ApplicationsService,
    private readonly repo: PreAnalysisRepository,
    private readonly storage: StorageService,
  ) {}

  /** The stored form with its files as data URLs; the first time it is opened it is created from the application. */
  async get(id: string, actor: Actor): Promise<PreAnalysisForm> {
    const app: any = await this.applications.detailOr404(id, actor);
    let stored = await this.repo.load(id);
    if (!stored) {
      // The form starts without a Pre-Analysis number; it is made on request (generateNumber).
      try {
        await this.repo.save(id, toWrite(createBlankPreAnalysisData(await this.withNames(app))), by(actor), null, true);
      } catch (e: any) {
        // another request opened the form for the first time at the same moment and made it: use that one
        if (e?.errno !== 1062) throw e;
      }
      stored = (await this.repo.load(id))!;
    } else {
      // The company name that was still empty when the form was created follows the application (without counting as the user's own save).
      const company = app.customer?.companyName || app.companyName;
      if (company && !stored.data.customerProjectName && (await this.repo.fillCustomerName(id, company))) stored = (await this.repo.load(id))!;
    }
    return {data: await this.withFiles(stored), version: stored.version, locked: !!stored.locked};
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
        data[field.key] = `data:${EXT_MIME[ext] ?? 'application/octet-stream'};base64,${body.toString('base64')}`;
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
      const ext = MIME_EXT[match[1].toLowerCase()];
      ensure(ext, 'This file type is not accepted here. Use an image (PNG, JPG, GIF, WEBP) or a PDF.', 422);
      const body = Buffer.from(match[2], 'base64');
      if (current && (await this.storage.read(current).then(old => old.equals(body), () => false))) continue;
      const saved = await this.storage.saveDocument(applicationNumber, field.jenis, ext, body);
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
    ensure(!stored?.locked, 'The Pre-Analysis is submitted or approved and cannot be changed.', 409);
    // The Pre-Analysis number is never saved from a form (whatever the screen sends is ignored): it is made on request (generateNumber). The company follows the application when empty
    if (missing(data.customerProjectName) || data.customerProjectName === 'New Applicant')
      data.customerProjectName = app.customer?.companyName || app.companyName || data.customerProjectName;

    const write = toWrite(data);
    const files = await this.storeFiles(app.applicationNumber || app.application_number || id, data, stored);
    Object.assign(write.header, files.columns);

    // nothing to write when the stored form already says the same (blank values and key order do not count; the signature date of today does not count before the first user save)
    const same = (a: PaWrite, b: PaWrite) => {
      const plain = (w: PaWrite) => {
        const copy: any = {...w, header: {...w.header}};
        if (!stored?.hasUserSave) delete copy.header.signature_date;
        return JSON.stringify(copy);
      };
      return plain(a) === plain(b);
    };
    if (stored && !files.changed && same(write, toWrite(stored.data))) return {data: await this.withFiles(stored), version: stored.version};

    try {
      await this.repo.save(id, write, by(actor), expectedVersion);
    } catch (e) {
      // the form was not saved (for instance a newer version by someone else): the files written for it are put away again, the old ones stay where they are
      for (const key of files.written) await this.storage.moveToBin(key).catch(() => undefined);
      throw e;
    }
    for (const key of files.toBin) await this.storage.moveToBin(key).catch(() => undefined);
    await this.applications.touchScreenStage(null, id, 'PRE_ANALYSIS', actor);
    const saved = (await this.repo.load(id))!;
    return {data: await this.withFiles(saved), version: saved.version};
  }

  /**
   * Makes the Pre-Analysis number on request: the next one of the year, under a named lock so two applications never
   * share a number. A form that already has a number keeps it (409).
   */
  async generateNumber(id: string, actor: Actor): Promise<PreAnalysisForm> {
    const form = await this.get(id, actor);
    const stored = (await this.repo.load(id))!;
    ensure(!stored.locked, 'The Pre-Analysis is submitted or approved and cannot be changed.', 409);
    ensure(missing(form.data.preAnalysisNo), 'The Pre-Analysis number was already generated.', 409);
    const today = businessToday();
    const lockName = `crm_preanalysis_number_${today.slice(0, 4)}`;
    const conn = await this.db.pool.getConnection();
    try {
      const [lock] = await conn.query<any[]>('SELECT GET_LOCK(?, 10) AS ok', [lockName]);
      ensure(Number(lock[0]?.ok) === 1, 'The Pre-Analysis number is being made by another user. Try again.', 409);
      try {
        await this.repo.setNumber(id, generatePreAnalysisNo(await this.repo.numbers(), today), by(actor));
        await this.applications.touchScreenStage(null, id, 'PRE_ANALYSIS', actor);
        const saved = (await this.repo.load(id))!;
        return {data: await this.withFiles(saved), version: saved.version};
      } finally {
        await conn.query('SELECT RELEASE_LOCK(?)', [lockName]);
      }
    } finally {
      conn.release();
    }
  }
}
