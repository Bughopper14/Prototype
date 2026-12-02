/** Step 2 ("More") of DeedEditorModal: ID-type switched inline OCR cards (KTP+NPWP or Passport+KITAS), lightbox preview & all Stakeholder fields. */
import {useLegalEditorContext} from '@/features/legal/components/legal-editor/LegalEditorContext';
import {mergeExtractedDoc} from '@/features/legal/lib/stakeholder-doc-ocr';
import {stakeholderSaveError} from '@/features/legal/lib/stakeholder-validation';
import {
  applyForeignAddress,
  FOREIGN_REGION_KEYS,
  normalizeStakeholderIdType,
  prepareStakeholderRecord,
} from '@/features/legal/lib/stakeholder-values';
import type {StakeholderDocType} from '@/features/legal/lib/types';
import {
  extractKitasTextFromImage,
  extractKtpTextFromImage,
  extractNpwpTextFromImage,
  extractPassportTextFromImage,
  IdOcrScanError,
} from '@/features/ocr/lib/id-documents/extract';
import {calculateAgeYearsMonths} from '@/shared/lib/format';
import {useMandatoryRules, useMasterData} from '@/shared/master-data';
import {Fields} from '@/shared/ui/Fields';
import {
  acceptedFileTypesForIdentityDocument,
  detectDocumentFileType,
  documentAcceptAttr,
  documentFileBadgeInfo,
  FORM_SECTION,
  formatDocumentFileTypes,
  isImageDocumentFile,
  stakeholderFields,
} from '@liugong/shared';
import {
  CheckCircle2,
  ChevronLeft,
  Download,
  IdCard,
  Loader2,
  RotateCw,
  Upload,
  X,
  ZoomIn,
  ZoomOut,
} from 'lucide-react';
import {useEffect, useMemo, useRef, useState} from 'react';
import {createPortal} from 'react-dom';

const fmtPct = (v: any) => {
  const n = Number(v || 0);
  if (!Number.isFinite(n)) return '0';
  return Number.isInteger(n) ? String(n) : n.toFixed(2).replace(/\.?0+$/, '');
};

const ROLE_FIELD_KEYS = new Set([
  'representativeType',
  'positions',
  'stakeholderType',
  'signatory',
  'sharePercentage',
  'depositedCapital',
  'primaryCapital',
]);

/** Merges NPWP upload metadata and extracts ONLY the NPWP number without overwriting KTP identity fields. */
function mergeNpwpNumberOnly(base: any, extracted: any, dataUrl: string, f: {name: string; type: string}) {
  const storedUrl = extracted?.fileUrl || dataUrl;
  const storedName = extracted?.fileName || f.name;
  const storedPath = extracted?.documentPath || undefined;
  const ocrId = extracted?.ocrRecordId || undefined;
  const npwpNum = extracted?.npwpNumber || extracted?.rawNpwp || '';
  return {
    ...base,
    idType: 'KTP_NPWP',
    npwpUrl: storedUrl,
    npwpFileName: storedName,
    npwpDocumentPath: storedPath,
    npwpOcrId: ocrId,
    npwpRemoved: false,
    npwpMime: f.type,
    npwpOcrText: extracted?.rawText || '',
    npwpData: extracted,
    ...(npwpNum ? {idNumberSecondary: npwpNum} : {}),
  };
}

type DocSpec = {
  type: StakeholderDocType;
  badge: string;
  label: string;
  emptyTitle: string;
  emptyHint: string;
  uploadBtn: string;
  scanningLabel: string;
  scanningHint: string;
  uploadedHint: string;
  defaultFileName: string;
  urlKey: string;
  fileNameKey: string;
  mimeKey: string;
  extract: (
    f: File,
    name: string,
    meta: {applicationId?: string; stakeholderId?: string; strict?: boolean},
  ) => Promise<any>;
  merge: (base: any, extracted: any, dataUrl: string, f: File) => any;
  successNote: (fileName: string, extracted: any) => string;
  failNote: string;
};

