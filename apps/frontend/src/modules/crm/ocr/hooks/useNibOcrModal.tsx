/** All state, derived values and handlers of NibOcrModal; shared with its sections through NibOcrModalContext. */
import {validateCompanyEmail} from '@/modules/crm/ocr/lib/nib/validate-email';
import {
  EMPTY_NIB_FORM,
  nibFormFromApplication,
  nibStreetAddress,
  scanResultToForm,
  type NibFormData,
} from '@/modules/crm/ocr/lib/nib/scan-to-form';
import {useOwnedObjectUrl} from '@/modules/crm/ocr/hooks/useOwnedObjectUrl';
import {isScanRejection, scanDocumentFile} from '@/modules/crm/ocr/lib/scan-request';
import {rescanSavedFile, useSavedDocument} from '@/modules/crm/ocr/hooks/useSavedDocument';
import {extractNibTextFromDocument} from '@/modules/crm/ocr/lib/nib/extract';
import {api} from '@/shared/lib/api';
import {useMasterData} from '@/shared/master-data';
import {
  acceptedFileTypesForIdentityDocument,
  detectDocumentFileType,
  documentAcceptAttr,
  formatCompanyName,
  formatDocumentFileTypes,
  isImageDocumentFile,
  isPdfFile,
} from '@liugong/shared';
import React, {useEffect, useRef, useState} from 'react';

export {validateCompanyEmail};

export interface NibOcrModalProps {
  open: boolean;
  onClose: () => void;
  onApply: (data: {
    nib?: string;
    companyName?: string;
    fullAddress?: string;
    alamat?: string;
    streetAddress?: string;
    email?: string;
    phone?: string;
    tanggalTerbit?: string;
    city?: string;
    district?: string;
    village?: string;
    postalCode?: string;
    province?: string;
    rt?: string;
    rw?: string;
  }) => void;
  notify?: (msg: string, tone?: 'info' | 'error') => void;
  /** The saved application the scan belongs to: the scanned NIB is also added to its document checklist. */
  applicationId?: string;
  /** The application as the form holds it now (also what is not saved yet); shown in the pop-up before what is saved on the server. */
  current?: any;
  existingDocumentUrl?: string;
  existingFileName?: string;
  onDocumentUploaded?: (updatedApp: any) => void;
  isApproved?: boolean;
}

