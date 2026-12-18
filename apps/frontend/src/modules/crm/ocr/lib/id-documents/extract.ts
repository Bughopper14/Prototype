/** Sends an ID image to the OCR service and parses the result per document type. */
import {api} from '@/shared/lib/api';
import {normalizeBirthDate} from '@/shared/lib/dates';
import {isImageDocumentFile} from '@liugong/shared';
import {parseKitasText} from './parse-kitas';
import {parseKtpText} from './parse-ktp';
import {parseNpwpText} from './parse-npwp';
import {parsePassportText, resolveGender} from './parse-passport';
import {IdScan, ParsedKitasData, ParsedKtpData, ParsedNpwpData, ParsedPassportData} from './types';

export type IdDocKind = 'ktp' | 'passport' | 'npwp' | 'kitas';

export type ScanQuality = {
  box_count?: number;
  avg_confidence?: number | null;
};

export type IdOcrErrorCode = 'WRONG_DOCUMENT_TYPE' | 'PHOTO_UNCLEAR' | 'OCR_FAILED';

export class IdOcrScanError extends Error {
  code: IdOcrErrorCode;
  title: string;

  constructor(code: IdOcrErrorCode, message: string, title?: string) {
    super(message);
    this.name = 'IdOcrScanError';
    this.code = code;
    this.title =
      title ||
      (code === 'WRONG_DOCUMENT_TYPE'
        ? 'Wrong document'
        : code === 'OCR_FAILED'
          ? 'Could not scan file'
          : 'Photo is unclear');
  }
}

const DOC_DISPLAY_NAME: Record<IdDocKind, string> = {
  ktp: 'KTP',
  npwp: 'NPWP',
  passport: 'Passport',
  kitas: 'KITAS',
};

function unclearDocError(docType: IdDocKind) {
  return new IdOcrScanError(
    'PHOTO_UNCLEAR',
    `Couldn't read the ${DOC_DISPLAY_NAME[docType]}. Try a sharper photo, or fill the fields below manually.`,
    'Photo is unclear',
  );
}

/**
 * Fast client-side check for image files (non-PDF): catches corrupted images, tiny pixelated
 * thumbnails, completely blank images, and severely smeared/out-of-focus photos before upload.
 */
export async function checkImageClarityBeforeOcr(file: File, docType: IdDocKind): Promise<void> {
  const isPdf = file.type === 'application/pdf' || file.name.toLowerCase().endsWith('.pdf');
  if (isPdf || !isImageDocumentFile(file.name, file.type)) return;
  const lowerName = file.name.toLowerCase();
  if (/\.(heic|heif|tif|tiff)$/i.test(lowerName) || /image\/(heic|heif|tiff)/i.test(file.type)) return;
  if (typeof window === 'undefined' || typeof Image === 'undefined') return;

  const objectUrl = URL.createObjectURL(file);
  try {
    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const el = new Image();
      el.onload = () => resolve(el);
      el.onerror = () => reject(unclearDocError(docType));
      el.src = objectUrl;
    });

    const nw = img.naturalWidth || 0;
    const nh = img.naturalHeight || 0;
    if (Math.min(nw, nh) < 80 || Math.max(nw, nh) < 180) {
      throw unclearDocError(docType);
    }

    const maxSide = 400;
    const scale = Math.min(1, maxSide / Math.max(nw, nh));
    const cw = Math.max(1, Math.round(nw * scale));
    const ch = Math.max(1, Math.round(nh * scale));
    const canvas = document.createElement('canvas');
    canvas.width = cw;
    canvas.height = ch;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    ctx.drawImage(img, 0, 0, cw, ch);

    const {data} = ctx.getImageData(0, 0, cw, ch);
    const totalPixels = cw * ch;
    const lum = new Float32Array(totalPixels);
    let sum = 0;
    for (let i = 0, p = 0; p < totalPixels; i += 4, p++) {
      const y = 0.299 * data[i] + 0.587 * data[i + 1] + 0.114 * data[i + 2];
      lum[p] = y;
      sum += y;
    }

    const mean = sum / totalPixels;
    let sqDiff = 0;
    for (let p = 0; p < totalPixels; p++) {
      const diff = lum[p] - mean;
      sqDiff += diff * diff;
    }
    const stdDev = Math.sqrt(sqDiff / totalPixels);
    if (stdDev < 6) {
      throw unclearDocError(docType);
    }

    // Check top-edge Laplacian sharpness on interior pixels (avoids false positives on flat backgrounds)
    if (cw >= 12 && ch >= 12) {
      const edgeScores: number[] = [];
      for (let y = 1; y < ch - 1; y += 2) {
        const row = y * cw;
        for (let x = 1; x < cw - 1; x += 2) {
          const idx = row + x;
          const lap = Math.abs(4 * lum[idx] - lum[idx - 1] - lum[idx + 1] - lum[idx - cw] - lum[idx + cw]);
          edgeScores.push(lap);
        }
      }
      if (edgeScores.length > 20) {
        edgeScores.sort((a, b) => a - b);
        const p98 = edgeScores[Math.floor(edgeScores.length * 0.98)] ?? 0;
        if (p98 < 7) {
          throw unclearDocError(docType);
        }
      }
    }
  } finally {
    URL.revokeObjectURL(objectUrl);
  }
}