const DOC_SPECS: Record<StakeholderDocType, DocSpec> = {
  KTP: {
    type: 'KTP',
    badge: 'KTP',
    label: 'e-KTP',
    emptyTitle: 'Scan KTP to fill',
    emptyHint: 'Upload a KTP photo or PDF — the fields below are filled automatically.',
    uploadBtn: 'Upload KTP',
    scanningLabel: 'Reading KTP...',
    scanningHint: 'The fields below are filled in a few seconds.',
    uploadedHint: 'Click KTP to inspect full size',
    defaultFileName: 'ktp_document.jpg',
    urlKey: 'ktpUrl',
    fileNameKey: 'ktpFileName',
    mimeKey: 'ktpMime',
    extract: extractKtpTextFromImage,
    merge: (base, extracted, dataUrl, f) => mergeExtractedDoc(base, 'KTP', extracted, dataUrl, f),
    successNote: name => `✓ e-KTP "${name}" scanned and fields filled.`,
    failNote: 'Failed to read KTP file.',
  },
  NPWP: {
    type: 'NPWP',
    badge: 'NPWP',
    label: 'NPWP',
    emptyTitle: 'Scan NPWP to fill number',
    emptyHint: 'Upload an NPWP photo or PDF — only the NPWP number is filled automatically.',
    uploadBtn: 'Upload NPWP',
    scanningLabel: 'Reading NPWP...',
    scanningHint: 'The NPWP number below is filled in a few seconds.',
    uploadedHint: 'Click NPWP to inspect full size',
    defaultFileName: 'npwp_document.jpg',
    urlKey: 'npwpUrl',
    fileNameKey: 'npwpFileName',
    mimeKey: 'npwpMime',
    extract: extractNpwpTextFromImage,
    merge: mergeNpwpNumberOnly,
    successNote: (name, extracted) =>
      extracted?.npwpNumber || extracted?.rawNpwp
        ? `✓ NPWP "${name}" scanned and NPWP number filled.`
        : `✓ NPWP "${name}" uploaded. Enter the NPWP number below if needed.`,
    failNote: 'Failed to read NPWP file.',
  },
  PASSPORT: {
    type: 'PASSPORT',
    badge: 'PASS',
    label: 'Passport',
    emptyTitle: 'Scan Passport to fill',
    emptyHint: 'Upload a Passport photo or PDF — the fields below are filled automatically.',
    uploadBtn: 'Upload Passport',
    scanningLabel: 'Reading Passport...',
    scanningHint: 'The fields below are filled in a few seconds.',
    uploadedHint: 'Click Passport to inspect full size',
    defaultFileName: 'passport_document.jpg',
    urlKey: 'passportUrl',
    fileNameKey: 'passportFileName',
    mimeKey: 'passportMime',
    extract: extractPassportTextFromImage,
    merge: (base, extracted, dataUrl, f) => mergeExtractedDoc(base, 'PASSPORT', extracted, dataUrl, f),
    successNote: name => `✓ Passport "${name}" scanned and fields filled.`,
    failNote: 'Failed to read Passport file.',
  },
  KITAS: {
    type: 'KITAS',
    badge: 'KITAS',
    label: 'KITAS',
    emptyTitle: 'Scan KITAS to fill',
    emptyHint: 'Upload a KITAS photo or PDF — the KITAS & identity fields are filled automatically.',
    uploadBtn: 'Upload KITAS',
    scanningLabel: 'Reading KITAS...',
    scanningHint: 'The fields below are filled in a few seconds.',
    uploadedHint: 'Click KITAS to inspect full size',
    defaultFileName: 'kitas_document.jpg',
    urlKey: 'kitasUrl',
    fileNameKey: 'kitasFileName',
    mimeKey: 'kitasMime',
    extract: extractKitasTextFromImage,
    merge: (base, extracted, dataUrl, f) => mergeExtractedDoc(base, 'KITAS', extracted, dataUrl, f),
    successNote: name => `✓ KITAS "${name}" scanned and fields filled.`,
    failNote: 'Failed to read KITAS file.',
  },
};

