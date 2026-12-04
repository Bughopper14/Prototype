import path from 'node:path';
import type {Pool} from 'mysql2/promise';
import {
  BLOCKED_CUSTOM_FILE_TYPES,
  DEFAULT_DOCUMENT_FILE_TYPES,
  canonicalizeDocumentFileTypeKey,
  documentFileTypeExtensions,
  documentFileTypeMime,
  documentFileTypePrimaryExtension,
  formatDocumentFileTypes,
  normalizeDocumentFileTypes,
  type DocumentFileTypeKey,
} from '@liugong/shared';
import {CRM} from '../../../core/db/crm-tables';
import {Problem} from '../../../core/domain';
import {documentExtension} from '../../../core/storage';

const IMAGE_SIGNATURES = {
  png: Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]),
  ole2: Buffer.from([0xd0, 0xcf, 0x11, 0xe0, 0xa1, 0xb1, 0x1a, 0xe1]),
  rar: Buffer.from([0x52, 0x61, 0x72, 0x21, 0x1a, 0x07]),
  sevenZ: Buffer.from([0x37, 0x7a, 0xbc, 0xaf, 0x27, 0x1c]),
};

const HEIC_BRANDS = new Set(['heic', 'heix', 'hevc', 'hevx', 'mif1', 'msf1']);

const ZIP_OOXML_BY_EXT: Record<string, DocumentFileTypeKey> = {
  '.docx': 'DOCX',
  '.xlsx': 'XLSX',
  '.pptx': 'PPTX',
  '.odt': 'ODT',
  '.ods': 'ODS',
  '.odp': 'ODP',
  '.zip': 'ZIP',
};

const OLE2_BY_EXT: Record<string, DocumentFileTypeKey> = {
  '.doc': 'DOC',
  '.xls': 'XLS',
  '.ppt': 'PPT',
  '.msg': 'MSG',
};

const TEXT_TYPES = new Set(['CSV', 'TXT', 'XML', 'JSON', 'RTF']);

const STRICT_BINARY_TYPES = new Set([
  'PDF',
  'PNG',
  'JPEG',
  'WEBP',
  'HEIC',
  'GIF',
  'BMP',
  'TIFF',
  'ZIP',
  'DOCX',
  'XLSX',
  'PPTX',
  'ODT',
  'ODS',
  'ODP',
  'RAR',
  '7Z',
]);

function isExecutableBinary(buf: Buffer): boolean {
  if (buf.length < 2) return false;
  if (buf[0] === 0x4d && buf[1] === 0x5a) return true;
  if (buf.length >= 4 && buf[0] === 0x7f && buf[1] === 0x45 && buf[2] === 0x4c && buf[3] === 0x46) return true;
  if (buf[0] === 0x23 && buf[1] === 0x21) return true;
  return false;
}

function detectKnownMagicType(buffer: Buffer, ext: string, mime: string): DocumentFileTypeKey | null {
  const head = buffer.subarray(0, 12);
  const genericMime = !mime || mime === 'application/octet-stream';

  if ((mime === 'application/pdf' || ext === '.pdf' || genericMime) && head.subarray(0, 5).toString() === '%PDF-') {
    return 'PDF';
  }
  if ((mime === 'image/png' || ext === '.png' || genericMime) && head.subarray(0, 8).equals(IMAGE_SIGNATURES.png)) {
    return 'PNG';
  }
  if (
    (mime === 'image/jpeg' || mime === 'image/jpg' || ext === '.jpg' || ext === '.jpeg' || genericMime) &&
    head.length >= 3 &&
    head[0] === 0xff &&
    head[1] === 0xd8 &&
    head[2] === 0xff
  ) {
    return 'JPEG';
  }
  if (
    (mime === 'image/webp' || ext === '.webp' || genericMime) &&
    head.subarray(0, 4).toString() === 'RIFF' &&
    head.subarray(8, 12).toString() === 'WEBP'
  ) {
    return 'WEBP';
  }
  if (
    (mime === 'image/heic' || mime === 'image/heif' || ext === '.heic' || ext === '.heif' || genericMime) &&
    head.subarray(4, 8).toString() === 'ftyp' &&
    HEIC_BRANDS.has(head.subarray(8, 12).toString())
  ) {
    return 'HEIC';
  }
  const gifHead = head.subarray(0, 6).toString();
  if (gifHead === 'GIF87a' || gifHead === 'GIF89a') {
    return 'GIF';
  }
  if (head.length >= 2 && head[0] === 0x42 && head[1] === 0x4d && (ext === '.bmp' || mime.includes('bmp'))) {
    return 'BMP';
  }
  if (
    head.length >= 4 &&
    ((head[0] === 0x49 && head[1] === 0x49 && head[2] === 0x2a && head[3] === 0x00) ||
      (head[0] === 0x4d && head[1] === 0x4d && head[2] === 0x00 && head[3] === 0x2a))
  ) {
    return 'TIFF';
  }
  if (
    head.length >= 4 &&
    head[0] === 0x50 &&
    head[1] === 0x4b &&
    ((head[2] === 0x03 && head[3] === 0x04) || (head[2] === 0x05 && head[3] === 0x06) || (head[2] === 0x07 && head[3] === 0x08))
  ) {
    return ZIP_OOXML_BY_EXT[ext] ?? (ext ? canonicalizeDocumentFileTypeKey(ext) : null) ?? 'ZIP';
  }
  if (head.subarray(0, 8).equals(IMAGE_SIGNATURES.ole2)) {
    return OLE2_BY_EXT[ext] ?? (ext ? canonicalizeDocumentFileTypeKey(ext) : null);
  }
  if (head.subarray(0, 6).equals(IMAGE_SIGNATURES.rar)) return 'RAR';
  if (head.subarray(0, 6).equals(IMAGE_SIGNATURES.sevenZ)) return '7Z';
  if (head.subarray(0, 5).toString() === '{\\rtf') return ext === '.doc' ? 'DOC' : 'RTF';
  return null;
}