/** Verifies OCR output actually contains readable identity data for the requested document type. */
export function assertIdExtractionReadable(
  docType: IdDocKind,
  parsed: any,
  quality?: ScanQuality,
): void {
  const boxCount = quality?.box_count;
  const avgConf = quality?.avg_confidence;
  if (boxCount === 0) {
    throw unclearDocError(docType);
  }
  if (typeof boxCount === 'number' && boxCount > 0 && typeof avgConf === 'number' && avgConf < 0.45) {
    throw unclearDocError(docType);
  }

  if (docType === 'npwp') {
    const npwpDigits = String(parsed?.rawNpwp || parsed?.npwpNumber || '').replace(/\D/g, '');
    if (npwpDigits.length < 15 || npwpDigits.length > 16) {
      throw unclearDocError('npwp');
    }
    return;
  }

  if (docType === 'ktp') {
    const nikDigits = String(parsed?.nik || '').replace(/\D/g, '');
    const nameAlpha = String(parsed?.nama || '').replace(/[^A-Za-z]/g, '');
    const otherCoreCount = [
      parsed?.alamat,
      parsed?.tanggalLahir || parsed?.dateOfBirth,
      parsed?.tempatLahir,
      parsed?.province,
      parsed?.cityRegency || parsed?.city,
      parsed?.kecamatan || parsed?.district,
      parsed?.kelDesa || parsed?.village,
      parsed?.pekerjaan,
      parsed?.agama,
    ].filter(v => String(v || '').trim().length >= 2).length;

    const hasValidNik = nikDigits.length >= 14;
    const hasRichFallback = nameAlpha.length >= 3 && otherCoreCount >= 3;
    if (!hasValidNik && !hasRichFallback) {
      throw unclearDocError('ktp');
    }
    return;
  }

  if (docType === 'passport') {
    const passChars = String(parsed?.passportNumber || '').replace(/[^A-Za-z0-9]/g, '');
    const nameAlpha = String(parsed?.fullName || parsed?.surname || parsed?.givenNames || '').replace(
      /[^A-Za-z]/g,
      '',
    );
    const hasIdentity =
      nameAlpha.length >= 3 || Boolean(parsed?.dateOfBirth || parsed?.countryCode || parsed?.mrzLine2);
    if (passChars.length < 5 || !hasIdentity) {
      throw unclearDocError('passport');
    }
    return;
  }

  if (docType === 'kitas') {
    const permitChars = String(parsed?.permitNumber || '').replace(/[^A-Za-z0-9]/g, '');
    const nioraChars = String(parsed?.niora || '').replace(/[^A-Za-z0-9]/g, '');
    const nameAlpha = String(parsed?.nama || '').replace(/[^A-Za-z]/g, '');
    const hasPermitOrNiora = permitChars.length >= 5 || nioraChars.length >= 6;
    const hasIdentity =
      nameAlpha.length >= 3 ||
      Boolean(parsed?.dateOfBirth || parsed?.tanggalLahir || parsed?.kewarganegaraan);
    if (!hasPermitOrNiora || !hasIdentity) {
      throw unclearDocError('kitas');
    }
  }
}