export function useNibOcrModal({
  open,
  onClose,
  onApply,
  notify,
  applicationId,
  current,
  existingDocumentUrl,
  existingFileName,
  onDocumentUploaded,
  isApproved,
}: NibOcrModalProps) {
  const master = useMasterData();
  const {allowedTypes: nibAllowedTypes} = acceptedFileTypesForIdentityDocument(master.documents, 'nib', false);
  const nibAcceptAttr = documentAcceptAttr(nibAllowedTypes);
  const nibAcceptLabel = formatDocumentFileTypes(nibAllowedTypes);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const trackObjectUrl = useOwnedObjectUrl();
  // only the newest scan may write its result: a slow older answer (or one that arrives after the pop-up is gone) is dropped
  const scanRun = useRef(0);
  useEffect(() => () => {
    scanRun.current++;
  }, []);
  const [fileUrl, setFileUrl] = useState<string | null>(null);
  // The scan in the server's temp folder: it is filed under the application (documents + checklist) when the data is applied to the form.
  const [tempKey, setTempKey] = useState<string | null>(null);
  const [fileName, setFileName] = useState<string>('');
  const [fileType, setFileType] = useState<'pdf' | 'image' | 'doc' | null>(null);
  const [fileError, setFileError] = useState<string>('');
  const [zoom, setZoom] = useState(1);
  const [rotation, setRotation] = useState(0);
  const [ocrLoading, setOcrLoading] = useState(false);
  const [rawText, setRawText] = useState<string>('');
  const [copiedKey, setCopiedKey] = useState<string | null>(null);
  const [isDragging, setIsDragging] = useState(false);

  const [formData, setFormData] = useState<NibFormData>(EMPTY_NIB_FORM);

  // Set once the user picks a file in this opening: what was saved on the application then no longer fills the pop-up
  const picked = useRef(false);
  // Set when the form was applied to the application: what the pop-up holds then stays when it is opened again in this tab
  const keepForm = useRef(false);
  const saved = useSavedDocument(open, applicationId, ['NIB']);

  // Reset state when modal opens
  useEffect(() => {
    if (!open) {
      // The saved file's address is released when the pop-up closes: do not keep showing it. (A file picked here has its own address.)
      if (!picked.current) {
        setFileUrl(null);
        setFileName('');
        setFileType(null);
      }
      return;
    }
    {
      setZoom(1);
      setRotation(0);
      setIsDragging(false);
      setFileError('');
      // A scan made earlier in this tab (not saved yet) stays as it was; otherwise the pop-up starts from what is saved
      if (!picked.current) {
        setFileUrl(null);
        setFileName('');
        setFileType(null);
        setTempKey(null);
        if (!keepForm.current) {
          setRawText('');
          setFormData(EMPTY_NIB_FORM);
        }
      }
    }
  }, [open]);

  // An application that already has its NIB file: show the file and what is saved, not an empty pop-up
  useEffect(() => {
    if (!open || !saved.ready || picked.current || !saved.fileUrl) return;
    setFileUrl(saved.fileUrl);
    setFileName(saved.fileName);
    setFileType(saved.fileType);
    if (!keepForm.current) setFormData(nibFormFromApplication(current ?? saved.application, master));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, saved.ready, saved.fileUrl, saved.application]);

  const copyToClipboard = (key: string, val: string) => {
    if (!val) return;
    navigator.clipboard.writeText(val);
    setCopiedKey(key);
    setTimeout(() => setCopiedKey(null), 1500);
  };

  const validateNibFile = (f: File): boolean => {
    const detected = detectDocumentFileType(f.name, f.type);
    if (!detected || !nibAllowedTypes.includes(detected)) {
      const msg = `Only ${nibAcceptLabel} files are supported for NIB.`;
      setFileError(msg);
      notify?.(msg);
      return false;
    }
    setFileError('');
    return true;
  };

  const processFile = async (f: File) => {
    if (!f || !validateNibFile(f)) return;
    picked.current = true;
    const runId = ++scanRun.current;
    const isStale = () => scanRun.current !== runId;
    setFileName(f.name);
    setOcrLoading(true);
    const isPdf = isPdfFile(f.name, f.type);
    const isImg = !isPdf && isImageDocumentFile(f.name, f.type);
    setFileType(isPdf ? 'pdf' : isImg ? 'image' : 'doc');

    try {
      setFileUrl(trackObjectUrl(f));
    } catch {}
    setZoom(1);
    setRotation(0);
    // what an earlier file gave does not belong to this one
    setTempKey(null);
    setFormData(EMPTY_NIB_FORM);
    setRawText('');

    try {
      // Send file directly to OCR backend scanner (enforces NIB accepted_file_types on server too)
      const res = await scanDocumentFile(f, {docType: 'nib', subType: 'NIB', applicationId});
      if (isStale()) return;
      setTempKey(res?.temp_key || null);
      if (res?.ocrSkipped || res?.status === 'ocr_skipped') {
        setOcrLoading(false);
        notify?.(res.message || `Document ${f.name} uploaded. Fill the NIB fields manually.`);
        return;
      }
      if (res && res.data) {
        const d = res.data;
        const {formData: scanned, rawText: scannedText} = scanResultToForm(d, master);
        setFormData(scanned);
        setRawText(scannedText);
        if (notify) {
          notify(`✓ Document ${f.name} successfully scanned and parsed via OCR`);
        }
        setOcrLoading(false);
        return;
      }
    } catch (backendErr: any) {
      if (isStale()) return;
      console.warn('Backend OCR scan failed:', backendErr);
      const isValidationRejection = isScanRejection(backendErr);
      if (isValidationRejection || !isImg) {
        setOcrLoading(false);
        const msg = backendErr?.message || 'Server validation error';
        setFileError(msg);
        if (notify) notify(msg);
        return;
      }
    }

    if (isImg) {
      // 2. Client-side fallback for images when server is unavailable
      const r = new FileReader();
      r.onload = async () => {
        const dataUrl = r.result as string;
        setFileUrl(dataUrl);
        try {
          const extracted = await extractNibTextFromDocument(dataUrl, master);
          setRawText(extracted.rawText);
          setFormData({
            nib: extracted.nib || '',
            companyName: formatCompanyName(extracted.companyName || ''),
            fullAddress: extracted.fullAddress || extracted.alamat || '',
            alamat: extracted.alamat || '',
            streetAddress: nibStreetAddress(extracted.alamat || '', extracted),
            email: extracted.email || '',
            phone: extracted.phone || '',
            tanggalTerbit: extracted.tanggalTerbit || '',
            city: extracted.city || '',
            district: extracted.district || '',
            village: extracted.village || '',
            postalCode: extracted.postalCode || '',
            province: extracted.province || '',
            rt: extracted.rt || '',
            rw: extracted.rw || '',
          });
          if (notify) {
            notify(`✓ Document ${f.name} parsed via client-side OCR engine`);
          }
        } catch (err: any) {
          console.warn('Client-side OCR fallback error:', err);
          if (notify) notify(err?.message || 'The document could not be read. Fill in the fields yourself.', 'error');
        } finally {
          setOcrLoading(false);
        }
      };
      r.readAsDataURL(f);
    } else {
      setOcrLoading(false);
    }
  };

  const [confirmOpen, setConfirmOpen] = useState(false);
  const [pendingFile, setPendingFile] = useState<File | null>(null);

  const triggerProcessFile = (f: File) => {
    if (!validateNibFile(f)) return;
    if (isApproved) {
      setPendingFile(f);
      setConfirmOpen(true);
    } else {
      processFile(f);
    }
  };

  const confirmPendingFile = () => {
    if (pendingFile) {
      processFile(pendingFile);
      setPendingFile(null);
    }
    setConfirmOpen(false);
  };

  const cancelPendingFile = () => {
    setPendingFile(null);
    setConfirmOpen(false);
  };

  const handleFileUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const f = e.target.files?.[0];
    if (f) {
      triggerProcessFile(f);
      e.target.value = '';
    }
  };

  const handleDrop = (e: React.DragEvent) => {
    e.preventDefault();
    e.stopPropagation();
    setIsDragging(false);
    const droppedFile = e.dataTransfer.files?.[0];
    if (droppedFile) {
      triggerProcessFile(droppedFile);
    }
  };

  const filledCount = [
    formData.nib,
    formData.companyName,
    formData.fullAddress,
    formData.alamat,
    formData.province,
    formData.city,
    formData.district,
    formData.village,
    formData.postalCode,
    formData.email,
    formData.phone,
    formData.tanggalTerbit,
  ].filter(Boolean).length;

  const emailError = validateCompanyEmail(formData.email);

  const handleApply = () => {
    if (emailError) {
      if (notify) notify(`The company email is not valid: ${emailError}`, 'error');
      return;
    }
    if (filledCount === 0) {
      if (notify) notify('No NIB data extracted to apply.');
      return;
    }
    keepForm.current = true;
    onApply(formData);
    if (notify) {
      notify(`✓ ${filledCount} NIB fields successfully synced to form`);
    }
    // The scan is used now: the server files it under the application and adds it to the checklist.
    if (tempKey) {
      api('/ocr/keep', 'POST', {temp_key: tempKey, doc_type: 'nib'})
        .then(() => (applicationId && onDocumentUploaded ? api(`/applications/${applicationId}`) : null))
        .then(updated => {
          if (updated && onDocumentUploaded) onDocumentUploaded(updated);
        })
        .catch(e => notify?.(e.message || 'The NIB scan was not added to the document checklist.'));
    }
    onClose();
  };

  const hasData = filledCount > 0;

  // The file on show is the one saved on the application (not one just scanned here): it can be read again to fill what is empty
  const canRescan = !!saved.fileUrl && fileUrl === saved.fileUrl;
  const rescanSaved = async () => {
    if (!saved.fileUrl) return;
    setOcrLoading(true);
    const data = await rescanSavedFile(saved.fileUrl, saved.fileName, 'nib', 'NIB', applicationId);
    setOcrLoading(false);
    if (!data) {
      notify?.('The saved NIB file could not be scanned.');
      return;
    }
    const scanned = scanResultToForm(data, master).formData;
    const next: NibFormData = {...formData};
    let filled = 0;
    (Object.keys(scanned) as (keyof NibFormData)[]).forEach(k => {
      if (!formData[k] && scanned[k]) {
        next[k] = scanned[k];
        filled++;
      }
    });
    setFormData(next);
    notify?.(filled ? `✓ ${filled} empty fields filled from the saved file` : 'No new data found in the saved file.');
  };

  return {
    open,
    onClose,
    onApply,
    notify,
    existingDocumentUrl,
    existingFileName,
    master,
    fileInputRef,
    fileUrl,
    setFileUrl,
    fileName,
    setFileName,
    fileType,
    setFileType,
    zoom,
    setZoom,
    rotation,
    setRotation,
    ocrLoading,
    setOcrLoading,
    rawText,
    setRawText,
    copiedKey,
    setCopiedKey,
    isDragging,
    setIsDragging,
    formData,
    setFormData,
    copyToClipboard,
    processFile,
    handleFileUpload,
    handleDrop,
    filledCount,
    confirmOpen,
    confirmPendingFile,
    cancelPendingFile,
    handleApply,
    hasData,
    canRescan,
    rescanSaved,
    emailError,
    nibAcceptAttr,
    nibAcceptLabel,
    fileError,
  };
}
