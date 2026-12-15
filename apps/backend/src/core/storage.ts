import {existsSync} from 'node:fs';
import fs from 'node:fs/promises';
import path from 'node:path';
import {Global, Injectable, Module} from '@nestjs/common';
import {KNOWN_DOCUMENT_FILE_TYPES} from '@liugong/shared';

/** Backend package directory (apps/backend), regardless of whether Node was started from repo root or apps/backend. */
function backendDir(): string {
  for (const rel of ['../..', '../../..']) {
    const candidate = path.resolve(__dirname, rel);
    if (existsSync(path.join(candidate, 'package.json'))) return candidate;
  }
  return process.cwd();
}

const resolveFromBackend = (p: string) => (path.isAbsolute(p) ? p : path.resolve(backendDir(), p));

/** Storage root: STORAGE_ROOT (relative to the backend folder, or absolute such as a NAS mount), default ./storage/crm/documents. */
function storageRoot() {
  if (process.env.STORAGE_ROOT) {
    return resolveFromBackend(process.env.STORAGE_ROOT);
  }
  const base = backendDir();
  const candidates = [
    path.resolve(base, './storage/crm/documents'),
    path.resolve(base, './storage/documents'),
    path.resolve(base, '../../storage/documents'),
  ];
  for (const c of candidates) {
    if (existsSync(c)) return c;
  }
  return candidates[0];
}

const SAFE_DOC_EXTS = new Set([
  '.pdf',
  '.png',
  '.jpg',
  '.jpeg',
  '.webp',
  '.heic',
  '.heif',
  '.avif',
  '.gif',
  '.bmp',
  '.tif',
  '.tiff',
  '.doc',
  '.docx',
  '.xls',
  '.xlsx',
  '.csv',
  '.ppt',
  '.pptx',
  '.txt',
  '.rtf',
  '.odt',
  '.ods',
  '.odp',
  '.zip',
  '.rar',
  '.7z',
  '.xml',
  '.json',
]);
/** MIME type to file extension, derived from the document file types the shared package defines (first extension of each type). image/heif and image/avif are kept as before. */
const MIME_TO_EXT: Record<string, string> = {
  ...Object.fromEntries(KNOWN_DOCUMENT_FILE_TYPES.flatMap(o => o.mimes.map(m => [m, o.exts[0]] as const))),
  'image/heif': '.heif',
  'image/avif': '.avif',
};

/** The safe extension of an upload: preserves valid file extension when present (so .csv is not renamed to .xls on Windows), otherwise resolves from MIME type, else .pdf. */
export function documentExtension(originalName: string, mimeType?: string): string {
  const rawExt = path.extname(originalName || '').toLowerCase();
  if (SAFE_DOC_EXTS.has(rawExt)) return rawExt;
  return (mimeType && MIME_TO_EXT[mimeType.toLowerCase()]) || '.pdf';
}

/** The part every file name of a document shares: jenisDoc_appNumber (or jenisDoc_appNumber_<stakeholderSeq> for stakeholder docs); the version number and extension are added when it is stored. */
export function documentBase(jenisDoc: string, appNumber: string, stakeholderSeq?: number | null): string {
  const cleanJenis = String(jenisDoc || '').toUpperCase().replace(/[^A-Z0-9_]/g, '') || 'DOC';
  const cleanApp = String(appNumber || 'APP').replace(/[^a-zA-Z0-9_-]/g, '') || 'APP';
  const seq = typeof stakeholderSeq === 'number' && Number.isFinite(stakeholderSeq) && stakeholderSeq >= 1 ? Math.trunc(stakeholderSeq) : null;
  return seq !== null ? `${cleanJenis}_${cleanApp}_${seq}` : `${cleanJenis}_${cleanApp}`;
}

/** Clean path segment under STORAGE_ROOT and STORAGE_TEMP. */
const cleanSegment = (value: string, fallback: string) => String(value || fallback).replace(/[^a-zA-Z0-9_-]/g, '') || fallback;
const folderOf = (applicationNumber: string) => cleanSegment(applicationNumber, 'unassigned');
function moduleOf(moduleName: string): string {
  const mod = String(moduleName || '')
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9_-]/g, '');
  if (!mod) throw new Error('Storage module name is required');
  return mod;
}

/** Temp folder for the scans OCR read: STORAGE_TEMP, default ./storage/crm/temp. Nothing is deleted from it automatically (housekeeping is manual, once a year). */
function storageTemp() {
  if (process.env.STORAGE_TEMP) {
    return resolveFromBackend(process.env.STORAGE_TEMP);
  }
  const base = backendDir();
  const candidates = [
    path.resolve(base, './storage/crm/temp'),
    path.resolve(base, './storage/temp'),
    path.resolve(base, '../../storage/temp'),
  ];
  for (const c of candidates) {
    if (existsSync(c)) return c;
  }
  return candidates[0];
}