function dataUrlToBlob(dataUrl: string): Blob {
  const parts = dataUrl.split(',');
  const mime = parts[0].match(/:(.*?);/)?.[1] || 'image/jpeg';
  const bstr = atob(parts[1]);
  let n = bstr.length;
  const u8arr = new Uint8Array(n);
  while (n--) {
    u8arr[n] = bstr.charCodeAt(n);
  }
  return new Blob([u8arr], {type: mime});
}

// -------------------------------------------------------------
// Unified Scanner Caller
// -------------------------------------------------------------
/** What a scan belongs to: the stored copy is named after them, and the server also adds it to the document checklist of that application. */
export type ScanMeta = {
  applicationId?: string;
  stakeholderId?: string;
  subType?: string;
  /** When true, blurry/unreadable photos and scan errors throw IdOcrScanError instead of returning empty data. */
  strict?: boolean;
};

export async function extractIdDocumentFromImage(
  fileOrInput: File | Blob | string,
  docType: IdDocKind = 'ktp',
  fileName?: string,
  meta?: ScanMeta,
): Promise<{
  docType: string;
  data: any;
  rawText: string;
  scan?: IdScan;
  quality?: ScanQuality;
  ocrSkipped?: boolean;
}> {
  if (meta?.strict && typeof File !== 'undefined' && fileOrInput instanceof File) {
    await checkImageClarityBeforeOcr(fileOrInput, docType);
  }

  try {
    const uploadPayload = new FormData();
    if (typeof fileOrInput === 'string') {
      if (fileOrInput.startsWith('data:')) {
        const b = dataUrlToBlob(fileOrInput);
        uploadPayload.append('file', b, fileName || `${docType}_scan.jpg`);
      } else {
        uploadPayload.append('file', new Blob([fileOrInput]), fileName || `${docType}_scan.txt`);
      }
    } else if (fileOrInput instanceof File) {
      uploadPayload.append('file', fileOrInput);
    } else if (fileOrInput instanceof Blob) {
      uploadPayload.append('file', fileOrInput, fileName || `${docType}_scan.jpg`);
    }
    uploadPayload.append('doc_type', docType);
    if (meta?.subType) uploadPayload.append('sub_type', meta.subType);
    if (meta?.applicationId) uploadPayload.append('application_id', meta.applicationId);
    if (meta?.stakeholderId) uploadPayload.append('stakeholder_id', meta.stakeholderId);

    const res = await api('/ocr/scan', 'POST', uploadPayload);
    if (res?.ocrSkipped || res?.status === 'ocr_skipped') {
      return {
        docType: res.doc_type || docType,
        data: res.data || {},
        rawText: '',
        ocrSkipped: true,
        scan: {
          docType: String(res.doc_type || docType).toLowerCase(),
          data: res.data || {},
          fileName: res.file_name || null,
          documentPath: res.document_path || null,
          tempKey: res.temp_key || null,
        },
      };
    }
    if (res && res.data) {
      const d = res.data;
      return {
        docType: res.doc_type || docType,
        data: d,
        rawText: typeof d === 'string' ? d : JSON.stringify(d, null, 2),
        quality: res.quality,
        scan: {
          docType: String(res.doc_type || docType).toLowerCase(),
          data: d,
          fileName: res.file_name || null,
          documentPath: res.document_path || null,
          tempKey: res.temp_key || null,
        },
      };
    }
    if (meta?.strict) {
      throw unclearDocError(docType);
    }
  } catch (err: any) {
    if (err instanceof IdOcrScanError) throw err;
    if (err?.code === 'WRONG_DOCUMENT_TYPE') {
      throw new IdOcrScanError('WRONG_DOCUMENT_TYPE', err.message || 'Wrong document type.', 'Wrong document');
    }
    if (err?.status >= 400 && err?.status < 500) {
      throw new IdOcrScanError('OCR_FAILED', err.message || 'Uploaded file was rejected.', 'Unsupported file');
    }
    if (meta?.strict) {
      const msg = String(err?.message || '');
      if (err?.code === 'OCR_BUSY' || /connect|unavailable|network/i.test(msg)) {
        throw new IdOcrScanError('OCR_FAILED', msg || 'Could not reach OCR service. Try again.');
      }
      throw unclearDocError(docType);
    }
    console.warn(`[${docType.toUpperCase()} OCR] Scan error:`, err);
  }

  // Fallback to local regex if string was passed
  if (typeof fileOrInput === 'string' && !fileOrInput.startsWith('data:')) {
    if (docType === 'passport')
      return {docType: 'passport', data: parsePassportText(fileOrInput), rawText: fileOrInput};
    if (docType === 'npwp') return {docType: 'npwp', data: parseNpwpText(fileOrInput), rawText: fileOrInput};
    if (docType === 'kitas')
      return {docType: 'kitas', data: parseKitasText(fileOrInput), rawText: fileOrInput};
    return {docType: 'ktp', data: parseKtpText(fileOrInput), rawText: fileOrInput};
  }

  return {
    docType,
    data: {},
    rawText: '',
  };
}

