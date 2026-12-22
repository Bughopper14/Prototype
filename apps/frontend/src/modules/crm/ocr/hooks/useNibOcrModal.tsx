/** All state, derived values and handlers of NibOcrModal; shared with its sections through NibOcrModalContext. */
import {validateCompanyEmail} from '@/modules/crm/ocr/lib/nib/validate-email';
import {
  EMPTY_NIB_FORM,
  nibFormFromApplication,
  scanResultToForm,
  type NibFormData,
} from '@/modules/crm/ocr/lib/nib/scan-to-form';
import {useOwnedObjectUrl} from '@/modules/crm/ocr/hooks/useOwnedObjectUrl';
import {isScanRejection, scanDocumentFile} from '@/modules/crm/ocr/lib/scan-request';
import {rescanSavedFile, useSavedDocument} from '@/modules/crm/ocr/hooks/useSavedDocument';
import {api} from '@/shared/lib/api';
import {UPLOAD_DOCUMENT} from '@liugong/shared';
import {useMasterData, useUploadRules} from '@/shared/master-data';
import {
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
  // the NIB scan uses the NIB document type's FILE business rules (or the default) and the size limit
  const nibUpload = useUploadRules(UPLOAD_DOCUMENT.NIB);
  const nibAcceptAttr = nibUpload.accept;
  const nibAcceptLabel = nibUpload.hint;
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
  const [detectedRegions, setDetectedRegions] = useState<
    Partial<Record<'province' | 'city' | 'district' | 'village' | 'postalCode', string>>
  >({});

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
          setDetectedRegions({});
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
    const refused = nibUpload.check(f);
    if (refused) {
      setFileError(refused);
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
    const isPdf = isPdfFile(f.name, f.type);
    const isImg = !isPdf && isImageDocumentFile(f.name, f.type);

    const showPreview = () => {
      setFileName(f.name);
      setFileType(isPdf ? 'pdf' : isImg ? 'image' : 'doc');
      try {
        setFileUrl(trackObjectUrl(f));
      } catch {}
    };

    // Hide file preview until OCR finishes & accepts the document
    setFileUrl(null);
    setFileName('');
    setFileType(null);
    setOcrLoading(true);
    setZoom(1);
    setRotation(0);
    // what an earlier file gave does not belong to this one
    setTempKey(null);
    setFormData(EMPTY_NIB_FORM);
    setDetectedRegions({});
    setRawText('');

    try {
      // Send file directly to OCR backend scanner (enforces NIB accepted_file_types on server too)
      const res = await scanDocumentFile(f, {docType: 'nib', subType: 'NIB', applicationId});
      if (isStale()) return;
      setTempKey(res?.temp_key || null);
      // a file type OCR does not read is only shown, the form is filled in by hand
      if (res?.data && !res.ocrSkipped && res.status !== 'ocr_skipped') {
        const {formData: scanned, rawText: scannedText, detectedRegions: scannedRegions} = scanResultToForm(res.data, master);
        setFormData(scanned);
        setDetectedRegions(scannedRegions);
        setRawText(scannedText);
      }
    } catch (backendErr: any) {
      if (isStale()) return;
      console.warn('Backend OCR scan failed:', backendErr);
      if (isScanRejection(backendErr)) {
        setOcrLoading(false);
        const msg = backendErr?.message || 'Server validation error';
        setFileError(msg);
        return;
      }
      // The file stays on show and the form is filled in by hand: OCR only runs on our server.
      // busy and "took too long" say what to do, so the server's own words stay
      const explained = backendErr?.code === 'OCR_BUSY' || backendErr?.status === 504;
      setFileError(explained ? backendErr.message : 'OCR is unavailable right now. Fill in the fields yourself or try again later.');
    }

    showPreview();
    setOcrLoading(false);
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
      return;
    }
    if (filledCount === 0) {
      return;
    }
    keepForm.current = true;
    onApply(formData);
    // The scan is used now: the server files it under the application and adds it to the checklist.
    if (tempKey) {
      api('/ocr/keep', 'POST', {temp_key: tempKey, doc_type: 'nib'})
        .then(() => (applicationId && onDocumentUploaded ? api(`/applications/${applicationId}`) : null))
        .then(updated => {
          if (updated && onDocumentUploaded) onDocumentUploaded(updated);
        })
        .catch(e => notify?.(e.message || 'The NIB scan was not added to the document checklist.', 'error'));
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
      notify?.('The saved NIB file could not be scanned.', 'error');
      return;
    }
    const {formData: scanned, detectedRegions: scannedRegions} = scanResultToForm(data, master);
    const next: NibFormData = {...formData};
    (Object.keys(scanned) as (keyof NibFormData)[]).forEach(k => {
      if (!formData[k] && scanned[k]) {
        next[k] = scanned[k];
      }
    });
    setFormData(next);
    setDetectedRegions(prev => {
      const nextHints = {...prev};
      for (const k of ['province', 'city', 'district', 'village', 'postalCode'] as const) {
        if (!formData[k] && scannedRegions[k]) nextHints[k] = scannedRegions[k];
      }
      return nextHints;
    });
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
    detectedRegions,
    setDetectedRegions,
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
    setFileError,
    setTempKey,
  };
}
