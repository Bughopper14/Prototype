/**
 * What one upload takes: strictly the file types of its document type's FILE business rules (Master Data > Document Types / Document Rules,
 * with `OTHER` for custom typed documents), and the size limit (MAX_UPLOAD_FILE_MB of the backend .env). Without a FILE rule on the document
 * type, `types` is `[]` and `check(file)` refuses the upload until a rule is set.
 */
import {
  documentAcceptAttr,
  formatDocumentFileTypes,
  formatMegabytes,
  normalizeUploadDocumentCode,
  uploadFileError,
  uploadFileTypes,
} from '@liugong/shared';
import {useMemo} from 'react';
import {
  currentMasterData,
  currentMaxUploadBytes,
  useMasterData,
  useMaxUploadBytes,
} from '../catalog/store';
import {currentAttachedDocumentRules, documentRulesOf, useAttachedDocumentRules} from './rules-store';

export type UploadRules = {
  types: string[];
  maxBytes: number;
  /** For <input accept>. */
  accept: string;
  /** "PDF, PNG or JPG/JPEG, max 20 MB" (or "No file-type rule configured" when none): the hint under an upload box. */
  hint: string;
  typesText: string;
  check: (file: {name?: string; size?: number; type?: string}) => string;
};

const build = (types: string[], maxBytes: number): UploadRules => ({
  types,
  maxBytes,
  accept: documentAcceptAttr(types),
  typesText: formatDocumentFileTypes(types),
  hint: types.length ? `${formatDocumentFileTypes(types)}, max ${formatMegabytes(maxBytes)}` : 'No file-type rule configured',
  check: file => uploadFileError(file, types, maxBytes),
});

/** `documentCode`: the master document type code (`UPLOAD_DOCUMENT.*` or checklist row code; custom `CUSTOM_*` resolves to `OTHER`). */
export function useUploadRules(documentCode?: string): UploadRules {
  const maxBytes = useMaxUploadBytes();
  const master = useMasterData();
  const rules = useAttachedDocumentRules();
  const knownCodes = useMemo(() => new Set((master.documents || []).map(d => String(d.value).toUpperCase())), [master.documents]);
  const resolvedCode = useMemo(
    () => normalizeUploadDocumentCode(documentCode, knownCodes.size ? knownCodes : undefined),
    [documentCode, knownCodes],
  );
  const docRules = useMemo(() => (resolvedCode ? documentRulesOf(rules, resolvedCode) : []), [rules, resolvedCode]);
  return useMemo(() => build(uploadFileTypes(docRules), maxBytes), [docRules, maxBytes]);
}

/** The file types of an upload outside React. `documentCode` as in useUploadRules. */
export const currentUploadTypes = (documentCode?: string) => {
  const docs = currentMasterData().documents || [];
  const knownCodes = docs.length ? new Set(docs.map(d => String(d.value).toUpperCase())) : undefined;
  const resolved = normalizeUploadDocumentCode(documentCode, knownCodes);
  return uploadFileTypes(resolved ? documentRulesOf(currentAttachedDocumentRules(), resolved) : []);
};

/** The same check outside React: the message for `file`, '' when it can go. */
export const checkUploadFile = (file: {name?: string; size?: number; type?: string}, documentCode?: string) =>
  uploadFileError(file, currentUploadTypes(documentCode), currentMaxUploadBytes());
