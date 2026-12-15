/**
 * The file types an upload can be. Which ones are allowed is controlled strictly by FILE business rules
 * (Master Data > Business Rules & Document Rules / Document Types, with `OTHER` for custom typed documents).
 * Without a FILE rule on the document type, uploads are refused until a rule is attached.
 */
export const OTHER_DOCUMENT_CODE = 'OTHER';

export const DOCUMENT_FILE_TYPE_OPTIONS = [
  {key: 'PDF', label: 'PDF', exts: ['.pdf'], mimes: ['application/pdf']},
  {key: 'PNG', label: 'PNG', exts: ['.png'], mimes: ['image/png']},
  {key: 'JPEG', label: 'JPG/JPEG', exts: ['.jpg', '.jpeg'], mimes: ['image/jpeg', 'image/jpg']},
  {key: 'WEBP', label: 'WEBP', exts: ['.webp'], mimes: ['image/webp']},
  {key: 'HEIC', label: 'HEIC', exts: ['.heic', '.heif'], mimes: ['image/heic', 'image/heif']},
] as const;

export type FileTypeOption = {
  key: string;
  label: string;
  exts: readonly string[];
  mimes: readonly string[];
};

const EXTRA_DOCUMENT_FILE_TYPE_OPTIONS: readonly FileTypeOption[] = [
  {
    key: 'DOCX',
    label: 'DOCX',
    exts: ['.docx'],
    mimes: ['application/vnd.openxmlformats-officedocument.wordprocessingml.document'],
  },
  {key: 'DOC', label: 'DOC', exts: ['.doc'], mimes: ['application/msword']},
  {
    key: 'XLSX',
    label: 'XLSX',
    exts: ['.xlsx'],
    mimes: ['application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'],
  },
  {key: 'XLS', label: 'XLS', exts: ['.xls'], mimes: ['application/vnd.ms-excel']},
  {key: 'CSV', label: 'CSV', exts: ['.csv'], mimes: ['text/csv', 'application/csv']},
  {
    key: 'PPTX',
    label: 'PPTX',
    exts: ['.pptx'],
    mimes: ['application/vnd.openxmlformats-officedocument.presentationml.presentation'],
  },
  {key: 'PPT', label: 'PPT', exts: ['.ppt'], mimes: ['application/vnd.ms-powerpoint']},
  {key: 'TXT', label: 'TXT', exts: ['.txt'], mimes: ['text/plain']},
  {key: 'RTF', label: 'RTF', exts: ['.rtf'], mimes: ['application/rtf', 'text/rtf']},
  {key: 'ODT', label: 'ODT', exts: ['.odt'], mimes: ['application/vnd.oasis.opendocument.text']},
  {key: 'ODS', label: 'ODS', exts: ['.ods'], mimes: ['application/vnd.oasis.opendocument.spreadsheet']},
  {key: 'ODP', label: 'ODP', exts: ['.odp'], mimes: ['application/vnd.oasis.opendocument.presentation']},
  {key: 'TIFF', label: 'TIFF', exts: ['.tiff', '.tif'], mimes: ['image/tiff']},
  {key: 'GIF', label: 'GIF', exts: ['.gif'], mimes: ['image/gif']},
  {key: 'BMP', label: 'BMP', exts: ['.bmp'], mimes: ['image/bmp', 'image/x-ms-bmp']},
  {key: 'ZIP', label: 'ZIP', exts: ['.zip'], mimes: ['application/zip', 'application/x-zip-compressed']},
  {key: 'RAR', label: 'RAR', exts: ['.rar'], mimes: ['application/vnd.rar', 'application/x-rar-compressed']},
  {key: '7Z', label: '7Z', exts: ['.7z'], mimes: ['application/x-7z-compressed']},
  {key: 'XML', label: 'XML', exts: ['.xml'], mimes: ['application/xml', 'text/xml']},
  {key: 'JSON', label: 'JSON', exts: ['.json'], mimes: ['application/json', 'text/json']},
];