/**
 * File storage on local disk or a mounted NAS, partitioned per module (`crm`, etc.).
 * Files of an application live under STORAGE_ROOT/<module>/<application number>/ as
 * `<JENIS>_<application number>_<NNN>.<ext>` (`NIB_A-001-26-00001_001.pdf`); NNN counts per document type from 001 (the last one + 1) and the
 * storage key of a file is that relative path (`<module>/<application number>/<file>`). The scans OCR reads are written to
 * STORAGE_TEMP/<module>/<application number>/ as `<JENIS>_<application number>_<NNN>_T<NN>.<ext>` (NNN the document number the scan would get,
 * T the attempt under it) and are not deleted automatically.
 */
@Injectable()
export class StorageService {
  /** Root of the stored files (STORAGE_ROOT). */
  readonly rootDir = storageRoot();
  readonly tempDir = storageTemp();

  /** A path under the root from a storage key, or null when the key leaves the root. */
  private within(key: string) {
    let cleanKey = String(key || '').replace(/^[\\/]+/, '');
    if (/^documents[\\/]+/i.test(cleanKey)) {
      cleanKey = cleanKey.replace(/^documents[\\/]+/i, '');
    }
    const file = path.resolve(this.rootDir, ...cleanKey.split(/[\/]+/).filter(Boolean));
    return file.startsWith(this.rootDir + path.sep) ? file : null;
  }

  /** Applications being numbered right now: one writer at a time per application, so two uploads never take the same number (also for different document types). */
  private readonly numbering = new Map<string, Promise<unknown>>();

  private serial<T>(key: string, work: () => Promise<T>): Promise<T> {
    const run = (this.numbering.get(key) ?? Promise.resolve()).then(work, work);
    const tail = run.catch(() => undefined);
    this.numbering.set(key, tail);
    void tail.then(() => {
      if (this.numbering.get(key) === tail) this.numbering.delete(key);
    });
    return run;
  }

  /** The numbers already used by one document type in an application folder and its bin/ subfolder (`<base>_001`, `<base>_002` ...). */
  private async usedNumbers(dir: string, base: string) {
    const [active, binned] = await Promise.all([
      fs.readdir(dir).catch(() => [] as string[]),
      fs.readdir(path.join(dir, 'bin')).catch(() => [] as string[]),
    ]);
    // `base` only holds letters, digits, _ and - (documentBase cleans it), so it needs no escaping
    const pattern = new RegExp(`^${base}_(\\d{3,})(?:_\\d+)?\\.[^.]+$`);
    return [...active, ...binned].map(name => pattern.exec(name)).filter((m): m is RegExpExecArray => !!m).map(m => Number(m[1]));
  }

  private static readonly number = (n: number) => String(n).padStart(3, '0');

  /**
   * Stores a file of an application (the document itself) under `<module>/<application number>/`: `<JENIS>_<application number>_<NNN>` (or
   * `<JENIS>_<application number>_<stakeholderSeq>_<NNN>` for stakeholder identity docs), NNN counting per document type from 001 (the highest
   * number of that type + 1), or `preferred` (the number its scan was filed under in temp) when nobody took it meanwhile. Returns the storage key and name.
   */
  saveDocument(
    moduleName: string,
    applicationNumber: string,
    jenisDoc: string,
    ext: string,
    body: Buffer,
    preferred?: number,
    stakeholderSeq?: number | null,
  ) {
    const mod = moduleOf(moduleName);
    const folder = folderOf(applicationNumber);
    const relDir = `${mod}/${folder}`;
    return this.serial(relDir, async () => {
      const dir = path.join(this.rootDir, mod, folder);
      await fs.mkdir(dir, {recursive: true});
      const base = documentBase(jenisDoc, applicationNumber, stakeholderSeq);
      const used = await this.usedNumbers(dir, base);
      let n = preferred !== undefined && !used.includes(preferred) ? preferred : used.length ? Math.max(...used) + 1 : 1;
      for (;; n++) {
        const fileName = `${base}_${StorageService.number(n)}${ext}`;
        try {
          await fs.writeFile(path.join(dir, fileName), body, {flag: 'wx'});
          return {key: `${relDir}/${fileName}`, fileName, number: n};
        } catch (e: any) {
          if (e?.code !== 'EEXIST') throw e;
        }
      }
    });
  }

