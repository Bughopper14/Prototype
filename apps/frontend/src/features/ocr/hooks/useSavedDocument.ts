/**
 * The document that is already on the application (its current file in the document checklist) and the application
 * record, loaded when a scan pop-up opens, so the pop-up can show the file and its saved data instead of an empty form.
 */
import {useEffect, useState} from 'react';
import {isImageDocumentFile, isPdfFile} from '@liugong/shared';
import {api} from '@/shared/lib/api';

export interface SavedDocument {
  /** true once the lookup for this opening is done (also when there is nothing saved) */
  ready: boolean;
  /** the application record, or null when there is none */
  application: any | null;
  /** the current file of the document: an address that can be shown, or null when no file is on file */
  fileUrl: string | null;
  fileName: string;
  fileType: 'pdf' | 'image' | 'doc' | null;
}

const NONE: SavedDocument = {ready: false, application: null, fileUrl: null, fileName: '', fileType: null};

export function useSavedDocument(open: boolean, applicationId: string | undefined, documentCodes: string[]): SavedDocument {
  const [saved, setSaved] = useState<SavedDocument>(NONE);
  const codes = documentCodes.join('|');

  useEffect(() => {
    if (!open) {
      setSaved(NONE);
      return;
    }
    if (!applicationId) {
      setSaved({...NONE, ready: true});
      return;
    }
    let cancelled = false;
    let objectUrl = '';
    setSaved(NONE);
    (async () => {
      try {
        const application = await api(`/applications/${applicationId}`);
        const row = (application?.documentChecks || []).find((d: any) =>
          codes.split('|').includes(String(d.documentCode || '').toUpperCase()),
        );
        const files: any[] = (row?.files || []).filter((f: any) => f.isActive !== false);
        const file = files.find(f => f.isCurrent) || files[files.length - 1];
        if (!file?.id) {
          if (!cancelled) setSaved({...NONE, ready: true, application});
          return;
        }
        const link = await api(`/files/${file.id}/url`);
        const probe = link?.url ? await fetch(link.url, {credentials: 'same-origin'}) : null;
        if (probe?.ok) objectUrl = URL.createObjectURL(await probe.blob());
        if (cancelled) return;
        const pdf = isPdfFile(file.fileName, file.mimeType);
        const image = !pdf && isImageDocumentFile(file.fileName, file.mimeType);
        setSaved({
          ready: true,
          application,
          fileUrl: objectUrl || null,
          fileName: file.fileName || '',
          fileType: objectUrl ? (pdf ? 'pdf' : image ? 'image' : 'doc') : null,
        });
      } catch {
        if (!cancelled) setSaved({...NONE, ready: true});
      }
    })();
    return () => {
      cancelled = true;
      if (objectUrl) URL.revokeObjectURL(objectUrl);
    };
  }, [open, applicationId, codes]);

  return saved;
}

/**
 * Reads the saved file again with the OCR server (the "Re-scan" button). The scan is not kept (no temp key is used), so
 * nothing is added to the document checklist. Returns what the scan read, or null.
 */
export async function rescanSavedFile(
  fileUrl: string,
  fileName: string,
  docType: 'nib' | 'npwp',
  subType: string,
  applicationId?: string,
): Promise<any | null> {
  try {
    const blob = await (await fetch(fileUrl)).blob();
    const body = new FormData();
    body.append('file', new File([blob], fileName || 'document', {type: blob.type}));
    body.append('doc_type', docType);
    body.append('sub_type', subType);
    if (applicationId) body.append('application_id', applicationId);
    const res = await api('/ocr/scan', 'POST', body);
    return res?.data ?? null;
  } catch {
    return null;
  }
}