export const KNOWN_DOCUMENT_FILE_TYPES: readonly FileTypeOption[] = [
  ...DOCUMENT_FILE_TYPE_OPTIONS,
  ...EXTRA_DOCUMENT_FILE_TYPE_OPTIONS,
];

export type DocumentFileTypeKey = string;

/** The largest file an upload may be when the backend .env has no MAX_UPLOAD_FILE_MB. */
export const DEFAULT_MAX_UPLOAD_MB = 20;

const CORE_ORDER = new Map<string, number>(DOCUMENT_FILE_TYPE_OPTIONS.map((o, i) => [o.key, i]));

const OPTION_BY_KEY = new Map<string, FileTypeOption>(KNOWN_DOCUMENT_FILE_TYPES.map(o => [o.key, o]));

const ALIAS_TO_KEY: Record<string, string> = {
  PDF: 'PDF',
  PNG: 'PNG',
  JPG: 'JPEG',
  JPEG: 'JPEG',
  WEBP: 'WEBP',
  HEIC: 'HEIC',
  HEIF: 'HEIC',
  TIF: 'TIFF',
  TIFF: 'TIFF',
  BMP: 'BMP',
  GIF: 'GIF',
  DOC: 'DOC',
  DOCX: 'DOCX',
  XLS: 'XLS',
  XLSX: 'XLSX',
  CSV: 'CSV',
  PPT: 'PPT',
  PPTX: 'PPTX',
  TXT: 'TXT',
  TEXT: 'TXT',
  RTF: 'RTF',
  ODT: 'ODT',
  ODS: 'ODS',
  ODP: 'ODP',
  ZIP: 'ZIP',
  RAR: 'RAR',
  '7Z': '7Z',
  XML: 'XML',
  JSON: 'JSON',
};

/** Extensions blocked as custom document types (executables & active web/script files). */
export const BLOCKED_CUSTOM_FILE_TYPES = new Set([
  'EXE', 'DLL', 'MSI', 'BAT', 'CMD', 'COM', 'SCR', 'PIF', 'VBS', 'VBE',
  'JS', 'JSE', 'MJS', 'CJS', 'TS', 'WSF', 'WSH', 'PS1', 'PSM1', 'SH',
  'BASH', 'ZSH', 'HTA', 'HTML', 'HTM', 'XHTML', 'SVG', 'PHP', 'PHTML',
  'JSP', 'ASP', 'ASPX', 'CGI', 'PL', 'PY', 'RB', 'JAR', 'APK', 'APP',
  'DMG', 'ISO', 'SYS', 'DRV', 'REG', 'LNK',
]);

const CUSTOM_KEY_PATTERN = /^[A-Z0-9]{1,12}$/;

const PREVIEWABLE_IMAGE_KEYS = new Set(['PNG', 'JPEG', 'WEBP', 'HEIC', 'TIFF', 'GIF', 'BMP']);

/** File types that Python OCR / vision extraction can read cleanly. */
const OCR_READABLE_FILE_TYPES = new Set(['PDF', 'PNG', 'JPEG', 'WEBP', 'BMP', 'TIFF']);

export function isOcrReadableDocumentType(key?: string | null): boolean {
  const canonical = key ? canonicalizeDocumentFileTypeKey(key) : null;
  return !!canonical && OCR_READABLE_FILE_TYPES.has(canonical);
}

/**
 * Candidate master document codes for an identity / OCR scan upload, ordered by precedence:
 * NIB -> NIB, KTP/Passport -> KTP-PASSPORT, Stakeholder NPWP -> NPWP-EKITAS (or fallback NPWP),
 * Company NPWP -> NPWP, KITAS -> NPWP-EKITAS.
 */
export function identityDocumentChecklistCodes(docType?: string | null, isStakeholder = false): string[] {
  const key = String(docType || '').trim().toLowerCase();
  const table: Record<string, string[]> = {
    nib: ['NIB'],
    ktp: ['KTP-PASSPORT'],
    passport: ['KTP-PASSPORT'],
    npwp: isStakeholder ? ['NPWP-EKITAS', 'NPWP'] : ['NPWP'],
    kitas: ['NPWP-EKITAS'],
  };
  return table[key] ?? [];
}

