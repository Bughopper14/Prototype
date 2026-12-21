/** Preview, upload and delete stage files; save FAP remarks; approve, dismiss or re-run the FAP comparison. */
import {ACTIVITY_EVENT} from '@/modules/crm/activity/lib/activity-store';
import {useCrm} from '@/modules/crm/shell/components/CrmProvider';
import {api} from '@/shared/lib/api';
import {checkUploadFile} from '@/shared/master-data';
import {withPdfPassword} from '@/shared/ui/PdfPasswordDialog';
import {plural} from '@/shared/lib/format';

/** Document type of the signed FAP form (crm_master_document_types.code); its upload starts the OCR comparison. */
const FAP_CODE = 'FAP';

/** The document code an upload checks its FILE business rules against (custom `CUSTOM_*` resolves to `OTHER` inside useUploadRules / checkUploadFile). */
export const uploadFieldOf = (code?: string) => code || undefined;

export function useDocumentFileActions({
  setUploadError,
  setActiveFileUrl,
  activeFile,
  setActiveFile,
  setZoom,
  setRotation,
  setBusy,
  setError,
  setFapComparison,
  fapRemarks,
  setRemarksSaveStatus,
  setRightViewMode,
  setIsFapOcrScanning,
  a,
  onChange,
  notify,
}: {
  setUploadError: React.Dispatch<React.SetStateAction<string>>;
  setActiveFileUrl: React.Dispatch<React.SetStateAction<string>>;
  activeFile: any;
  setActiveFile: React.Dispatch<any>;
  setZoom: React.Dispatch<React.SetStateAction<number>>;
  setRotation: React.Dispatch<React.SetStateAction<number>>;
  setBusy: React.Dispatch<React.SetStateAction<boolean>>;
  setError: React.Dispatch<React.SetStateAction<string>>;
  setFapComparison: React.Dispatch<any>;
  fapRemarks: string;
  setRemarksSaveStatus: React.Dispatch<React.SetStateAction<'idle' | 'unsaved' | 'saving' | 'saved'>>;
  setRightViewMode: React.Dispatch<React.SetStateAction<'ocr' | 'pdf'>>;
  setIsFapOcrScanning: React.Dispatch<React.SetStateAction<boolean>>;
  a: any;
  onChange: (a: any) => void;
  notify: (s: string) => void;
}) {
  const {confirm, askPdfPassword} = useCrm();

  async function previewFile(f: any) {
    try {
      const v = await api(`/files/${f.id}/url`);
      setActiveFileUrl(v.url);
      setActiveFile(f);
      setZoom(1);
      setRotation(0);
    } catch (e: any) {
      setError(e.message || 'Failed to load document preview.');
    }
  }

  /** Checks type and size before anything is sent (or asked): the red message at the upload box, '' when the file can go. */
  function refuseFile(item: any, file: File) {
    const message = checkUploadFile(file, uploadFieldOf(item?.code));
    setUploadError(message);
    return message;
  }

  async function handleFileUpload(item: any, file: File) {
    if (refuseFile(item, file)) return;
    setBusy(true);
    setError('');
    try {
      const send = (pdfPassword?: string) => {
        const body = new FormData();
        body.append('checklistId', item.chk.id || item.code);
        body.append('documentCode', item.code);
        body.append('file', file);
        if (pdfPassword) body.append('pdfPassword', pdfPassword);
        // the signed FAP has its own upload: the checklist one refuses it
        return api(`/applications/${a.id}/${item.code === 'FAP' ? 'fap-document' : 'documents'}/upload`, 'POST', body);
      };
      // a password-protected signed FAP: the server asks for its password, the dialog sends the upload again with it (cancel: nothing is uploaded)
      const res = await withPdfPassword(askPdfPassword, file.name, send);
      if (res === null) return;
      const updated = await api(`/applications/${a.id}`);
      onChange(updated);
      notify(`Evidence ${item.title} uploaded successfully.`);
      if (res?.fapComparison?.isFap) {
        if (res.fapComparison.status === 'processing') {
          setIsFapOcrScanning(true);
          setRightViewMode('ocr');
          notify(
            `Evidence ${item.title} uploaded successfully. Physical document OCR analysis is running in background...`,
          );
        } else {
          setFapComparison(res.fapComparison);
          setIsFapOcrScanning(false);
          setRightViewMode('ocr');
          if (res.fapComparison.hasDifferences) {
            notify(
              `FAP Document OCR Verification: ${res.fapComparison.diffs?.length || 0} data differences detected.`,
            );
          } else {
            notify('FAP Document OCR Verification: Data matches the system, no differences detected.');
          }
        }
      } else {
        setIsFapOcrScanning(false);
      }
      const updatedChk = (updated.documentChecks || []).find(
        (d: any) => d.documentCode === item.code,
      );
      if (updatedChk?.files?.length) {
        previewFile(updatedChk.files[updatedChk.files.length - 1]);
      }
    } catch (e: any) {
      setUploadError(e?.message || 'The file could not be uploaded.');
    } finally {
      setBusy(false);
    }
  }

  async function handleDeleteFile(item: any, fileId: string) {
    const ok = await confirm({
      title: 'Delete evidence file?',
      message: 'Delete this evidence file? This action cannot be undone.',
      confirmLabel: 'Delete',
      tone: 'danger',
    });
    if (!ok) return;
    setBusy(true);
    setError('');
    try {
      const updated = await api(`/applications/${a.id}/documents/files/${fileId}`, 'DELETE');
      onChange(updated);
      window.dispatchEvent(new CustomEvent(ACTIVITY_EVENT));

      const isFap = item.code === FAP_CODE;
      const updatedFap = (updated.documentChecks || []).find((d: any) => d.documentCode === FAP_CODE);
      const remainingFapFiles = updatedFap?.files?.length || 0;

      if (isFap) {
        if (remainingFapFiles === 0) {
          setFapComparison(null);
          setActiveFileUrl('');
          setActiveFile(null);
        } else {
          if (activeFile?.id === fileId) {
            const nextFile = updatedFap.files[updatedFap.files.length - 1];
            previewFile(nextFile);
          }
          try {
            const compRes = await api(`/applications/${a.id}/fap-comparison`);
            setFapComparison(compRes?.comparison || null);
          } catch {
            setFapComparison(null);
          }
        }
      } else {
        if (activeFile?.id === fileId) {
          setActiveFileUrl('');
          setActiveFile(null);
        }
      }
      notify('Evidence file deleted successfully.');
    } catch (e: any) {
      setError(e.message || 'Failed to delete evidence file.');
    } finally {
      setBusy(false);
    }
  }

  async function handleSaveFapRemarks() {
    setRemarksSaveStatus('saving');
    try {
      await api(`/applications/${a.id}/fap-comparison/remarks`, 'POST', {remarks: fapRemarks});
      setRemarksSaveStatus('saved');
      notify('FAP verification remarks saved successfully.');
      return true;
    } catch (err: any) {
      setRemarksSaveStatus('unsaved');
      setError('Failed to save verification remarks: ' + (err.message || ''));
      return false;
    }
  }

  async function handleRunFapComparison() {
    setBusy(true);
    setIsFapOcrScanning(true);
    setError('');
    try {
      // a password-protected file is read with its password, asked for every Re-scan (it is not stored); cancel: nothing is scanned
      const res = await withPdfPassword(
        askPdfPassword,
        activeFile?.originalFileName || activeFile?.fileName || 'The FAP document',
        pdfPassword => api(`/applications/${a.id}/fap-comparison/run`, 'POST', {...(activeFile?.id ? {fileId: activeFile.id} : {}), ...(pdfPassword ? {pdfPassword} : {})}),
        !!activeFile?.passwordProtected,
      );
      if (res === null) return;
      if (res?.comparison) {
        setFapComparison(res.comparison);
        setRightViewMode('ocr');
        if (res.comparison.hasDifferences) {
          notify(`OCR scan complete: ${plural(res.comparison.diffs?.length || 0, 'data difference')} found.`);
        } else {
          notify('OCR scan complete: Physical document data matches 100% with the system database.');
        }
      } else {
        notify('OCR scan complete.');
      }
    } catch (err: any) {
      setError('Failed to run OCR verification: ' + (err.message || ''));
    } finally {
      setBusy(false);
      setIsFapOcrScanning(false);
    }
  }

  return {
    previewFile,
    handleFileUpload,
    refuseFile,
    handleDeleteFile,
    handleSaveFapRemarks,
    handleRunFapComparison,
  };
}