/** Validates file signature & extension against allowed master document file types. */
export function detectValidUploadType(
  file: {buffer: Buffer; mimetype: string; originalname: string},
  allowedTypes: readonly string[],
): DocumentFileTypeKey | null {
  if (!file.buffer?.length || isExecutableBinary(file.buffer)) return null;

  const mime = String(file.mimetype || '').trim().toLowerCase();
  const ext = path.extname(file.originalname || '').trim().toLowerCase();
  const cleanExtKey = ext ? ext.slice(1).toUpperCase() : '';
  if (cleanExtKey && BLOCKED_CUSTOM_FILE_TYPES.has(cleanExtKey)) return null;

  const magic = detectKnownMagicType(file.buffer, ext, mime);
  if (magic) {
    if (ext && !documentFileTypeExtensions(magic).includes(ext)) {
      const extKey = canonicalizeDocumentFileTypeKey(ext);
      if (extKey && extKey !== magic) return null;
    }
    return magic;
  }

  const extCandidate = ext ? canonicalizeDocumentFileTypeKey(ext) : null;
  if (extCandidate && allowedTypes.includes(extCandidate)) {
    if (STRICT_BINARY_TYPES.has(extCandidate)) {
      return null;
    }
    const sample = file.buffer.subarray(0, Math.min(file.buffer.length, 8192));
    if (TEXT_TYPES.has(extCandidate) && sample.includes(0x00)) return null;
    return extCandidate;
  }
  return null;
}

/** Resolves the master document rule (`code` + `accepted_file_types`) from a direct `documentTypeId`, application checklist row, or ordered `candidateCodes`. */
export async function resolveUploadRuleForDocument(
  pool: Pool,
  opts: {
    applicationId?: string | null;
    documentTypeId?: string | null;
    candidateCodes?: readonly string[];
  },
): Promise<{code: string | null; allowedTypes: string[]}> {
  const cleanCodes = (opts.candidateCodes || [])
    .map(c => String(c || '').trim().toUpperCase())
    .filter(Boolean);

  if (opts.documentTypeId) {
    const [[byId]] = await pool.execute<any[]>(
      `SELECT code, accepted_file_types FROM ${CRM.masterDocumentTypes} WHERE id=? LIMIT 1`,
      [opts.documentTypeId],
    );
    if (byId) {
      return {
        code: String(byId.code || '').toUpperCase() || cleanCodes[0] || null,
        allowedTypes: normalizeDocumentFileTypes(byId.accepted_file_types),
      };
    }
  }

  let resolvedCode: string | null = cleanCodes[0] || null;

  if (cleanCodes.length > 1 && opts.applicationId) {
    const [chkRows] = await pool.query<any[]>(
      `SELECT COALESCE(t.code, c.document_code) AS code, t.accepted_file_types
       FROM ${CRM.applicationDocumentChecklists} c
       LEFT JOIN ${CRM.masterDocumentTypes} t ON t.id = c.document_type_id OR t.code = c.document_code
       WHERE c.application_id = ? AND COALESCE(t.code, c.document_code) IN (?)`,
      [opts.applicationId, cleanCodes],
    );
    for (const candidate of cleanCodes) {
      const hit = (chkRows as any[]).find(r => String(r.code || '').toUpperCase() === candidate);
      if (hit) {
        resolvedCode = candidate;
        if (hit.accepted_file_types) {
          return {
            code: resolvedCode,
            allowedTypes: normalizeDocumentFileTypes(hit.accepted_file_types),
          };
        }
        break;
      }
    }
  }

  if (resolvedCode) {
    const [[docRule]] = await pool.execute<any[]>(
      `SELECT accepted_file_types FROM ${CRM.masterDocumentTypes} WHERE code=? LIMIT 1`,
      [resolvedCode],
    );
    if (docRule) {
      return {
        code: resolvedCode,
        allowedTypes: normalizeDocumentFileTypes(docRule.accepted_file_types),
      };
    }
  }

  return {
    code: resolvedCode,
    allowedTypes: [...DEFAULT_DOCUMENT_FILE_TYPES],
  };
}

/** Validates an uploaded file against crm_master_document_types.accepted_file_types and returns canonical storage metadata. */
export async function validateUploadedDocumentFile(
  pool: Pool,
  opts: {
    file: {buffer: Buffer; mimetype: string; originalname: string};
    applicationId?: string | null;
    documentTypeId?: string | null;
    candidateCodes?: readonly string[];
  },
): Promise<{
  code: string | null;
  allowedTypes: string[];
  detectedType: DocumentFileTypeKey;
  extension: string;
  mimeType: string;
}> {
  const {code, allowedTypes} = await resolveUploadRuleForDocument(pool, opts);
  const detectedType = detectValidUploadType(opts.file, allowedTypes);
  if (!detectedType) {
    throw new Problem(422, `Upload a valid ${formatDocumentFileTypes(allowedTypes)} file`);
  }
  if (!allowedTypes.includes(detectedType)) {
    throw new Problem(
      422,
      `File type ${detectedType} is not allowed for this document. Accepted files: ${formatDocumentFileTypes(allowedTypes)}.`,
    );
  }
  return {
    code,
    allowedTypes,
    detectedType,
    extension:
      documentFileTypePrimaryExtension(detectedType, opts.file.originalname) ||
      documentExtension(opts.file.originalname, opts.file.mimetype),
    mimeType: documentFileTypeMime(detectedType) || opts.file.mimetype || 'application/octet-stream',
  };
}