function cleanRawTypeToken(raw: string): string {
  return String(raw || '')
    .trim()
    .replace(/^\*+/, '')
    .replace(/^\.+/, '')
    .toUpperCase();
}

export function canonicalizeDocumentFileTypeKey(raw: string): string | null {
  const token = cleanRawTypeToken(raw);
  if (!token) return null;
  const aliased = ALIAS_TO_KEY[token];
  if (aliased) return aliased;
  if (!CUSTOM_KEY_PATTERN.test(token) || BLOCKED_CUSTOM_FILE_TYPES.has(token)) return null;
  return token;
}

/** Parses a comma-separated list or an array into canonical unique keys (core types first, extras sorted); [] when none is readable. */
export function parseDocumentFileTypes(input?: string | readonly string[] | null): string[] {
  const rawList = Array.isArray(input)
    ? input
    : typeof input === 'string'
      ? input.split(/[\s,;]+/)
      : [];
  const chosen = new Set<string>();
  for (const raw of rawList) {
    const mapped = canonicalizeDocumentFileTypeKey(String(raw || ''));
    if (mapped) chosen.add(mapped);
  }
  return [...chosen].sort((a, b) => {
    const coreA = CORE_ORDER.get(a);
    const coreB = CORE_ORDER.get(b);
    if (coreA !== undefined && coreB !== undefined) return coreA - coreB;
    if (coreA !== undefined) return -1;
    if (coreB !== undefined) return 1;
    return a.localeCompare(b);
  });
}

/** Normalizes a comma-separated list or an array into canonical unique keys ([] when empty). */
export function normalizeDocumentFileTypes(input?: string | readonly string[] | null): string[] {
  return parseDocumentFileTypes(input);
}

/** The name people read for a type key: JPEG is "JPG/JPEG". */
export const documentFileTypeLabel = (key: string) => OPTION_BY_KEY.get(key)?.label ?? key;

/** Human-readable list, e.g. "PDF, PNG, JPG/JPEG or DOCX" (or "none configured" when empty). */
export function formatDocumentFileTypes(input?: string | readonly string[] | null): string {
  const keys = normalizeDocumentFileTypes(input).map(documentFileTypeLabel);
  if (!keys.length) return 'none configured';
  if (keys.length === 1) return keys[0];
  if (keys.length === 2) return `${keys[0]} or ${keys[1]}`;
  return `${keys.slice(0, -1).join(', ')} or ${keys[keys.length - 1]}`;
}

export function documentFileTypeExtensions(key: string): readonly string[] {
  const canonical = canonicalizeDocumentFileTypeKey(key);
  if (!canonical) return [];
  return OPTION_BY_KEY.get(canonical)?.exts ?? [`.${canonical.toLowerCase()}`];
}

export function documentFileTypePrimaryExtension(key: string, originalName?: string | null): string {
  const exts = documentFileTypeExtensions(key);
  const rawExt = String(originalName || '').trim().toLowerCase().match(/(\.[a-z0-9]+)$/)?.[1] || '';
  if (rawExt && exts.includes(rawExt)) return rawExt;
  return exts[0] || `.${String(key || 'bin').toLowerCase()}`;
}

export function documentFileTypeMime(key: string): string | undefined {
  const canonical = canonicalizeDocumentFileTypeKey(key);
  return canonical ? OPTION_BY_KEY.get(canonical)?.mimes[0] : undefined;
}

/** Builds an HTML <input accept="..."> string for the enabled file types. */
export function documentAcceptAttr(input?: string | readonly string[] | null): string {
  const keys = normalizeDocumentFileTypes(input);
  const tokens: string[] = [];
  for (const k of keys) {
    const opt = OPTION_BY_KEY.get(k);
    if (opt) {
      for (const ext of opt.exts) tokens.push(ext);
      for (const mime of opt.mimes) tokens.push(mime);
    } else {
      tokens.push(`.${k.toLowerCase()}`);
    }
  }
  return tokens.join(',');
}

