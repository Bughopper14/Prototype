/** The /ocr/scan request shared by the NIB and NPWP pop-ups and the saved file re-scan: builds the form data and posts it. */
import {api} from '@/shared/lib/api';

export interface ScanRequestMeta {
  docType: string;
  subType?: string;
  applicationId?: string;
  stakeholderId?: string;
}

export function scanDocumentFile(file: Blob, meta: ScanRequestMeta, fileName?: string): Promise<any> {
  const body = new FormData();
  if (fileName) body.append('file', file, fileName);
  else body.append('file', file);
  body.append('doc_type', meta.docType);
  if (meta.subType) body.append('sub_type', meta.subType);
  if (meta.applicationId) body.append('application_id', meta.applicationId);
  if (meta.stakeholderId) body.append('stakeholder_id', meta.stakeholderId);
  return api('/ocr/scan', 'POST', body);
}

/** The server refused the file (a 4xx answer): the client side fallback must not try again. */
export function isScanRejection(err: any): boolean {
  return err?.status >= 400 && err?.status < 500;
}
