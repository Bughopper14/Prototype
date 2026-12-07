/** Step 2 ("More") of DeedEditorModal: ID-type switched inline OCR cards (KTP+NPWP or Passport+KITAS), lightbox preview & all Stakeholder fields. */
import {DocumentPreviewPanel} from '@/modules/crm/fap/legal/components/legal-editor/DocumentPreviewPanel';
import {useLegalEditorContext} from '@/modules/crm/fap/legal/components/legal-editor/LegalEditorContext';
import {clearDocScanData, mergeExtractedDoc} from '@/modules/crm/fap/legal/lib/stakeholder-doc-ocr';
import {isStakeholderValueEmpty, stakeholderMissingFields} from '@/modules/crm/fap/legal/lib/stakeholder-validation';
import {
  applyForeignAddress,
  FOREIGN_REGION_KEYS,
  normalizeStakeholderIdType,
  prepareStakeholderRecord,
} from '@/modules/crm/fap/legal/lib/stakeholder-values';
import type {StakeholderDocType} from '@/modules/crm/fap/legal/lib/types';
import {
  extractKitasTextFromImage,
  extractKtpTextFromImage,
  extractNpwpTextFromImage,
  extractPassportTextFromImage,
  IdOcrScanError,
} from '@/modules/crm/ocr/lib/id-documents/extract';
import {calculateAgeYearsMonths} from '@/shared/lib/format';
import {
  WILAYAH_HINT_KEYS,
  detectedRegionHint,
  resolveWilayahUpwards,
  snapWilayahToMaster,
  useMandatoryRules,
  useMasterData,
} from '@/shared/master-data';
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
import {ChevronLeft, IdCard, Upload} from 'lucide-react';
import {useEffect, useMemo, useRef, useState} from 'react';
import {createPortal} from 'react-dom';
import {formatPercent} from '@/shared/lib/format';

const ROLE_FIELD_KEYS = new Set([
  'representativeType',
  'positions',
  'stakeholderType',
  'signatory',
  'sharePercentage',
  'depositedCapital',
  'primaryCapital',
]);

/** Replaces NPWP upload metadata and latest NPWP number (cleared if unreadable) without overwriting KTP identity fields. */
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
    idNumberSecondary: npwpNum,
    taxId: npwpNum,
    npwp: npwpNum,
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
    emptyHint: 'Upload a KTP photo, then compare it with the filled fields.',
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

type ScanningDocState = {name: string; mime?: string; previewUrl?: string; isPdf?: boolean};
type ScanErrorState = {
  title: string;
  message: string;
  fileName?: string;
  mime?: string;
  previewDataUrl?: string;
  isPdf?: boolean;
};