/** Resolves a client-side File's name/MIME into its canonical type key (checking extension first so e.g. .csv is not misclassified as XLS on Windows). */
export function detectDocumentFileType(fileName?: string | null, mimeType?: string | null): string | null {
  const mime = String(mimeType || '').trim().toLowerCase();
  const extMatch = String(fileName || '').trim().toLowerCase().match(/(\.[a-z0-9]+)$/);
  const ext = extMatch ? extMatch[1] : '';

  if (ext) {
    for (const opt of KNOWN_DOCUMENT_FILE_TYPES) {
      if ((opt.exts as readonly string[]).includes(ext)) return opt.key;
    }
    const customKey = canonicalizeDocumentFileTypeKey(ext);
    if (customKey) return customKey;
  }

  if (mime) {
    for (const opt of KNOWN_DOCUMENT_FILE_TYPES) {
      if ((opt.mimes as readonly string[]).includes(mime)) return opt.key;
    }
  }
  return null;
}

export function isPdfFile(fileName?: string | null, mimeType?: string | null): boolean {
  const mime = String(mimeType || '').trim().toLowerCase();
  const name = String(fileName || '').trim().toLowerCase();
  return mime === 'application/pdf' || mime.includes('pdf') || name.endsWith('.pdf');
}

export function isImageDocumentFile(fileName?: string | null, mimeType?: string | null): boolean {
  const mime = String(mimeType || '').trim().toLowerCase();
  if (mime.startsWith('image/')) return mime !== 'image/svg+xml';
  const detected = detectDocumentFileType(fileName, mimeType);
  return !!detected && PREVIEWABLE_IMAGE_KEYS.has(detected);
}

export function documentFileBadgeInfo(
  fileName?: string | null,
  mimeType?: string | null,
): {label: string; kind: 'pdf' | 'img' | 'doc'} {
  if (isPdfFile(fileName, mimeType)) return {label: 'PDF', kind: 'pdf'};
  if (isImageDocumentFile(fileName, mimeType)) return {label: 'IMG', kind: 'img'};
  const ext = String(fileName || '')
    .trim()
    .split('.')
    .pop()
    ?.replace(/[^a-zA-Z0-9]/g, '')
    .toUpperCase();
  if (ext && ext.length <= 5) return {label: ext, kind: 'doc'};
  const detected = detectDocumentFileType(fileName, mimeType);
  return {label: detected ? detected.slice(0, 5) : 'FILE', kind: 'doc'};
}

/** A size in MB as people read it: 25.3 MB, 20 MB. */
export const formatMegabytes = (bytes: number) => `${Number((bytes / (1024 * 1024)).toFixed(1))} MB`;

/**
 * Why a chosen file cannot be uploaded ('' when it can): larger than the limit, or a type the upload does not take.
 * The browser checks this before sending; the server checks the real file content again.
 */
export function uploadFileError(
  file: {name?: string | null; size?: number | null; type?: string | null},
  allowedTypes: readonly string[],
  maxBytes: number,
): string {
  const name = String(file.name || 'The file');
  if (maxBytes > 0 && Number(file.size || 0) > maxBytes) {
    return `${name} is ${formatMegabytes(Number(file.size))}. The limit is ${formatMegabytes(maxBytes)}.`;
  }
  const allowed = normalizeDocumentFileTypes(allowedTypes);
  if (!allowed.length) {
    return `${name}: no file-type business rule is set for this document type. Set one in Master Data, Document Rules.`;
  }
  const detected = detectDocumentFileType(file.name, file.type);
  if (!detected || !allowed.includes(detected)) {
    const shown = detected ? documentFileTypeLabel(detected) : String(file.name || '').match(/\.([a-z0-9]+)$/i)?.[1]?.toUpperCase();
    return `${name}: ${shown ? `file type ${shown} is` : 'this file type is'} not allowed. Accepted files: ${formatDocumentFileTypes(allowed)}.`;
  }
  return '';
}