function isPdfAsset(url: string, fileName?: string, mime?: string) {
  return (
    Boolean(mime?.includes('pdf')) ||
    /\.pdf(\?|#|$)/i.test(String(url || '')) ||
    String(fileName || '')
      .toLowerCase()
      .endsWith('.pdf') ||
    String(url || '').startsWith('data:application/pdf')
  );
}

type ScanningDocState = {name: string; previewUrl?: string; isPdf?: boolean};
type ScanErrorState = {title: string; message: string; previewDataUrl?: string; isPdf?: boolean};

export function DeedEditorStepPersonDetail({
  personIndex,
  person,
  allPeople,
  onChangePerson,
  onDone,
  onCancel,
}: {
  personIndex: number;
  person: any;
  allPeople: any[];
  onChangePerson: (next: any) => void;
  onDone: (nextPerson: any) => Promise<boolean | void> | boolean | void;
  onCancel: () => void;
}) {
  const {application, editorLocked, formError, setFormError, notify} = useLegalEditorContext();
  const mandatoryRules = useMandatoryRules();
  const master = useMasterData();

  const allowedTypesFor = (docType: StakeholderDocType) =>
    acceptedFileTypesForIdentityDocument(
      master.documents,
      docType.toLowerCase(),
      true,
      application?.documentChecks,
    ).allowedTypes;

  const fileInputRefs = useRef<Partial<Record<StakeholderDocType, HTMLInputElement | null>>>({});
  const scanRunIdsRef = useRef<Partial<Record<StakeholderDocType, number>>>({});
  const latestPersonRef = useRef<any>(person);

  const curVal = useMemo(() => applyForeignAddress(person || {}), [person]);
  latestPersonRef.current = curVal;

  const [scanningDocs, setScanningDocs] = useState<Partial<Record<StakeholderDocType, ScanningDocState>>>({});
  const [scanErrors, setScanErrors] = useState<Partial<Record<StakeholderDocType, ScanErrorState>>>({});
  const [lightboxDoc, setLightboxDoc] = useState<StakeholderDocType | null>(null);
  const [zoom, setZoom] = useState(1);
  const [rotation, setRotation] = useState(0);
  const [saving, setSaving] = useState(false);

  const rawIdType = String(curVal.idType || '')
    .toUpperCase()
    .trim();
  const activeIdGroup = normalizeStakeholderIdType(rawIdType, curVal);

  const formValue = useMemo(() => {
    if (activeIdGroup && curVal.idType !== activeIdGroup) {
      return {...curVal, idType: activeIdGroup};
    }
    return curVal;
  }, [curVal, activeIdGroup]);

  const visibleDocTypes: StakeholderDocType[] =
    activeIdGroup === 'KTP_NPWP'
      ? ['KTP', 'NPWP']
      : activeIdGroup === 'PASSPORT_KITAS'
        ? ['PASSPORT', 'KITAS']
        : [];

  useEffect(() => {
    if (curVal.dateOfBirth) {
      const {years, months} = calculateAgeYearsMonths(curVal.dateOfBirth);
      if (curVal.ageYears !== years || curVal.ageMonths !== months) {
        onChangePerson({...curVal, ageYears: years, ageMonths: months});
      }
    }
  }, [curVal.dateOfBirth]);

  useEffect(() => {
    if (!lightboxDoc) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setLightboxDoc(null);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [lightboxDoc]);

  const handleFieldChange = (val: any) => {
    const next = applyForeignAddress(val, curVal);
    if (next.idType !== curVal.idType) {
      const allowed =
        next.idType === 'KTP_NPWP'
          ? new Set<StakeholderDocType>(['KTP', 'NPWP'])
          : next.idType === 'PASSPORT_KITAS'
            ? new Set<StakeholderDocType>(['PASSPORT', 'KITAS'])
            : new Set<StakeholderDocType>();
      (['KTP', 'NPWP', 'PASSPORT', 'KITAS'] as StakeholderDocType[]).forEach(dt => {
        if (!allowed.has(dt)) {
          scanRunIdsRef.current[dt] = (scanRunIdsRef.current[dt] || 0) + 1;
        }
      });
      setScanningDocs(prev => {
        const nextScan: Partial<Record<StakeholderDocType, ScanningDocState>> = {};
        for (const [k, v] of Object.entries(prev) as [StakeholderDocType, ScanningDocState][]) {
          if (allowed.has(k)) nextScan[k] = v;
          else if (v?.previewUrl) URL.revokeObjectURL(v.previewUrl);
        }
        return nextScan;
      });
      setScanErrors({});
      if (lightboxDoc && !allowed.has(lightboxDoc)) setLightboxDoc(null);
    }
    const fullName = [next.firstName, next.middleName, next.lastName]
      .map((x: any) => String(x || '').trim())
      .filter(Boolean)
      .join(' ');
    onChangePerson({...next, name: fullName || next.name});
  };

  const otherTotalShare = allPeople
    .filter((_, i) => i !== personIndex)
    .reduce((sum, x) => sum + (parseFloat(String(x.sharePercentage || 0)) || 0), 0);
  const currentShare = parseFloat(String(curVal.sharePercentage || 0)) || 0;
  const roundedTotal = Math.round((otherTotalShare + currentShare) * 100) / 100;
  const roundedOther = Math.round(otherTotalShare * 100) / 100;
  const maxAvailable = Math.max(0, Math.round((100 - roundedOther) * 100) / 100);
  const shareExceeded = roundedTotal > 100 || currentShare > 100;

  const customErrors: Record<string, string> = shareExceeded
    ? {
        sharePercentage: `Total shares exceed 100% (${roundedTotal.toFixed(2)}%). Max available: ${maxAvailable.toFixed(2)}%.`,
      }
    : {};

  const foreign = activeIdGroup === 'PASSPORT_KITAS' && curVal.citizenship === 'FOREIGN';

  const mappedFields = stakeholderFields.map(f => {
    if (f.key === 'idType') {
      return {
        ...f,
        options: ['KTP_NPWP', 'PASSPORT_KITAS'],
        optionLabels: {KTP_NPWP: 'KTP - NPWP', PASSPORT_KITAS: 'PASSPORT - KITAS'},
      };
    }
    if (f.key === 'idNumber') {
      return {
        ...f,
        label:
          activeIdGroup === 'KTP_NPWP'
            ? 'ID Number - KTP'
            : activeIdGroup === 'PASSPORT_KITAS'
              ? 'ID Number - PASSPORT'
              : 'ID Number - [KTP or PASSPORT]',
      };
    }
    if (f.key === 'idNumberSecondary') {
      return {
        ...f,
        label:
          activeIdGroup === 'KTP_NPWP'
            ? 'ID Number - NPWP'
            : activeIdGroup === 'PASSPORT_KITAS'
              ? 'ID Number - KITAS'
              : 'ID Number - [NPWP or KITAS]',
      };
    }
    if (foreign && FOREIGN_REGION_KEYS.includes(f.key)) {
      return {...f, master: false, required: false, locked: true};
    }
    return f;
  });

  const roleFields = mappedFields.filter(f => ROLE_FIELD_KEYS.has(f.key));
  const idTypeField = mappedFields.find(f => f.key === 'idType');
  const identityFields = mappedFields.filter(f => !ROLE_FIELD_KEYS.has(f.key) && f.key !== 'idType');

  const handleDocFileSelected = async (
    docType: StakeholderDocType,
    e: React.ChangeEvent<HTMLInputElement>,
  ) => {
    const f = e.target.files?.[0];
    e.target.value = '';
    if (!f || editorLocked) return;

    const spec = DOC_SPECS[docType];
    const allowedTypes = allowedTypesFor(docType);
    const detected = detectDocumentFileType(f.name, f.type);
    if (!detected || !allowedTypes.includes(detected)) {
      const msg = `Only ${formatDocumentFileTypes(allowedTypes)} files are allowed for ${spec.label}.`;
      setScanErrors(prev => ({
        ...prev,
        [docType]: {
          title: 'Unsupported file type',
          message: msg,
        },
      }));
      notify?.(msg);
      return;
    }

    const runId = (scanRunIdsRef.current[docType] || 0) + 1;
    scanRunIdsRef.current[docType] = runId;

    const isPdf = isPdfAsset('', f.name, f.type);
    const isImage = !isPdf && isImageDocumentFile(f.name, f.type);
    let previewUrl = '';
    if (isImage) {
      try {
        previewUrl = URL.createObjectURL(f);
      } catch {}
    }

    setScanErrors(prev => {
      const next = {...prev};
      delete next[docType];
      return next;
    });
    setScanningDocs(prev => ({...prev, [docType]: {name: f.name, previewUrl, isPdf}}));

    const dataUrlPromise = new Promise<string>(resolve => {
      const r = new FileReader();
      r.onload = () => resolve(String(r.result || ''));
      r.onerror = () => resolve('');
      r.readAsDataURL(f);
    });

    try {
      const [extracted, dataUrl] = await Promise.all([
        spec.extract(f, f.name, {
          applicationId: application?.id,
          stakeholderId: latestPersonRef.current?.id,
          strict: true,
        }),
        dataUrlPromise,
      ]);
      if (scanRunIdsRef.current[docType] !== runId) return;

      const base = latestPersonRef.current || curVal;
      const merged = applyForeignAddress(spec.merge(base, extracted, dataUrl, f), base);
      onChangePerson(merged);
      notify?.(spec.successNote(f.name, extracted));
    } catch (err: any) {
      const dataUrl = await dataUrlPromise;
      if (scanRunIdsRef.current[docType] !== runId) return;
      const title =
        err instanceof IdOcrScanError
          ? err.title
          : err?.code === 'WRONG_DOCUMENT_TYPE'
            ? 'Wrong document'
            : 'Photo is unclear';
      const message =
        err?.message ||
        `Couldn't read the ${spec.label}. Try a sharper photo, or fill the fields below manually.`;
      setScanErrors(prev => ({
        ...prev,
        [docType]: {
          title,
          message,
          previewDataUrl: !isPdf ? dataUrl || undefined : undefined,
          isPdf,
        },
      }));
      notify?.(message);
    } finally {
      if (scanRunIdsRef.current[docType] === runId) {
        if (previewUrl) {
          try {
            URL.revokeObjectURL(previewUrl);
          } catch {}
        }
        setScanningDocs(prev => {
          const next = {...prev};
          delete next[docType];
          return next;
        });
      }
    }
  };

  const handleCancelScan = (docType: StakeholderDocType) => {
    scanRunIdsRef.current[docType] = (scanRunIdsRef.current[docType] || 0) + 1;
    setScanningDocs(prev => {
      const cur = prev[docType];
      if (cur?.previewUrl) {
        try {
          URL.revokeObjectURL(cur.previewUrl);
        } catch {}
      }
      const next = {...prev};
      delete next[docType];
      return next;
    });
  };

  const handleDoneClick = async () => {
    if (saving || hasAnyScanning) return;
    setFormError('');
    const prepared = prepareStakeholderRecord(curVal);
    const err = stakeholderSaveError({
      valToSave: prepared,
      rows: allPeople,
      index: personIndex,
      mandatoryRules,
    });
    if (err) {
      setFormError(err);
      return;
    }
    onChangePerson(prepared);
    setSaving(true);
    try {
      await onDone(prepared);
    } finally {
      setSaving(false);
    }
  };

  const displayName =
    [curVal.firstName, curVal.middleName, curVal.lastName].filter(Boolean).join(' ') ||
    curVal.name ||
    `Person ${personIndex + 1}`;

  const hasAnyScanning = Object.keys(scanningDocs).length > 0;

  const openLightbox = (docType: StakeholderDocType) => {
    const spec = DOC_SPECS[docType];
    if (!curVal[spec.urlKey]) return;
    setZoom(1);
    setRotation(0);
    setLightboxDoc(docType);
  };

  const activeLightboxSpec = lightboxDoc ? DOC_SPECS[lightboxDoc] : null;
  const activeLightboxUrl = activeLightboxSpec ? String(curVal[activeLightboxSpec.urlKey] || '') : '';
  const activeLightboxFileName = activeLightboxSpec
    ? String(curVal[activeLightboxSpec.fileNameKey] || activeLightboxSpec.defaultFileName)
    : '';
  const activeLightboxMime = activeLightboxSpec ? String(curVal[activeLightboxSpec.mimeKey] || '') : '';
  const activeLightboxIsPdf = isPdfAsset(activeLightboxUrl, activeLightboxFileName, activeLightboxMime);
  const activeLightboxIsImage = !activeLightboxIsPdf && isImageDocumentFile(activeLightboxFileName, activeLightboxMime);
  const activeLightboxBadge = documentFileBadgeInfo(activeLightboxFileName, activeLightboxMime);

  return (
    <div className="deed-editor-step deed-person-detail-step">
      <div className="deed-person-subbar">
        <button type="button" className="deed-back-link" onClick={onCancel}>
          <ChevronLeft size={14} />
          Back to people
        </button>
        <strong>{displayName}</strong>
        <span className="deed-person-share-pill">{fmtPct(curVal.sharePercentage)}% share</span>
      </div>

      {formError && (
        <div className="error" role="alert">
          {formError}
        </div>
      )}

      {/* ROLE & CAPITAL ON THIS DEED */}
      <div className="deed-editor-block">
        <span className="deed-drawer-eyebrow" style={{color: '#64748b', marginBottom: 0}}>
          ROLE &amp; CAPITAL ON THIS DEED
        </span>
        <div className="deed-drawer-person-form">
          <Fields
            fields={roleFields}
            value={formValue}
            section="Shareholders & Management"
            ruleSection={FORM_SECTION.STAKEHOLDERS}
            disabled={editorLocked}
            onChange={handleFieldChange}
            customErrors={customErrors}
          />
        </div>
      </div>

      {/* IDENTITY: ID Type selector above inline OCR cards (KTP+NPWP or PASSPORT+KITAS) + full fields */}
      <div className="deed-editor-block">
        <span className="deed-drawer-eyebrow" style={{color: '#64748b', marginBottom: 0}}>
          IDENTITY
        </span>

        {idTypeField && (
          <div className="deed-drawer-person-form">
            <Fields
              fields={[{...idTypeField, wide: true}]}
              value={formValue}
              section="Shareholders & Management"
              ruleSection={FORM_SECTION.STAKEHOLDERS}
              disabled={editorLocked}
              onChange={handleFieldChange}
            />
          </div>
        )}

        {visibleDocTypes.length === 0 ? (
          <div className="deed-ktp-ocr-card is-empty-hint">
            <div className="deed-ktp-ocr-left">
              <span className="r1-file-badge img">
                <IdCard size={15} />
              </span>
              <div>
                <strong>Select ID Type above</strong>
                <small>
                  Choose <strong>KTP - NPWP</strong> or <strong>PASSPORT - KITAS</strong> in the ID Type dropdown above to upload and scan identity documents.
                </small>
              </div>
            </div>
          </div>
        ) : (
          <div className="deed-doc-ocr-list">
            {visibleDocTypes.map(docType => {
              const spec = DOC_SPECS[docType];
              const scanning = scanningDocs[docType];
              const scanErr = scanErrors[docType];
              const fileUrl = curVal[spec.urlKey];
              const fileName = curVal[spec.fileNameKey];
              const fileMime = curVal[spec.mimeKey];
              const docIsPdf = isPdfAsset(fileUrl, fileName, fileMime);
              const docIsImage = !docIsPdf && isImageDocumentFile(fileName, fileMime);
              const docBadge = documentFileBadgeInfo(fileName, fileMime);
              const docAllowed = allowedTypesFor(docType);
              const docAcceptAttr = documentAcceptAttr(docAllowed);
              const docAcceptLabel = formatDocumentFileTypes(docAllowed);

              return (
                <div key={docType} className="deed-doc-ocr-slot">
                  <input
                    ref={el => {
                      fileInputRefs.current[docType] = el;
                    }}
                    type="file"
                    accept={docAcceptAttr}
                    onChange={e => handleDocFileSelected(docType, e)}
                    style={{display: 'none'}}
                  />

                  {scanning ? (
                    <div className="deed-ktp-ocr-card is-scanning">
                      <div className="deed-ktp-ocr-left">
                        <div className="deed-ktp-thumb">
                          {scanning.previewUrl && !scanning.isPdf ? (
                            <img src={scanning.previewUrl} alt={`Scanning ${spec.label}`} />
                          ) : (
                            <span className="r1-file-badge img deed-doc-badge">{spec.badge}</span>
                          )}
                        </div>
                        <div>
                          <strong className="deed-ktp-scanning-title">
                            <Loader2 size={13} className="spin" />
                            {scanning.name}, {spec.scanningLabel}
                          </strong>
                          <small>{spec.scanningHint}</small>
                        </div>
                      </div>
                      <button
                        type="button"
                        className="button small"
                        onClick={() => handleCancelScan(docType)}
                      >
                        Cancel
                      </button>
                    </div>
                  ) : scanErr ? (
                    <div className="deed-ktp-ocr-card is-error" role="alert">
                      <div className="deed-ktp-ocr-left">
                        <div className="deed-ktp-thumb">
                          {scanErr.previewDataUrl && !scanErr.isPdf ? (
                            <img src={scanErr.previewDataUrl} alt={`Unclear ${spec.label}`} />
                          ) : (
                            <span className="r1-file-badge pdf deed-doc-badge">
                              {scanErr.isPdf ? 'PDF' : spec.badge}
                            </span>
                          )}
                        </div>
                        <div>
                          <strong className="deed-ktp-error-title">{scanErr.title}</strong>
                          <small className="deed-ktp-error-sub">{scanErr.message}</small>
                        </div>
                      </div>
                      {!editorLocked && (
                        <button
                          type="button"
                          className="button small"
                          onClick={() => fileInputRefs.current[docType]?.click()}
                        >
                          <Upload size={13} />
                          Try again
                        </button>
                      )}
                    </div>
                  ) : fileUrl ? (
                    <div className="deed-ktp-ocr-card is-uploaded">
                      <button
                        type="button"
                        className="deed-ktp-preview-trigger"
                        onClick={() => openLightbox(docType)}
                        title={`Click to inspect full-size ${spec.label}`}
                      >
                        <div className="deed-ktp-thumb">
                          {docIsPdf ? (
                            <span className="r1-file-badge pdf deed-doc-badge">PDF</span>
                          ) : docIsImage ? (
                            <img src={fileUrl} alt={fileName || `${spec.label} preview`} />
                          ) : (
                            <span className="r1-file-badge doc deed-doc-badge">{docBadge.label}</span>
                          )}
                        </div>
                        <div>
                          <strong>{fileName || spec.defaultFileName}</strong>
                          <small className="deed-ktp-uploaded-note">
                            <CheckCircle2 size={12} /> {spec.uploadedHint}
                          </small>
                        </div>
                      </button>
                      {!editorLocked && (
                        <button
                          type="button"
                          className="button small"
                          onClick={() => fileInputRefs.current[docType]?.click()}
                        >
                          Scan again
                        </button>
                      )}
                    </div>
                  ) : (
                    <div className="deed-ktp-ocr-card">
                      <div className="deed-ktp-ocr-left">
                        <span className="r1-file-badge img deed-doc-badge">{spec.badge}</span>
                        <div>
                          <strong>{spec.emptyTitle}</strong>
                          <small>{spec.emptyHint} Accepted: {docAcceptLabel}.</small>
                        </div>
                      </div>
                      {!editorLocked && (
                        <button
                          type="button"
                          className="button small"
                          onClick={() => fileInputRefs.current[docType]?.click()}
                        >
                          <Upload size={13} />
                          {spec.uploadBtn}
                        </button>
                      )}
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        )}

        <div className="deed-drawer-person-form" style={{marginTop: 6}}>
          <Fields
            fields={identityFields}
            value={formValue}
            section="Shareholders & Management"
            ruleSection={FORM_SECTION.STAKEHOLDERS}
            disabled={editorLocked}
            onChange={handleFieldChange}
            customErrors={customErrors}
          />
        </div>
      </div>

      <div className="deed-person-detail-inline-actions">
        <button type="button" className="button" disabled={saving} onClick={onCancel}>
          Cancel
        </button>
        {!editorLocked && (
          <button
            type="button"
            className="button primary"
            disabled={shareExceeded || hasAnyScanning || saving}
            onClick={handleDoneClick}
          >
            {saving ? 'Saving...' : 'Save stakeholder'}
          </button>
        )}
      </div>

      {/* Full-size dark document Lightbox preview */}
      {activeLightboxSpec &&
        activeLightboxUrl &&
        createPortal(
          <div
            className="deed-lightbox-backdrop"
            role="dialog"
            aria-modal="true"
            aria-label={`${activeLightboxSpec.label} full preview`}
            onClick={() => setLightboxDoc(null)}
          >
            <div className="deed-lightbox-shell" onClick={e => e.stopPropagation()}>
              <header className="deed-lightbox-head">
                <div className="deed-lightbox-meta">
                  <strong>{activeLightboxFileName}</strong>
                  <small>
                    {activeLightboxSpec.label}, {displayName}
                  </small>
                </div>
                <div className="deed-lightbox-controls">
                  {activeLightboxIsImage && (
                    <>
                      <button
                        type="button"
                        className="deed-lightbox-btn"
                        aria-label="Zoom out"
                        onClick={() => setZoom(z => Math.max(0.5, Number((z - 0.25).toFixed(2))))}
                      >
                        <ZoomOut size={14} />
                      </button>
                      <span className="deed-lightbox-zoom">{Math.round(zoom * 100)}%</span>
                      <button
                        type="button"
                        className="deed-lightbox-btn"
                        aria-label="Zoom in"
                        onClick={() => setZoom(z => Math.min(3, Number((z + 0.25).toFixed(2))))}
                      >
                        <ZoomIn size={14} />
                      </button>
                      <button
                        type="button"
                        className="deed-lightbox-btn"
                        onClick={() => setRotation(r => (r + 90) % 360)}
                      >
                        <RotateCw size={13} />
                        <span>Rotate</span>
                      </button>
                    </>
                  )}
                  <a
                    className="deed-lightbox-btn"
                    href={activeLightboxUrl}
                    download={activeLightboxFileName}
                    target="_blank"
                    rel="noreferrer"
                  >
                    <Download size={13} />
                    <span>Download</span>
                  </a>
                  <button
                    type="button"
                    className="deed-lightbox-btn icon-only"
                    aria-label="Close preview"
                    onClick={() => setLightboxDoc(null)}
                  >
                    <X size={15} />
                  </button>
                </div>
              </header>
              <div className="deed-lightbox-stage">
                {activeLightboxIsPdf ? (
                  <iframe
                    src={activeLightboxUrl}
                    title={`${activeLightboxSpec.label} Full Preview`}
                    className="deed-lightbox-iframe"
                  />
                ) : activeLightboxIsImage ? (
                  <div className="deed-lightbox-img-wrap">
                    <img
                      src={activeLightboxUrl}
                      alt={activeLightboxFileName}
                      style={{
                        transform: `scale(${zoom}) rotate(${rotation}deg)`,
                      }}
                    />
                  </div>
                ) : (
                  <div style={{textAlign: 'center', color: '#e2e8f0', padding: 32}}>
                    <strong style={{display: 'block', marginBottom: 8}}>
                      {activeLightboxFileName} ({activeLightboxBadge.label})
                    </strong>
                    <span style={{fontSize: 13, color: '#94a3b8'}}>
                      Preview is not available for {activeLightboxBadge.label} files. Use Download above.
                    </span>
                  </div>
                )}
              </div>
            </div>
          </div>,
          document.body,
        )}
    </div>
  );
}
