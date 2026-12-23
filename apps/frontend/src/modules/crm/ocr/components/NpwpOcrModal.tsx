import {type ReactNode, useRef, useState, useEffect} from 'react';
import {ConfirmUploadBubble} from '@/shared/ui/ConfirmUploadBubble';
import {
  ScanLine,
  X,
  Upload,
  Check,
  Copy,
  ZoomIn,
  ZoomOut,
  RotateCw,
  RefreshCw,
  Maximize2,
  CheckCircle2,
  FileSearch,
  FileText,
  Hash,
  Building2,
  MapPin,
  Landmark,
  Calendar,
  Loader2,
} from 'lucide-react';
import {api} from '@/shared/lib/api';
import {useOwnedObjectUrl} from '@/modules/crm/ocr/hooks/useOwnedObjectUrl';
import {isScanRejection, scanDocumentFile} from '@/modules/crm/ocr/lib/scan-request';
import {UPLOAD_DOCUMENT} from '@liugong/shared';
import {
  detectedRegionHint,
  MasterSelect,
  resetMasterChildren,
  resolveMasterItem,
  resolveWilayahUpwards,
  useMasterData,
  useUploadRules,
} from '@/shared/master-data';
import {extractWilayahFromAddressAndText} from '@/shared/lib/address-wilayah';
import {
  isImageDocumentFile,
  isPdfFile,
} from '@liugong/shared';
import {extractIdDocumentFromImage} from '@/modules/crm/ocr/lib/id-documents/extract';
import {parseNpwpText} from '@/modules/crm/ocr/lib/id-documents/parse-npwp';
import {rescanSavedFile, useSavedDocument} from '@/modules/crm/ocr/hooks/useSavedDocument';

const EMPTY_FORM = {
  npwp: '',
  nama: '',
  nik: '',
  alamat: '',
  kelurahanKecamatan: '',
  kotaProvinsi: '',
  province: '',
  city: '',
  district: '',
  village: '',
  postalCode: '',
  kpp: '',
  tanggalTerdaftar: '',
};

const NPWP_REGION_FIELDS = [
  {key: 'province', dataField: 'npwpProvince', label: 'Province', ariaLabel: 'Province'},
  {key: 'city', dataField: 'npwpCity', label: 'City / Regency', ariaLabel: 'City or regency'},
  {key: 'district', dataField: 'npwpDistrict', label: 'District', ariaLabel: 'District'},
  {key: 'village', dataField: 'npwpVillage', label: 'Village / Sub-district', ariaLabel: 'Village or sub-district'},
  {key: 'postalCode', dataField: 'npwpPostalCode', label: 'Postal / Zip Code', ariaLabel: 'Postal code'},
] as const;

const NPWP_REGION_KEYS = NPWP_REGION_FIELDS.map(f => f.key);

function resolveNpwpRegionsWithHints(
  base: typeof EMPTY_FORM,
  master: ReturnType<typeof useMasterData>,
): {formData: typeof EMPTY_FORM; hints: Partial<Record<(typeof NPWP_REGION_KEYS)[number], string>>} {
  const combined = [base.alamat, base.kelurahanKecamatan, base.kotaProvinsi].filter(Boolean).join(', ');
  if (!combined) return {formData: base, hints: {}};
  const parsed = extractWilayahFromAddressAndText(combined, base.alamat, master);
  const hints: Record<(typeof NPWP_REGION_KEYS)[number], string> = {
    province: base.province || parsed.rawDetected?.province || '',
    city: base.city || parsed.rawDetected?.city || '',
    district: base.district || parsed.rawDetected?.district || '',
    village: base.village || parsed.rawDetected?.village || '',
    postalCode: base.postalCode || parsed.rawDetected?.postalCode || '',
  };
  return {
    formData: resolveWilayahUpwards(
      {
        ...base,
        province: base.province || parsed.province || '',
        city: base.city || parsed.city || '',
        district: base.district || parsed.district || '',
        village: base.village || parsed.village || '',
        postalCode: base.postalCode || parsed.postalCode || '',
      },
      master,
    ),
    hints,
  };
}

function resolveNpwpRegions(base: typeof EMPTY_FORM, master: ReturnType<typeof useMasterData>): typeof EMPTY_FORM {
  return resolveNpwpRegionsWithHints(base, master).formData;
}

export interface NpwpOcrModalProps {
  open: boolean;
  onClose: () => void;
  onApply: (data: {
    npwp?: string;
    npwpNumber?: string;
    nama?: string;
    nik?: string;
    alamat?: string;
    kelurahanKecamatan?: string;
    kotaProvinsi?: string;
    kpp?: string;
    tanggalTerdaftar?: string;
    customFields?: Record<string, unknown>;
    sourceFileName?: string;
    tempKey?: string;
  }) => void;
  notify?: (msg: string, tone?: 'info' | 'error') => void;
  applicationId?: string;
  /** The application as the form holds it now (also what is not saved yet); shown in the pop-up before what is saved on the server. */
  current?: any;
  onDocumentUploaded?: (updatedApp: any) => void;
  isApproved?: boolean;
}