export async function extractKtpTextFromImage(
  fileOrInput: File | Blob | string,
  fileName?: string,
  meta?: ScanMeta,
): Promise<ParsedKtpData> {
  const res = await extractIdDocumentFromImage(fileOrInput, 'ktp', fileName, {subType: 'KTP', ...meta});
  const d = res.data || {};
  const sLower = String(d.marital_status || '').toLowerCase();
  const isSingle = sLower.includes('belum') || sLower.includes('tidak') || sLower.includes('single');
  const isMarried =
    !isSingle && (sLower.includes('kawin') || sLower.includes('nikah') || sLower.includes('married'));
  const isDivorced = sLower.includes('cerai') || sLower.includes('divorced') || sLower.includes('widowed');
  const resolvedMarital = isSingle ? 'SINGLE' : isMarried ? 'MARRIED' : isDivorced ? 'DIVORCED' : '';

  const parsed: ParsedKtpData = {
    scan: res.scan,
    nik: d.id_number,
    nama: d.full_name,
    firstName: d.first_name,
    middleName: d.middle_name,
    lastName: d.last_name,
    tempatLahir: d.place_of_birth,
    tanggalLahir: normalizeBirthDate(d.date_of_birth) || d.date_of_birth,
    dateOfBirth: normalizeBirthDate(d.date_of_birth) || d.date_of_birth,
    tempatTglLahir: [d.place_of_birth, d.date_of_birth].filter(Boolean).join(', '),
    gender: d.gender === 'FEMALE' ? 'FEMALE' : d.gender === 'MALE' ? 'MALE' : undefined,
    golonganDarah: d.blood_type,
    status: resolvedMarital,
    maritalStatus: resolvedMarital,
    kewarganegaraan: d.citizenship || undefined,
    citizenship: String(d.citizenship || '')
      .toUpperCase()
      .includes('WNA')
      ? 'WNA'
      : String(d.citizenship || '')
            .toUpperCase()
            .includes('WNI')
        ? 'WNI'
        : undefined,
    alamat: d.address,
    rtRw: d.rt || d.rw ? `${d.rt || ''}/${d.rw || ''}` : '',
    rt: d.rt,
    rw: d.rw,
    kelDesa: d.village,
    village: d.village,
    kecamatan: d.district,
    district: d.district,
    province: d.province,
    cityRegency: d.city,
    city: d.city,
    kodePos: d.postal_code,
    postalCode: d.postal_code,
    agama: d.religion,
    pekerjaan: d.occupation,
    berlaku_hingga: d.valid_until || 'SEUMUR HIDUP',
    rawText: res.rawText || '',
  };
  if (meta?.strict && !res.ocrSkipped) {
    assertIdExtractionReadable('ktp', parsed, res.quality);
  }
  return parsed;
}