export function DeedEditorStepPersonDetail({
  personIndex,
  person,
  allPeople,
  onChangePerson,
  onDone,
  onCancel,
  footerHost,
}: {
  personIndex: number;
  person: any;
  allPeople: any[];
  onChangePerson: (next: any) => void;
  onDone: (nextPerson: any) => Promise<boolean | void> | boolean | void;
  onCancel: () => void;
  footerHost?: HTMLElement | null;
}) {
  const {application, editorLocked, setFormError, notify} = useLegalEditorContext();
  const mandatoryRules = useMandatoryRules();
  const master = useMasterData();

  const allowedTypesFor = (docType: StakeholderDocType) =>
    acceptedFileTypesForIdentityDocument(
      master.documents,
      docType.toLowerCase(),
      true,
      application?.documentChecks,
    ).allowedTypes;

  const stepRootRef = useRef<HTMLDivElement | null>(null);
  const fileInputRefs = useRef<Partial<Record<StakeholderDocType, HTMLInputElement | null>>>({});
  const scanRunIdsRef = useRef<Partial<Record<StakeholderDocType, number>>>({});
  /** A scanned KTP writes the printed region names: snap them to master items (misread ones too) so the dropdowns can show them. */
  const snapRegions = (record: any) => resolveWilayahUpwards(snapWilayahToMaster(record, master), master);
  const latestPersonRef = useRef<any>(person);

  const curVal = useMemo(() => applyForeignAddress(person || {}), [person]);
  latestPersonRef.current = curVal;

  const [scanningDocs, setScanningDocs] = useState<Partial<Record<StakeholderDocType, ScanningDocState>>>({});
  const [scanErrors, setScanErrors] = useState<Partial<Record<StakeholderDocType, ScanErrorState>>>({});
  const [previewDoc, setPreviewDoc] = useState<StakeholderDocType | null>(null);
  const [saving, setSaving] = useState(false);
  /** Region names as the scan printed them (screen state only, never saved): shown as a hint under the region dropdowns. */
  const [detectedRegions, setDetectedRegions] = useState<Record<string, string>>({});
  const [missingPrompt, setMissingPrompt] = useState<{key: string; label: string; seq: number} | null>(null);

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

  const handleFieldChange = (val: any) => {
    // a foreigner is identified by a passport or KITAS: choosing Foreign switches the ID type (the address is then "Others"); choosing Indonesian switches it back
    let changed = val;
    if (val.citizenship !== curVal.citizenship) {
      if (val.citizenship === 'FOREIGN' && normalizeStakeholderIdType(val.idType, val) === 'KTP_NPWP') changed = {...val, idType: 'PASSPORT_KITAS'};
      else if (val.citizenship === 'INDONESIAN' && normalizeStakeholderIdType(val.idType, val) === 'PASSPORT_KITAS') changed = {...val, idType: 'KTP_NPWP'};
    }
    const next = applyForeignAddress(changed, curVal);
    // a region dropdown changed by hand no longer needs the hint of the scan
    setDetectedRegions(prev => {
      const stale = WILAYAH_HINT_KEYS.filter(k => prev[k] !== undefined && next[k] !== curVal[k]);
      if (!stale.length) return prev;
      const rest = {...prev};
      for (const k of stale) delete rest[k];
      return rest;
    });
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
      setPreviewDoc(null);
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

  const fieldCustomErrors: Record<string, string> = {
    ...(shareExceeded
      ? {
          sharePercentage: `Total shares exceed 100% (${roundedTotal.toFixed(2)}%). Max available: ${maxAvailable.toFixed(2)}%.`,
        }
      : {}),
    ...(missingPrompt ? {[missingPrompt.key]: `${missingPrompt.label} must be filled`} : {}),
  };

  const foreign = activeIdGroup === 'PASSPORT_KITAS' && curVal.citizenship === 'FOREIGN';

  const regionHints: Record<string, React.ReactNode> = {};
  if (!foreign) {
    const lists: Record<string, string> = {province: 'province', cityRegency: 'city', district: 'district', village: 'village'};
    for (const k of WILAYAH_HINT_KEYS) {
      const selected = master[lists[k]]?.find((x: any) => x.value === curVal[k])?.name;
      const text = detectedRegionHint(detectedRegions[k], selected);
      if (text) regionHints[k] = <div className="muted">{text}</div>;
    }
  }

  const mappedFields = stakeholderFields.map(f => {
    if (f.key === 'idType') {
      return {
        ...f,
        label: 'ID type',
        options: ['KTP_NPWP', 'PASSPORT_KITAS'],
        optionLabels: {KTP_NPWP: 'KTP - NPWP', PASSPORT_KITAS: 'PASSPORT - KITAS'},
      };
    }
    if (f.key === 'idNumber') {
      return {
        ...f,
        label:
          activeIdGroup === 'KTP_NPWP'
            ? 'KTP number (NIK)'
            : activeIdGroup === 'PASSPORT_KITAS'
              ? 'Passport number'
              : 'ID number (KTP / Passport)',
      };
    }
    if (f.key === 'idNumberSecondary') {
      return {
        ...f,
        label:
          activeIdGroup === 'KTP_NPWP'
            ? 'NPWP number'
            : activeIdGroup === 'PASSPORT_KITAS'
              ? 'KITAS number'
              : 'NPWP / KITAS number',
      };
    }
    if (foreign && FOREIGN_REGION_KEYS.includes(f.key)) {
      return {...f, master: false, required: false, locked: true};
    }
    return f;
  });

  // ID type sits right after Primary Capital (beside it) so it is seen before the identity cards it controls
  const roleFields = [
    ...mappedFields.filter(f => ROLE_FIELD_KEYS.has(f.key)),
    ...mappedFields.filter(f => f.key === 'idType'),
  ];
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
          fileName: f.name,
        },
      }));
      notify?.(msg, 'error');
      return;
    }

    const runId = (scanRunIdsRef.current[docType] || 0) + 1;
    scanRunIdsRef.current[docType] = runId;
    // the preview opens at once and follows this slot: the new file replaces the old one when the scan is done
    setPreviewDoc(docType);

    const isPdf = isPdfAsset('', f.name, f.type);
    const isImage = !isPdf && isImageDocumentFile(f.name, f.type);
    let previewUrl = '';
    if (isImage || isPdf) {
      try {
        previewUrl = URL.createObjectURL(f);
      } catch {}
    }

    setScanErrors(prev => {
      const next = {...prev};
      delete next[docType];
      return next;
    });
    setScanningDocs(prev => ({...prev, [docType]: {name: f.name, mime: f.type, previewUrl, isPdf}}));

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
      const printed = spec.merge(base, extracted, dataUrl, f);
      const merged = applyForeignAddress(snapRegions(printed), base);
      // the names the scan wrote, before they were snapped to the master list
      setDetectedRegions(prev => {
        const nextHints = {...prev};
        for (const k of WILAYAH_HINT_KEYS) {
          if (printed[k] === base[k]) continue;
          if (printed[k]) nextHints[k] = String(printed[k]);
          else delete nextHints[k];
        }
        return nextHints;
      });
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
      if (err?.code === 'PHOTO_UNCLEAR') {
        const base = latestPersonRef.current || curVal;
        const cleared = applyForeignAddress(clearDocScanData(base, docType), base);
        onChangePerson(cleared);
        // the region fields were emptied: the hints of an earlier scan no longer describe them
        setDetectedRegions(prev => {
          const rest = {...prev};
          for (const k of WILAYAH_HINT_KEYS) if (cleared[k] !== base[k]) delete rest[k];
          return rest;
        });
      }
      setScanErrors(prev => ({
        ...prev,
        [docType]: {
          title,
          message,
          fileName: f.name,
          mime: f.type,
          previewDataUrl: dataUrl || undefined,
          isPdf,
        },
      }));
      notify?.(message, 'error');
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

  const orderedFields = [...roleFields, ...identityFields];

  useEffect(() => {
    setMissingPrompt(null);
  }, [personIndex, person?.id]);

  useEffect(() => {
    if (missingPrompt && !isStakeholderValueEmpty(missingPrompt.key, curVal?.[missingPrompt.key])) {
      setMissingPrompt(null);
    }
  }, [missingPrompt, curVal]);

  useEffect(() => {
    if (!missingPrompt?.key) return;
    const labelEl = stepRootRef.current?.querySelector<HTMLElement>(
      `[data-field="${CSS.escape(missingPrompt.key)}"]`,
    );
    if (!labelEl) return;
    labelEl.scrollIntoView({behavior: 'smooth', block: 'center', inline: 'nearest'});
    const control = labelEl.querySelector<HTMLElement>(
      'input:not([disabled]):not([readonly]), textarea:not([disabled]), select:not([disabled]), button.crm-clearable-select:not([disabled])',
    );
    const raf = window.requestAnimationFrame(() => {
      control?.focus({preventScroll: true});
    });
    return () => window.cancelAnimationFrame(raf);
  }, [missingPrompt?.key, missingPrompt?.seq]);

  const handleDoneClick = async () => {
    if (saving || hasAnyScanning) return;
    setFormError('');
    const prepared = prepareStakeholderRecord(curVal);
    if (shareExceeded) {
      stepRootRef.current
        ?.querySelector<HTMLElement>('[data-field="sharePercentage"]')
        ?.scrollIntoView({behavior: 'smooth', block: 'center', inline: 'nearest'});
      return;
    }
    const missing = stakeholderMissingFields({
      valToSave: prepared,
      fields: orderedFields,
      mandatoryRules,
    });
    if (missing.length > 0) {
      const orderIdx = new Map(orderedFields.map((f, idx) => [f.key, idx]));
      const sorted = [...missing].sort((a, b) => {
        const elA = stepRootRef.current?.querySelector<HTMLElement>(`[data-field="${CSS.escape(a.key)}"]`);
        const elB = stepRootRef.current?.querySelector<HTMLElement>(`[data-field="${CSS.escape(b.key)}"]`);
        if (elA && elB) {
          const rA = elA.getBoundingClientRect();
          const rB = elB.getBoundingClientRect();
          const topDiff = Math.round(rA.top - rB.top);
          if (Math.abs(topDiff) > 4) return topDiff;
          const leftDiff = Math.round(rA.left - rB.left);
          if (Math.abs(leftDiff) > 4) return leftDiff;
        }
        return (orderIdx.get(a.key) ?? 0) - (orderIdx.get(b.key) ?? 0);
      });
      const first = sorted[0];
      setMissingPrompt(prev => ({key: first.key, label: first.label, seq: (prev?.seq || 0) + 1}));
      return;
    }
    setMissingPrompt(null);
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

  /** The photo of a slot as it is right now: the one being scanned, the unreadable one, or the stored file. */
  const previewFor = (docType: StakeholderDocType) => {
    const spec = DOC_SPECS[docType];
    const scanning = scanningDocs[docType];
    const scanErr = scanErrors[docType];
    const url = scanning?.previewUrl || scanErr?.previewDataUrl || String(curVal[spec.urlKey] || '');
    if (!url) return null;
    return {
      label: spec.label,
      url,
      fileName: scanning?.name || scanErr?.fileName || String(curVal[spec.fileNameKey] || spec.defaultFileName),
      mime: scanning ? scanning.mime || '' : scanErr ? scanErr.mime || '' : String(curVal[spec.mimeKey] || ''),
    };
  };
  const openPreview = (docType: StakeholderDocType) => setPreviewDoc(docType);
  const previewable = visibleDocTypes.filter(dt => previewFor(dt));
  const previewData = previewDoc ? previewFor(previewDoc) : null;
  const previewIdx = previewDoc ? previewable.indexOf(previewDoc) : -1;
  const stepPreview = (dir: number) => {
    if (previewable.length < 2 || previewIdx < 0) return;
    setPreviewDoc(previewable[(previewIdx + dir + previewable.length) % previewable.length]);
  };

  return (
    <div ref={stepRootRef} className="deed-editor-step deed-person-detail-step">
      <div className="deed-person-subbar">
        <button type="button" className="deed-back-link" onClick={onCancel}>
          <ChevronLeft size={14} />
          Back to people
        </button>
        <strong>{displayName}</strong>
        <span className="deed-person-share-pill">{formatPercent(curVal.sharePercentage)}% shares</span>
      </div>

      {/* ROLE ON THIS DEED */}
      <div className="deed-editor-block">
        <span className="deed-drawer-eyebrow" style={{color: '#64748b', marginBottom: 0}}>
          ROLE ON THIS DEED
        </span>
        <div className="deed-drawer-person-form">
          <Fields
            fields={roleFields}
            value={formValue}
            section="Shareholders & Management"
            ruleSection={FORM_SECTION.STAKEHOLDERS}
            disabled={editorLocked}
            onChange={handleFieldChange}
            customErrors={fieldCustomErrors}
            mandatoryHighlightKey={missingPrompt?.key || null}
          />
        </div>
      </div>

      {/* IDENTITY: inline OCR cards (KTP+NPWP or PASSPORT+KITAS) + 2-col identity fields */}
      <div className="deed-editor-block">
        <span className="deed-drawer-eyebrow" style={{color: '#64748b', marginBottom: 0}}>
          IDENTITY
        </span>

        {visibleDocTypes.length === 0 ? (
          <div className="deed-ktp-ocr-card is-empty-hint">
            <div className="deed-ktp-ocr-left">
              <span className="r1-file-badge img">
                <IdCard size={15} />
              </span>
              <div>
                <strong>Select ID type above</strong>
                <small>
                  Choose <strong>KTP - NPWP</strong> or <strong>PASSPORT - KITAS</strong> in the ID type dropdown above to upload and scan identity documents.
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
              // fields the scan read: what the last scan of this document returned (kept on the person until it is scanned again)
              const scanned = (curVal[`${docType.toLowerCase()}Data`] || {}) as Record<string, unknown>;
              const READ_SKIP = new Set(['scan', 'rawText', 'fileUrl', 'fileName', 'documentPath', 'ocrRecordId', 'tempatTglLahir', 'tanggalLahir', 'nama', 'status', 'kewarganegaraan', 'rtRw']);
              const filledCount = Object.entries(scanned).filter(([k, v]) => !READ_SKIP.has(k) && typeof v !== 'object' && String(v ?? '').trim() !== '').length;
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
                          <strong>{scanning.name}</strong>
                          <span className="deed-scan-pill is-reading">{spec.scanningLabel}</span>
                          <small>Keep this photo handy while we fill the form.</small>
                        </div>
                      </div>
                      <div className="deed-scan-actions">
                        {scanning.previewUrl && (
                          <button
                            type="button"
                            className="r1-btn-outline sm is-view"
                            onClick={() =>
                              openPreview(docType)
                            }
                          >
                            View photo
                          </button>
                        )}
                        <button type="button" className="deed-scan-link" onClick={() => handleCancelScan(docType)}>
                          Cancel
                        </button>
                      </div>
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
                          <strong>{scanErr.fileName || fileName || spec.defaultFileName}</strong>
                          <span className="deed-scan-pill is-unclear">{scanErr.title}</span>
                          <small>{scanErr.message}</small>
                        </div>
                      </div>
                      <div className="deed-scan-actions">
                        {scanErr.previewDataUrl && (
                          <button
                            type="button"
                            className="r1-btn-outline sm is-view"
                            onClick={() =>
                              openPreview(docType)
                            }
                          >
                            View photo
                          </button>
                        )}
                        {!editorLocked && (
                          <button
                            type="button"
                            className="deed-scan-link"
                            onClick={() => fileInputRefs.current[docType]?.click()}
                          >
                            Try again
                          </button>
                        )}
                      </div>
                    </div>
                  ) : fileUrl ? (
                    <div className="deed-ktp-ocr-card is-uploaded">
                      <div className="deed-ktp-ocr-left">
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
                          <span className="deed-scan-pill is-done">
                            {filledCount > 0
                              ? `OCR complete, ${filledCount} field${filledCount === 1 ? '' : 's'} filled`
                              : 'Uploaded'}
                          </span>
                          <small>Compare the photo with the fields below before saving.</small>
                        </div>
                      </div>
                      <div className="deed-scan-actions">
                        <button
                          type="button"
                          className="r1-btn-outline sm is-view"
                          onClick={() => openPreview(docType)}
                        >
                          View photo
                        </button>
                        {!editorLocked && (
                          <button
                            type="button"
                            className="deed-scan-link"
                            onClick={() => fileInputRefs.current[docType]?.click()}
                          >
                            Scan again
                          </button>
                        )}
                      </div>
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
                          className="r1-btn-outline sm"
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
            customErrors={fieldCustomErrors}
            customFieldFooters={regionHints}
            mandatoryHighlightKey={missingPrompt?.key || null}
          />
        </div>
      </div>

      {(() => {
        const actionsBar = (
          <div className="deed-drawer-foot-inner">
            <button type="button" className="r1-btn-outline" disabled={saving} onClick={onCancel}>
              Cancel
            </button>
            {!editorLocked && (
              <button
                type="button"
                className="r1-btn-navy"
                disabled={shareExceeded || hasAnyScanning || saving}
                onClick={handleDoneClick}
              >
                {saving ? 'Saving...' : 'Save stakeholder'}
              </button>
            )}
          </div>
        );
        return footerHost ? (
          createPortal(actionsBar, footerHost)
        ) : (
          <div className="deed-person-detail-inline-actions">{actionsBar}</div>
        );
      })()}

      {previewDoc && previewData && (
        <DocumentPreviewPanel
          title={`${previewData.label} photo`}
          fileName={previewData.fileName}
          mime={previewData.mime}
          url={previewData.url}
          hint="Compare the photo with the fields on the right."
          drawerWidth={620}
          onClose={() => setPreviewDoc(null)}
          onPrev={previewable.length > 1 ? () => stepPreview(-1) : undefined}
          onNext={previewable.length > 1 ? () => stepPreview(1) : undefined}
          position={previewable.length > 1 ? `${previewIdx + 1} of ${previewable.length}` : undefined}
        />
      )}
    </div>
  );
}
