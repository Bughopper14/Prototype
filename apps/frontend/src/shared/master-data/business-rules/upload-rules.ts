/**
 * What one upload takes: the file types of its form field's FILE business rule (Form Field Rules), else the default file-type rule
 * (sent with the master data), and the size limit (MAX_UPLOAD_FILE_MB of the backend .env). `check(file)` gives the red message to show
 * at the upload box before anything is sent ('' when the file can go); the server checks the real content again.
 */
import {documentAcceptAttr, formatDocumentFileTypes, formatMegabytes, uploadFileError, uploadFileTypes} from '@liugong/shared';
import {useMemo} from 'react';
import {currentAllowedDocumentFileTypes, currentMaxUploadBytes, useAllowedDocumentFileTypes, useMaxUploadBytes} from '../catalog/store';
import {currentAttachedRules, rulesOf, useAttachedRules} from './rules-store';

export type UploadRules = {
  types: string[];
  maxBytes: number;
  /** For <input accept>. */
  accept: string;
  /** "PDF, PNG or JPG/JPEG, max 20 MB": the hint under an upload box. */
  hint: string;
  typesText: string;
  check: (file: {name?: string; size?: number; type?: string}) => string;
};

const build = (types: string[], maxBytes: number): UploadRules => ({
  types,
  maxBytes,
  accept: documentAcceptAttr(types),
  typesText: formatDocumentFileTypes(types),
  hint: `${formatDocumentFileTypes(types)}, max ${formatMegabytes(maxBytes)}`,
  check: file => uploadFileError(file, types, maxBytes),
});

/** `fieldCode`: the form field the upload fills (UPLOAD_FIELD.*); leave it out for an upload that is not a form field. */
export function useUploadRules(fieldCode?: string): UploadRules {
  const defaults = useAllowedDocumentFileTypes();
  const maxBytes = useMaxUploadBytes();
  const rules = useAttachedRules();
  const fieldRules = useMemo(() => (fieldCode ? rulesOf(rules, fieldCode) : []), [rules, fieldCode]);
  return useMemo(() => build(uploadFileTypes(fieldRules, defaults), maxBytes), [fieldRules, defaults, maxBytes]);
}

/** The file types of an upload outside React. `fieldCode` as in useUploadRules. */
export const currentUploadTypes = (fieldCode?: string) =>
  uploadFileTypes(fieldCode ? rulesOf(currentAttachedRules(), fieldCode) : [], currentAllowedDocumentFileTypes());

/** The same check outside React: the message for `file`, '' when it can go. */
export const checkUploadFile = (file: {name?: string; size?: number; type?: string}, fieldCode?: string) =>
  uploadFileError(file, currentUploadTypes(fieldCode), currentMaxUploadBytes());