  /**
   * Writes a scan for OCR to the temp folder of its module and application (`<module>/<application number>/`) and returns its path. It is named after
   * the document number it would get: `<JENIS>_<application number>_<NNN>_T<NN>`, NNN the next free document number of that type (from 001), NN the
   * running number (from 01) of the scans filed under that NNN (a scan that was not kept, e.g. the wrong document, leaves NNN free, so the next scan
   * is NNN_T02). Nothing is deleted from the temp folder automatically.
   */
  saveTemp(moduleName: string, applicationNumber: string, jenisDoc: string, ext: string, body: Buffer) {
    const mod = moduleOf(moduleName);
    const folder = folderOf(applicationNumber);
    const relDir = `${mod}/${folder}`;
    return this.serial(relDir, async () => {
      const base = documentBase(jenisDoc, applicationNumber);
      const used = await this.usedNumbers(path.join(this.rootDir, mod, folder), base);
      const n = used.length ? Math.max(...used) + 1 : 1;
      const dir = path.join(this.tempDir, mod, folder);
      await fs.mkdir(dir, {recursive: true});
      const prefix = `${base}_${StorageService.number(n)}_T`;
      const taken = (await fs.readdir(dir)).filter(name => name.startsWith(prefix)).map(name => /_T(\d+)\.[^.]+$/.exec(name)).filter((m): m is RegExpExecArray => !!m).map(m => Number(m[1]));
      for (let t = taken.length ? Math.max(...taken) + 1 : 1; ; t++) {
        const fileName = `${prefix}${String(t).padStart(2, '0')}${ext}`;
        try {
          await fs.writeFile(path.join(dir, fileName), body, {flag: 'wx'});
          return {key: `${relDir}/${fileName}`, fileName, absolutePath: path.join(dir, fileName), number: n};
        } catch (e: any) {
          if (e?.code !== 'EEXIST') throw e;
        }
      }
    });
  }

  /**
   * Moves a soft-deleted document into `<parent folder>/bin/<fileName>` (e.g. `<module>/<application number>/bin/<fileName>`) under STORAGE_ROOT
   * and returns its new storage key. Safe when the file is already in `bin/` or missing on disk.
   */
  async moveToBin(key: string): Promise<string> {
    const src = this.within(key);
    if (!src) throw new Error('Invalid storage key');
    // the same cleaned key as within(): an old key may still start with "documents/"
    const parts = path.relative(this.rootDir, src).split(path.sep).filter(Boolean);
    if (parts.length >= 2 && parts[parts.length - 2] === 'bin') return parts.join('/');
    // a key without a folder (only a file name) goes to unassigned/bin, not to a folder named after the file
    const folderParts = parts.length >= 2 ? parts.slice(0, -1) : ['unassigned'];
    const folderRel = folderParts.join('/');
    const fileName = parts[parts.length - 1] || path.basename(src);
    const binDir = path.join(this.rootDir, ...folderParts, 'bin');
    await fs.mkdir(binDir, {recursive: true});
    const ext = path.extname(fileName);
    const stem = path.basename(fileName, ext);
    let targetName = fileName;
    let dst = path.join(binDir, targetName);
    // not on disk (moved by an earlier attempt, or lost): nothing to move, so no new name is invented for a file that does not exist
    if (!(await fs.stat(src).then(() => true, () => false))) return `${folderRel}/bin/${targetName}`;
    if (await fs.stat(dst).then(() => true, () => false)) {
      targetName = `${stem}_${Date.now()}${ext}`;
      dst = path.join(binDir, targetName);
    }
    try {
      await fs.rename(src, dst);
    } catch (e: any) {
      if (e?.code === 'EXDEV') {
        await fs.copyFile(src, dst);
        await fs.unlink(src).catch(() => undefined);
      } else if (e?.code !== 'ENOENT') {
        throw e;
      }
    }
    return `${folderRel}/bin/${targetName}`;
  }

  /** Puts a moved file back at its earlier storage key (nothing to do when it never moved). */
  async moveBack(fromKey: string, toKey: string) {
    const src = this.within(fromKey);
    const dst = this.within(toKey);
    if (!src || !dst) throw new Error('Invalid storage key');
    if (src === dst) return;
    await fs.rename(src, dst).catch((e: any) => {
      if (e?.code !== 'ENOENT') throw e;
    });
  }

  /** Contents of a stored file. */
  async read(key: string) {
    const file = this.within(key);
    if (!file) throw new Error('Invalid storage key');
    return fs.readFile(file);
  }

  /** The absolute path of a file in the temp folder from its key (`<module>/<application number>/<file>`), or null when the key leaves the temp folder. */
  tempAbsolute(key: string) {
    const file = path.resolve(this.tempDir, ...String(key).split(/[\/]+/).filter(Boolean));
    return file.startsWith(this.tempDir + path.sep) ? file : null;
  }

  /** The absolute path of a stored file (for the OCR worker). */
  absolutePath(key: string) {
    const file = this.within(key);
    if (!file) throw new Error('Invalid storage key');
    return file;
  }

  /**
   * A stored file from its URL segments, or null when it must not be served: the path leaves the root, or it goes into a bin/ folder (deleted
   * files, for IT only).
   */
  documentPath(segments: string[]) {
    let cleanSegments = [...segments];
    if (cleanSegments[0]?.toLowerCase() === 'documents') {
      cleanSegments.shift();
    }
    const file = this.within(cleanSegments.join('/'));
    if (!file) return null;
    // Windows also reads "bin.", "bin " and "bin::$INDEX_ALLOCATION" as the folder bin
    const hidden = path.relative(this.rootDir, file).split(path.sep).some(part => part.includes(':') || part.replace(/[. ]+$/, '').toLowerCase() === 'bin');
    if (hidden) return null;
    return file;
  }
}

@Global()
@Module({providers: [StorageService], exports: [StorageService]})
export class StorageModule {}