export function NpwpOcrModal({
  open,
  onClose,
  onApply,
  notify,
  applicationId,
  current,
  onDocumentUploaded,
  isApproved,
}: NpwpOcrModalProps) {
  // the NPWP scan uses the NPWP document type's FILE business rules (or the default) and the size limit
  const npwpUpload = useUploadRules(UPLOAD_DOCUMENT.COMPANY_NPWP);
  const master = useMasterData();
  const npwpAcceptAttr = npwpUpload.accept;
  const npwpAcceptLabel = npwpUpload.hint;
  const fileInputRef = useRef<HTMLInputElement>(null);
  const trackObjectUrl = useOwnedObjectUrl();
  // only the newest scan may write its result: a slow older answer (or one that arrives after the pop-up is gone) is dropped
  const scanRun = useRef(0);
  useEffect(() => () => {
    scanRun.current++;
  }, []);
  const [confirmOpen, setConfirmOpen] = useState(false);
  const [pendingFile, setPendingFile] = useState<File | null>(null);
  const [fileUrl, setFileUrl] = useState<string | null>(null);
  // The scan in the server's temp folder: filed under the application (documents + checklist) when the data is applied.
  const [tempKey, setTempKey] = useState<string | null>(null);
  const [fileName, setFileName] = useState<string>('');
  const [fileType, setFileType] = useState<'pdf' | 'image' | 'doc' | null>(null);
  const [zoom, setZoom] = useState(1);
  const [rotation, setRotation] = useState(0);
  const [ocrLoading, setOcrLoading] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [copiedKey, setCopiedKey] = useState<string | null>(null);
  const [isDragging, setIsDragging] = useState(false);

  const [formData, setFormData] = useState(EMPTY_FORM);
  const [detectedRegions, setDetectedRegions] = useState<Partial<Record<(typeof NPWP_REGION_KEYS)[number], string>>>({});
  const [customFields, setCustomFields] = useState<Record<string, unknown>>({});
  // Set once the user picks or removes a file in this opening: what is saved on the application then no longer fills the pop-up
  const picked = useRef(false);
  // Set when the form was applied to the application: what the pop-up holds then stays when it is opened again in this tab
  const keepForm = useRef(false);
  const saved = useSavedDocument(open, applicationId, ['NPWPUSAHA', 'NPWP']);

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
      setErrorMessage(null);
      // A scan made earlier in this tab (not saved yet) stays as it was; otherwise the pop-up starts from what is saved
      if (!picked.current) {
        setFileUrl(null);
        setFileName('');
        setFileType(null);
        setTempKey(null);
        if (!keepForm.current) {
          setFormData(EMPTY_FORM);
          setDetectedRegions({});
        }
      }
    }
  }, [open]);

  // An application that already has its NPWP file: show the file and the NPWP number saved on it, not an empty pop-up
  useEffect(() => {
    if (!open || !saved.ready || picked.current || !saved.fileUrl) return;
    setFileUrl(saved.fileUrl);
    setFileName(saved.fileName);
    setFileType(saved.fileType);
    if (keepForm.current) return;
    const source = current ?? saved.application;
    const npwpRec = source?.npwpPerusahaan;
    setFormData(
      resolveNpwpRegions(
        {
          ...EMPTY_FORM,
          npwp: String(npwpRec?.npwpNumber ?? source?.customer?.npwp ?? source?.npwp ?? ''),
          nama: String(npwpRec?.nama ?? ''),
          nik: String(npwpRec?.nik ?? ''),
          alamat: String(npwpRec?.alamat ?? ''),
          kelurahanKecamatan: String(npwpRec?.kelurahanKecamatan ?? ''),
          kotaProvinsi: String(npwpRec?.kotaProvinsi ?? ''),
          kpp: String(npwpRec?.kpp ?? ''),
          tanggalTerdaftar: String(npwpRec?.tanggalTerdaftar ?? ''),
        },
        master,
      ),
    );
    if (npwpRec?.customFields && typeof npwpRec.customFields === 'object') {
      setCustomFields(npwpRec.customFields);
    }
  }, [open, saved.ready, saved.fileUrl, saved.application]);

  if (!open) return null;

  const copyToClipboard = (key: string, val: string) => {
    if (!val) return;
    navigator.clipboard.writeText(val);
    setCopiedKey(key);
    setTimeout(() => setCopiedKey(null), 1500);
  };

  const validateNpwpFile = (f: File): boolean => {
    const refused = npwpUpload.check(f);
    if (refused) {
      setErrorMessage(refused);
      return false;
    }
    return true;
  };

  const processFile = async (f: File) => {
    if (!f || !validateNpwpFile(f)) return;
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
    setErrorMessage(null);
    setZoom(1);
    setRotation(0);
    setTempKey(null);
    setFormData(EMPTY_FORM);
    setDetectedRegions({});
    setCustomFields({});

    let extractedNpwp = '';
    let extractedNama = '';
    let extractedNik = '';
    let extractedAlamat = '';
    let extractedKelKec = '';
    let extractedKotaProv = '';
    let extractedKpp = '';
    let extractedTanggal = '';
    let extractedCustom: Record<string, unknown> = {};
    let scanAcceptedByServer = false;

    try {
      // 1. Primary: send file to OCR backend scanner (enforces NPWP accepted_file_types on server too)
      const res = await scanDocumentFile(f, {docType: 'npwp', subType: 'NPWPUSAHA', applicationId});
      if (isStale()) return;
      setTempKey(res?.temp_key || null);
      if (res?.ocrSkipped || res?.status === 'ocr_skipped') {
        showPreview();
        setOcrLoading(false);
        setErrorMessage(null);
        return;
      }
      if (res && res.data) {
        scanAcceptedByServer = true;
        const d = res.data;
        extractedNpwp = d.npwp_number || '';
        extractedNama = d.nama || '';
        extractedNik = d.nik || '';
        extractedAlamat = d.alamat || '';
        extractedKelKec = d.kelurahan_kecamatan || '';
        extractedKotaProv = d.kota_provinsi || '';
        extractedKpp = d.kpp || '';
        extractedTanggal = d.tanggal_terdaftar || '';
        extractedCustom = d.custom_fields && typeof d.custom_fields === 'object' ? d.custom_fields : {};
      }
    } catch (backendErr: any) {
      if (isStale()) return;
      console.warn('Backend NPWP OCR scan error:', backendErr);
      const isValidationRejection = isScanRejection(backendErr);
      if (isValidationRejection || isPdf) {
        setOcrLoading(false);
        const msg = backendErr?.message || 'The file could not be processed by OCR';
        setErrorMessage(msg);
        return;
      }
    }

    // 2. Client-side fallback for images if backend was unavailable or returned no NPWP
    if (!extractedNpwp && isImg && !scanAcceptedByServer) {
      try {
        const r = new FileReader();
        r.onload = async () => {
          try {
            const dataUrl = r.result as string;
            const res = await extractIdDocumentFromImage(dataUrl, 'npwp', f.name, {applicationId});
            if (isStale()) return;
            const d = res.data || {};
            const parsed = typeof d === 'object' && d.npwpNumber ? d : parseNpwpText(res.rawText || String(d));

            const npwpFinal = parsed.npwpNumber || parsed.rawNpwp || '';
            setFileName(f.name);
            setFileType('image');
            setFileUrl(dataUrl);
            const {formData: resolved, hints} = resolveNpwpRegionsWithHints(
              {
                ...EMPTY_FORM,
                npwp: npwpFinal,
                nama: parsed.nama || '',
                nik: parsed.nik || '',
                alamat: parsed.alamat || '',
                kelurahanKecamatan: parsed.kelurahanKecamatan || '',
                kotaProvinsi: parsed.kotaProvinsi || '',
                kpp: parsed.kpp || '',
                tanggalTerdaftar: parsed.tanggalTerdaftar || '',
              },
              master,
            );
            setFormData(resolved);
            setDetectedRegions(hints);
            setCustomFields({});
            setOcrLoading(false);
            if (!npwpFinal) {
              setErrorMessage('The NPWP number could not be read from the image. You can enter it manually beside it.');
            }
          } catch (cErr: any) {
            if (isStale()) return;
            setOcrLoading(false);
            setErrorMessage('The NPWP text could not be extracted from the image.');
          }
        };
        r.readAsDataURL(f);
        return;
      } catch (clientErr) {
        console.warn('Client-side NPWP parse error:', clientErr);
      }
    }

    showPreview();
    const {formData: resolved, hints} = resolveNpwpRegionsWithHints(
      {
        ...EMPTY_FORM,
        npwp: extractedNpwp,
        nama: extractedNama,
        nik: extractedNik,
        alamat: extractedAlamat,
        kelurahanKecamatan: extractedKelKec,
        kotaProvinsi: extractedKotaProv,
        kpp: extractedKpp,
        tanggalTerdaftar: extractedTanggal,
      },
      master,
    );
    setFormData(resolved);
    setDetectedRegions(hints);
    setCustomFields(extractedCustom);
    setOcrLoading(false);

    if (!extractedNpwp) {
      setErrorMessage('The NPWP number could not be read. Check the file or enter it manually on the form.');
    }
  };

  const triggerProcessFile = (f: File) => {
    if (!validateNpwpFile(f)) return;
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

  const handleApply = async () => {
    keepForm.current = true;
    const extractPayload = {
      npwp: formData.npwp,
      npwpNumber: formData.npwp,
      nama: formData.nama,
      nik: formData.nik,
      alamat: formData.alamat,
      kelurahanKecamatan: formData.kelurahanKecamatan,
      kotaProvinsi: formData.kotaProvinsi,
      kpp: formData.kpp,
      tanggalTerdaftar: formData.tanggalTerdaftar,
      customFields,
      sourceFileName: fileName || undefined,
      tempKey: tempKey || undefined,
    };
    onApply(extractPayload);

    // File the scan under the application (documents + checklist) and persist all NPWP OCR fields to crm_npwp_perusahaan.
    if (applicationId) {
      Promise.resolve()
        .then(() => (tempKey ? api('/ocr/keep', 'POST', {temp_key: tempKey, doc_type: 'npwp'}) : null))
        .catch(e => {
          notify?.(e.message || 'The NPWP scan was not added to the document checklist.', 'error');
          return null;
        })
        .then(kept =>
          api(`/applications/${applicationId}/npwp-perusahaan`, 'PUT', {
            ...extractPayload,
            documentPath: kept?.document_path || null,
          }),
        )
        .then(() => (onDocumentUploaded ? api(`/applications/${applicationId}`) : null))
        .then(updated => {
          if (updated && onDocumentUploaded) onDocumentUploaded(updated);
        })
        .catch(e => notify?.(e.message || 'The company NPWP data could not be saved.', 'error'));
    } else if (tempKey) {
      api('/ocr/keep', 'POST', {temp_key: tempKey, doc_type: 'npwp'}).catch(e =>
        notify?.(e.message || 'The NPWP scan was not added to the document checklist.', 'error'),
      );
    }

    onClose();
  };

  const hasData = Boolean(formData.npwp.trim());

  // The file on show is the one saved on the application (not one just scanned here): it can be read again to fill what is empty
  const canRescan = !!saved.fileUrl && fileUrl === saved.fileUrl;
  const rescanSaved = async () => {
    if (!saved.fileUrl) return;
    setOcrLoading(true);
    const d = await rescanSavedFile(saved.fileUrl, saved.fileName, 'npwp', 'NPWPUSAHA', applicationId);
    setOcrLoading(false);
    if (!d) {
      notify?.('The saved NPWP file could not be scanned.', 'error');
      return;
    }
    const scanned = {
      npwp: d.npwp_number || '',
      nama: d.nama || '',
      nik: d.nik || '',
      alamat: d.alamat || '',
      kelurahanKecamatan: d.kelurahan_kecamatan || '',
      kotaProvinsi: d.kota_provinsi || '',
      kpp: d.kpp || '',
      tanggalTerdaftar: d.tanggal_terdaftar || '',
    };
    const next = {...formData};
    (Object.keys(scanned) as (keyof typeof scanned)[]).forEach(k => {
      if (!formData[k] && scanned[k]) {
        next[k] = scanned[k];
      }
    });
    const {formData: resolved, hints} = resolveNpwpRegionsWithHints(next, master);
    setFormData(resolved);
    setDetectedRegions(prev => {
      const nextHints = {...prev};
      for (const k of NPWP_REGION_KEYS) {
        if (!formData[k] && hints[k]) nextHints[k] = hints[k];
      }
      return nextHints;
    });
  };
  const filledCount = Object.values(formData).filter(v => Boolean(v && v.trim())).length;

  const labelStyle = {
    fontSize: '0.78rem',
    fontWeight: 700,
    color: '#334155',
    display: 'flex',
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
  } as const;
  const inputStyle = (filled: boolean) =>
    ({
      width: '100%',
      padding: '7px 10px',
      fontSize: '0.84rem',
      borderRadius: 6,
      border: '1px solid #cbd5e1',
      fontWeight: 700,
      background: filled ? '#f0f7ff' : '#ffffff',
    }) as const;
  const iconBtn = {
    background: '#334155',
    border: 'none',
    color: '#f8fafc',
    padding: '5px 9px',
    borderRadius: 5,
    cursor: 'pointer',
    display: 'flex',
    alignItems: 'center',
  } as const;

  /** A label with its copy button, above one field. */
  const fieldHead = (key: keyof typeof formData, icon: ReactNode, text: string) => (
    <div style={{display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 4}}>
      <label htmlFor={`ocr-npwp-${key}`} style={labelStyle}>
        {icon} {text}
      </label>
      {formData[key] && (
        <button
          type="button"
          onClick={() => copyToClipboard(key, formData[key])}
          style={{
            background: 'none',
            border: 'none',
            cursor: 'pointer',
            fontSize: '0.72rem',
            color: '#2563eb',
            display: 'inline-flex',
            alignItems: 'center',
            gap: 3,
          }}
        >
          {copiedKey === key ? <Check size={11} /> : <Copy size={11} />}
          {copiedKey === key ? 'Copied' : 'Copy'}
        </button>
      )}
    </div>
  );
  const setField = (key: keyof typeof formData) => (e: {target: {value: string}}) =>
    setFormData(p => ({...p, [key]: e.target.value}));

  const updateRegion = (key: (typeof NPWP_REGION_KEYS)[number], val: string) => {
    const changed = {...formData, [key]: val};
    let next: typeof EMPTY_FORM = resetMasterChildren(key, changed, NPWP_REGION_KEYS);
    if (key === 'village') {
      next.postalCode = master.village.find(x => x.value === val)?.zipCode || '';
    }
    if (key === 'district' || key === 'village' || key === 'postalCode') {
      next = resolveWilayahUpwards(next, master);
    }
    setDetectedRegions(prev => {
      const stale = NPWP_REGION_KEYS.filter(k => prev[k] !== undefined && next[k] !== formData[k]);
      if (!stale.length) return prev;
      const rest = {...prev};
      for (const k of stale) delete rest[k];
      return rest;
    });
    const labelOf = (groupKey: 'province' | 'city' | 'district' | 'village', rawVal: string) => {
      if (!rawVal) return '';
      return resolveMasterItem(master, groupKey, rawVal, true)?.name || rawVal;
    };
    const villageName = labelOf('village', next.village);
    const districtName = labelOf('district', next.district);
    const cityName = labelOf('city', next.city);
    const provinceName = labelOf('province', next.province);
    next.kelurahanKecamatan = [villageName, districtName].filter(Boolean).join(', ');
    next.kotaProvinsi = [cityName, provinceName].filter(Boolean).join(' / ');
    setFormData(next);
  };

  return (
    <div
      className="modal-scrim nib-ocr-modal-overlay"
      onClick={onClose}
      style={{
        position: 'fixed',
        top: 0,
        left: 0,
        right: 0,
        bottom: 0,
        width: '100vw',
        height: '100vh',
        background: 'rgba(15, 23, 42, 0.75)',
        backdropFilter: 'blur(4px)',
        zIndex: 99999,
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        padding: '16px',
        boxSizing: 'border-box',
      }}
    >
      <div
        className="modal nib-ocr-modal"
        onClick={e => e.stopPropagation()}
        style={{
          width: 'min(1820px, 98vw)',
          maxWidth: '98vw',
          maxHeight: '94vh',
          height: 'min(960px, 94vh)',
          display: 'flex',
          flexDirection: 'column',
          padding: 0,
          background: '#ffffff',
          borderRadius: '14px',
          boxShadow: '0 25px 60px -15px rgba(15, 23, 42, 0.45)',
          overflow: 'hidden',
          position: 'relative',
          zIndex: 100000,
        }}
      >
        {/* MODAL HEADER */}
        <div
          style={{
            padding: '14px 24px',
            borderBottom: '1px solid #e2e8f0',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            background: '#f8fafc',
            flexShrink: 0,
          }}
        >
          <div style={{display: 'flex', alignItems: 'center', gap: 12}}>
            <div
              style={{
                width: 38,
                height: 38,
                borderRadius: 8,
                background: '#2563eb',
                color: '#ffffff',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
              }}
            >
              <ScanLine size={22} />
            </div>
            <div>
              <h3 style={{margin: 0, fontSize: '1.1rem', fontWeight: 700, color: '#0f172a'}}>
                Upload &amp; Scan NPWP Document - Auto-Fill OCR
              </h3>
              <p style={{margin: '2px 0 0 0', fontSize: '0.82rem', color: '#64748b'}}>
                Automatically extract the NPWP number, taxpayer name, registered address, tax office, and registration
                date.
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="icon-button"
            aria-label="Close"
            style={{background: 'transparent', border: 'none', cursor: 'pointer', color: '#64748b', padding: 6}}
          >
            <X size={22} />
          </button>
        </div>

        {/* STATUS BAR */}
        <div style={{padding: '12px 24px 0 24px', flexShrink: 0}}>
          <div
            style={{
              display: 'flex',
              alignItems: 'center',
              gap: 8,
              padding: '9px 16px',
              borderRadius: 8,
              fontSize: '0.82rem',
              fontWeight: 500,
              background: ocrLoading ? '#eff6ff' : hasData ? '#f0fdf4' : '#f1f5f9',
              border: `1px solid ${ocrLoading ? '#bfdbfe' : hasData ? '#bbf7d0' : '#e2e8f0'}`,
              color: ocrLoading ? '#2563eb' : hasData ? '#166534' : '#64748b',
            }}
          >
            {ocrLoading ? (
              <>
                <Loader2 size={16} className="spin" />
                <span>Scanning and reading NPWP document via OCR Engine...</span>
              </>
            ) : hasData ? (
              <>
                <CheckCircle2 size={16} color="#16a34a" />
                <span>{filledCount} fields detected and ready to sync to form</span>
              </>
            ) : (
              <>
                <FileSearch size={16} />
                <span>Please upload or drop an NPWP document to start OCR processing</span>
              </>
            )}
          </div>
        </div>

        {/* MODAL BODY (LEFT VIEWER, RIGHT FORM) */}
        <div
          style={{
            padding: '12px 24px 18px 24px',
            overflow: 'hidden',
            display: 'grid',
            gridTemplateColumns: 'minmax(0, 1.05fr) minmax(0, 1fr)',
            gap: 22,
            flex: '1 1 auto',
            minHeight: 0,
          }}
        >
          {/* LEFT: UPLOAD & VIEWER ZONE */}
          <div style={{display: 'flex', flexDirection: 'column', gap: 12, height: '100%', minHeight: 0, minWidth: 0}}>
            {errorMessage && (
              <div className="error" role="alert" style={{margin: 0}}>
                {errorMessage}
              </div>
            )}
            {fileUrl ? (
              <div
                style={{
                  background: '#0f172a',
                  border: '1px solid #cbd5e1',
                  borderRadius: 10,
                  overflow: 'hidden',
                  display: 'flex',
                  flexDirection: 'column',
                  flex: '1 1 0',
                  minHeight: 0,
                }}
              >
                {/* TOOLBAR */}
                <div
                  style={{
                    display: 'flex',
                    justifyContent: 'space-between',
                    alignItems: 'center',
                    padding: '8px 14px',
                    background: '#1e293b',
                    borderBottom: '1px solid #334155',
                    flexShrink: 0,
                  }}
                >
                  <div style={{display: 'flex', alignItems: 'center', gap: 8, maxWidth: '50%'}}>
                    <FileText size={16} color="#60a5fa" />
                    <span
                      style={{
                        fontSize: '0.8rem',
                        color: '#f8fafc',
                        fontWeight: 700,
                        overflow: 'hidden',
                        textOverflow: 'ellipsis',
                        whiteSpace: 'nowrap',
                      }}
                      title={fileName}
                    >
                      {fileName || 'NPWP Document'}
                    </span>
                  </div>
                  <div style={{display: 'flex', alignItems: 'center', gap: 6}}>
                    <button aria-label="Zoom Out"
                      type="button"
                      onClick={() => setZoom(z => Math.max(0.5, Number((z - 0.15).toFixed(2))))}
                      title="Zoom Out"
                      style={iconBtn}
                    >
                      <ZoomOut size={14} />
                    </button>
                    <span style={{fontSize: '0.8rem', color: '#94a3b8', minWidth: 44, textAlign: 'center', fontWeight: 700}}>
                      {Math.round(zoom * 100)}%
                    </span>
                    <button aria-label="Zoom In"
                      type="button"
                      onClick={() => setZoom(z => Math.min(3, Number((z + 0.15).toFixed(2))))}
                      title="Zoom In"
                      style={iconBtn}
                    >
                      <ZoomIn size={14} />
                    </button>
                    <button aria-label="Rotate 90°" type="button" onClick={() => setRotation(r => (r + 90) % 360)} title="Rotate 90°" style={iconBtn}>
                      <RotateCw size={14} />
                    </button>
                    <button aria-label="Reset Zoom"
                      type="button"
                      onClick={() => {
                        setZoom(1);
                        setRotation(0);
                      }}
                      title="Reset Zoom"
                      style={iconBtn}
                    >
                      <Maximize2 size={14} />
                    </button>
                    {canRescan && (
                      <button
                        type="button"
                        onClick={rescanSaved}
                        disabled={ocrLoading}
                        title="Read the saved file again and fill the empty fields"
                        style={{
                          ...iconBtn,
                          padding: '5px 10px',
                          fontSize: '0.74rem',
                          fontWeight: 700,
                          gap: 4,
                          cursor: ocrLoading ? 'default' : 'pointer',
                          opacity: ocrLoading ? 0.6 : 1,
                        }}
                      >
                        <ScanLine size={12} /> Re-scan
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => fileInputRef.current?.click()}
                      title="Replace Document"
                      style={{
                        ...iconBtn,
                        background: '#2563eb',
                        color: '#ffffff',
                        padding: '5px 10px',
                        fontSize: '0.74rem',
                        fontWeight: 700,
                        gap: 4,
                      }}
                    >
                      <RefreshCw size={12} /> Replace
                    </button>
                  </div>
                </div>

                {/* CANVAS */}
                <div
                  style={{
                    flex: '1 1 0',
                    minHeight: 0,
                    height: '100%',
                    overflow: fileType === 'pdf' ? 'hidden' : 'auto',
                    display: 'flex',
                    alignItems: 'stretch',
                    justifyContent: 'stretch',
                    background: '#090d16',
                    position: 'relative',
                  }}
                >
                  {fileType === 'pdf' ? (
                    <iframe
                      key={`${fileUrl}-${Math.round(zoom * 100)}`}
                      src={`${fileUrl}#toolbar=0&navpanes=0&zoom=${Math.round(zoom * 100)}`}
                      title="NPWP PDF Preview"
                      style={{width: '100%', height: '100%', border: 'none', background: '#ffffff', minHeight: '100%', display: 'block'}}
                    />
                  ) : fileType === 'doc' ? (
                    <div
                      style={{
                        display: 'flex',
                        flexDirection: 'column',
                        alignItems: 'center',
                        justifyContent: 'center',
                        width: '100%',
                        height: '100%',
                        color: '#e2e8f0',
                        padding: 24,
                        textAlign: 'center',
                        gap: 8,
                      }}
                    >
                      <strong style={{fontSize: 14}}>{fileName || 'Uploaded NPWP file'}</strong>
                      <span style={{fontSize: 12, color: '#94a3b8'}}>
                        Preview is not available for this file format. Complete the fields on the right to save.
                      </span>
                    </div>
                  ) : (
                    <div
                      style={{
                        display: 'inline-flex',
                        alignItems: 'center',
                        justifyContent: 'center',
                        minWidth: '100%',
                        minHeight: '100%',
                        margin: 'auto',
                      }}
                    >
                      <img
                        src={fileUrl}
                        alt="NPWP Preview"
                        style={{
                          maxWidth: zoom <= 1 ? '100%' : 'none',
                          maxHeight: zoom <= 1 ? '100%' : 'none',
                          width: zoom > 1 ? `${Math.round(zoom * 100)}%` : 'auto',
                          objectFit: 'contain',
                          transform: `rotate(${rotation}deg)`,
                          transition: 'width 0.15s ease, transform 0.15s ease',
                        }}
                      />
                    </div>
                  )}
                </div>

                {/* BOTTOM ACTION */}
                <div
                  style={{
                    display: 'flex',
                    justifyContent: 'space-between',
                    alignItems: 'center',
                    padding: '8px 14px',
                    background: '#1e293b',
                    borderTop: '1px solid #334155',
                    flexShrink: 0,
                  }}
                >
                  <span style={{fontSize: '0.75rem', color: '#94a3b8'}}>
                    Previewing {fileType?.toUpperCase()}, Zoom: {Math.round(zoom * 100)}%
                  </span>
                  <button
                    type="button"
                    onClick={() => {
                      // Removing the file clears what was read from it too
                      picked.current = true;
                      setFileUrl(null);
                      setFileName('');
                      setFileType(null);
                      setTempKey(null);
                      setErrorMessage(null);
                      setFormData(EMPTY_FORM);
                      if (fileInputRef.current) fileInputRef.current.value = '';
                    }}
                    style={{background: 'none', border: 'none', color: '#f87171', fontSize: '0.75rem', cursor: 'pointer', fontWeight: 700}}
                  >
                    Remove Document
                  </button>
                </div>
              </div>
            ) : (
              <div
                onDragOver={e => {
                  e.preventDefault();
                  e.stopPropagation();
                  if (!ocrLoading) setIsDragging(true);
                }}
                onDragEnter={e => {
                  e.preventDefault();
                  e.stopPropagation();
                  if (!ocrLoading) setIsDragging(true);
                }}
                onDragLeave={e => {
                  e.preventDefault();
                  e.stopPropagation();
                  setIsDragging(false);
                }}
                onDrop={e => {
                  e.preventDefault();
                  e.stopPropagation();
                  if (ocrLoading) return;
                  setIsDragging(false);
                  if (e.dataTransfer.files?.[0]) triggerProcessFile(e.dataTransfer.files[0]);
                }}
                onClick={() => {
                  if (!ocrLoading) fileInputRef.current?.click();
                }}
                style={{
                  border: isDragging ? '2px dashed #2563eb' : '2px dashed #94a3b8',
                  borderRadius: 12,
                  padding: '40px 24px',
                  textAlign: 'center',
                  background: isDragging ? '#eff6ff' : '#f8fafc',
                  cursor: ocrLoading ? 'wait' : 'pointer',
                  position: 'relative',
                  transition: 'all 0.2s ease',
                  flex: '1 1 0',
                  minHeight: '380px',
                  display: 'flex',
                  flexDirection: 'column',
                  alignItems: 'center',
                  justifyContent: 'center',
                  gap: 16,
                }}
              >
                <div
                  style={{
                    width: 64,
                    height: 64,
                    borderRadius: '50%',
                    background: isDragging ? '#dbeafe' : '#e0f2fe',
                    color: '#2563eb',
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    boxShadow: '0 4px 12px rgba(37, 99, 235, 0.12)',
                  }}
                >
                  {ocrLoading ? <Loader2 size={32} className="spin" /> : <Upload size={32} />}
                </div>
                <div>
                  <b style={{fontSize: '1.05rem', color: '#0f172a', display: 'block', marginBottom: 4}}>
                    {ocrLoading ? 'Scanning NPWP Document...' : isDragging ? 'Drop NPWP Document Here' : 'Click or Drag NPWP File Here'}
                  </b>
                  <span style={{fontSize: '0.84rem', color: '#64748b'}}>
                    {ocrLoading ? 'Validating and reading document via OCR Engine' : `Supported formats: ${npwpAcceptLabel}`}
                  </span>
                </div>
                {!ocrLoading && (
                  <button
                    type="button"
                    className="button primary small"
                    onClick={e => {
                      e.stopPropagation();
                      fileInputRef.current?.click();
                    }}
                    style={{marginTop: 8}}
                  >
                    <Upload size={14} style={{marginRight: 6}} /> Browse File
                  </button>
                )}
              </div>
            )}

            <input
              ref={fileInputRef}
              type="file"
              accept={npwpAcceptAttr}
              style={{display: 'none'}}
              onChange={e => {
                if (e.target.files?.[0]) triggerProcessFile(e.target.files[0]);
                e.target.value = '';
              }}
            />
          </div>

          {/* RIGHT: EXTRACTED NPWP FIELDS */}
          <div
            style={{
              background: '#ffffff',
              border: '1px solid #e2e8f0',
              borderRadius: 10,
              padding: '16px 20px',
              display: 'flex',
              flexDirection: 'column',
              height: '100%',
              minHeight: 0,
            }}
          >
            <div
              style={{
                flex: '1 1 0',
                overflowY: 'auto',
                paddingRight: '8px',
                display: 'flex',
                flexDirection: 'column',
                gap: 12,
                minHeight: 0,
              }}
            >
              <div>
                {fieldHead('npwp', <Hash size={13} color="#2563eb" />, 'NPWP Number')}
                <input name="npwpNumber"
                  id="ocr-npwp-npwp"
                  type="text"
                  value={formData.npwp}
                  placeholder=""
                  onChange={setField('npwp')}
                  style={inputStyle(!!formData.npwp)}
                />
              </div>

              <div>
                {fieldHead('nama', <Building2 size={13} color="#2563eb" />, 'Taxpayer / Company Name')}
                <input name="npwpTaxpayerName"
                  id="ocr-npwp-nama"
                  type="text"
                  value={formData.nama}
                  placeholder=""
                  onChange={setField('nama')}
                  style={inputStyle(!!formData.nama)}
                />
              </div>

              <div>
                {fieldHead('alamat', <MapPin size={13} color="#2563eb" />, 'Registered Address')}
                <textarea name="npwpAddress"
                  id="ocr-npwp-alamat"
                  rows={3}
                  value={formData.alamat}
                  placeholder=""
                  onChange={setField('alamat')}
                  onBlur={() => setFormData(p => resolveNpwpRegions(p, master))}
                  style={{...inputStyle(!!formData.alamat), resize: 'vertical', fontFamily: 'inherit'}}
                />
              </div>

              <div
                style={{
                  background: '#f8fafc',
                  border: '1px solid #e2e8f0',
                  borderRadius: 8,
                  padding: '14px 16px',
                  display: 'flex',
                  flexDirection: 'column',
                  gap: 12,
                }}
              >
                <span
                  style={{
                    fontSize: '0.76rem',
                    fontWeight: 700,
                    color: '#002060',
                    textTransform: 'uppercase',
                    letterSpacing: '0.04em',
                  }}
                >
                  Administrative Regions
                </span>
                <div style={{display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 12}}>
                  {NPWP_REGION_FIELDS.map(field => {
                    const selectedName = resolveMasterItem(master, field.key, String(formData[field.key] || ''), true)?.name;
                    const hint = detectedRegionHint(detectedRegions[field.key], selectedName);
                    return (
                      <div key={field.key} style={{minWidth: 0}}>
                        <label
                          style={{
                            fontSize: '0.76rem',
                            fontWeight: 700,
                            color: '#334155',
                            display: 'block',
                            marginBottom: 4,
                          }}
                        >
                          {field.label}
                        </label>
                        <MasterSelect
                          fieldKey={field.key}
                          dataField={field.dataField}
                          ariaLabel={field.ariaLabel}
                          value={String(formData[field.key] || '')}
                          record={formData}
                          disabled={false}
                          onChange={val => updateRegion(field.key, val)}
                        />
                        {hint && <div className="muted" style={{marginTop: 4}}>{hint}</div>}
                      </div>
                    );
                  })}
                </div>
              </div>

              <div style={{display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 12}}>
                <div>
                  {fieldHead('kpp', <Landmark size={13} color="#2563eb" />, 'Registered Tax Office (KPP)')}
                  <input name="npwpTaxOffice"
                    id="ocr-npwp-kpp"
                    type="text"
                    value={formData.kpp}
                    placeholder=""
                    onChange={setField('kpp')}
                    style={inputStyle(!!formData.kpp)}
                  />
                </div>
                <div>
                  {fieldHead('tanggalTerdaftar', <Calendar size={13} color="#2563eb" />, 'Registration Date')}
                  <input name="npwpRegistrationDate"
                    id="ocr-npwp-tanggalTerdaftar"
                    type="text"
                    value={formData.tanggalTerdaftar}
                    placeholder="DD-MM-YYYY"
                    onChange={setField('tanggalTerdaftar')}
                    style={inputStyle(!!formData.tanggalTerdaftar)}
                  />
                </div>
              </div>
              <div>
                {fieldHead('nik', <Hash size={13} color="#2563eb" />, 'NIK (If Listed on Card)')}
                <input name="npwpNik"
                  id="ocr-npwp-nik"
                  type="text"
                  value={formData.nik}
                  placeholder="16-digit NIK (optional)"
                  onChange={setField('nik')}
                  style={inputStyle(!!formData.nik)}
                />
              </div>
            </div>
          </div>
        </div>

        {/* MODAL FOOTER */}
        <div
          style={{
            padding: '12px 24px',
            borderTop: '1px solid #e2e8f0',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            background: '#f8fafc',
            flexShrink: 0,
          }}
        >
          <button type="button" className="button" onClick={onClose} style={{background: '#ffffff', borderColor: '#cbd5e1'}}>
            Cancel
          </button>
          <span style={{flex: 1, textAlign: 'right', marginRight: 16, fontSize: '0.78rem', color: '#64748b'}}>
            Review &amp; edit before applying
          </span>
          <button
            type="button"
            className="button primary"
            disabled={!hasData || ocrLoading}
            onClick={handleApply}
            style={{
              display: 'inline-flex',
              alignItems: 'center',
              gap: 6,
              background: '#2563eb',
              borderColor: '#2563eb',
              padding: '8px 18px',
              fontSize: '0.88rem',
            }}
          >
            <Check size={16} />
            Apply to Form / Auto-Fill ({filledCount} Fields)
          </button>
        </div>

        <ConfirmUploadBubble
          open={confirmOpen}
          title="Are you sure?"
          message="This NPWP document has already been approved. Proceeding with this scan will upload a new file and restart its approval process."
          onCancel={cancelPendingFile}
          onConfirm={confirmPendingFile}
        />
      </div>
    </div>
  );
}