export async function extractPassportTextFromImage(
  fileOrInput: File | Blob | string,
  fileName?: string,
  meta?: ScanMeta,
): Promise<ParsedPassportData> {
  const res = await extractIdDocumentFromImage(fileOrInput, 'passport', fileName, {subType: 'PASSPORT', ...meta});
  const d = res.data || {};
  const resolvedGen =
    resolveGender(d.gender) || resolveGender(d.jenis_kelamin) || resolveGender(d.sex) || undefined;
  const parsed: ParsedPassportData = {
    scan: res.scan,
    passportNumber: d.passport_number || d.passportNumber,
    countryCode: d.country_code || d.countryCode,
    countryName: d.country_name || d.countryName || d.nationality,
    fullName: d.nama || d.fullName,
    surname: d.surname,
    givenNames: d.given_names || d.givenNames,
    nationality: d.nationality || d.country_name,
    dateOfBirth: normalizeBirthDate(d.tanggal_lahir || d.dateOfBirth) || undefined,
    placeOfBirth: d.tempat_lahir || d.placeOfBirth,
    gender: resolvedGen,
    issueDate:
      normalizeBirthDate(d.tanggal_pengeluaran || d.issueDate) || d.tanggal_pengeluaran || d.issueDate,
    expiryDate: normalizeBirthDate(d.tanggal_berlaku || d.expiryDate) || d.tanggal_berlaku || d.expiryDate,
    issuingAuthority: d.kantor_penerbit || d.issuingAuthority,
    personalId: d.personal_id || d.personalId,
    mrzLine1: d.mrz_line1 || d.mrzLine1,
    mrzLine2: d.mrz_line2 || d.mrzLine2,
    rawText: res.rawText || '',
  };
  if (meta?.strict && !res.ocrSkipped) {
    assertIdExtractionReadable('passport', parsed, res.quality);
  }
  return parsed;
}

export async function extractNpwpTextFromImage(
  fileOrInput: File | Blob | string,
  fileName?: string,
  meta?: ScanMeta,
): Promise<ParsedNpwpData> {
  const res = await extractIdDocumentFromImage(fileOrInput, 'npwp', fileName, {subType: 'NPWPSTAKEHOLDER', ...meta});
  const d = res.data || {};
  const parsed: ParsedNpwpData = {
    scan: res.scan,
    npwpNumber: d.npwp_number || d.npwpNumber,
    nama: d.nama,
    nik: d.nik,
    alamat: d.alamat,
    kelurahanKecamatan: d.kelurahan_kecamatan || d.kelurahanKecamatan,
    kotaProvinsi: d.kota_provinsi || d.kotaProvinsi,
    kpp: d.kpp,
    tanggalTerdaftar: d.tanggal_terdaftar || d.tanggalTerdaftar,
    rawText: res.rawText || '',
  };
  if (meta?.strict && !res.ocrSkipped) {
    assertIdExtractionReadable('npwp', parsed, res.quality);
  }
  return parsed;
}

export async function extractKitasTextFromImage(
  fileOrInput: File | Blob | string,
  fileName?: string,
  meta?: ScanMeta,
): Promise<ParsedKitasData> {
  const res = await extractIdDocumentFromImage(fileOrInput, 'kitas', fileName, {subType: 'KITAS', ...meta});
  const d = res.data || {};
  const resolvedGen =
    resolveGender(d.gender) || resolveGender(d.jenis_kelamin) || resolveGender(d.sex) || undefined;
  const rawPermit = d.permit_number || d.permitNumber;
  const parsed: ParsedKitasData = {
    scan: res.scan,
    permitNumber: rawPermit ? String(rawPermit).replace(/[^A-Za-z0-9]/g, '').toUpperCase() || undefined : undefined,
    niora: d.niora,
    nama: d.nama,
    kewarganegaraan: d.kewarganegaraan,
    tanggalLahir: normalizeBirthDate(d.tanggal_lahir || d.tanggalLahir) || undefined,
    dateOfBirth: normalizeBirthDate(d.tanggal_lahir || d.tanggalLahir) || undefined,
    gender: resolvedGen,
    berlakuHingga:
      normalizeBirthDate(d.berlaku_hingga || d.berlakuHingga) || d.berlaku_hingga || d.berlakuHingga,
    instansiPenerbit: d.instansi_penerbit || d.instansiPenerbit || 'Direktorat Jenderal Imigrasi',
    rawText: res.rawText || '',
  };
  if (meta?.strict && !res.ocrSkipped) {
    assertIdExtractionReadable('kitas', parsed, res.quality);
  }
  return parsed;
}
