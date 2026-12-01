/** Sends an ID image to the OCR service and parses the result per document type. */
import {api} from '@/shared/lib/api';
import {normalizeBirthDate} from '@/shared/lib/dates';
import {parseKitasText} from './parse-kitas';
import {parseKtpText} from './parse-ktp';
import {parseNpwpText} from './parse-npwp';
import {parsePassportText, resolveGender} from './parse-passport';
import {IdScan, ParsedKitasData, ParsedKtpData, ParsedNpwpData, ParsedPassportData} from './types';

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
export type ScanMeta = {applicationId?: string; stakeholderId?: string; subType?: string};

export async function extractIdDocumentFromImage(
  fileOrInput: File | Blob | string,
  docType: 'ktp' | 'passport' | 'npwp' | 'kitas' = 'ktp',
  fileName?: string,
  meta?: ScanMeta,
): Promise<{
  docType: string;
  data: any;
  rawText: string;
  scan?: IdScan;
}> {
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
    if (res && res.data) {
      const d = res.data;
      return {
        docType: res.doc_type || docType,
        data: d,
        rawText: typeof d === 'string' ? d : JSON.stringify(d, null, 2),
        scan: {
          docType: String(res.doc_type || docType).toLowerCase(),
          data: d,
          fileName: res.file_name || null,
          documentPath: res.document_path || null,
          tempKey: res.temp_key || null,
        },
      };
    }
  } catch (err: any) {
    if (err?.code === 'WRONG_DOCUMENT_TYPE') throw err; // the caller tells the user to use the other tab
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
  const resolvedMarital = isSingle ? 'SINGLE' : isMarried ? 'MARRIED' : isDivorced ? 'DIVORCED' : 'SINGLE';

  return {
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
    gender: d.gender === 'FEMALE' ? 'FEMALE' : 'MALE',
    golonganDarah: d.blood_type,
    status: resolvedMarital,
    maritalStatus: resolvedMarital,
    kewarganegaraan: d.citizenship || 'WNI',
    citizenship: String(d.citizenship || '')
      .toUpperCase()
      .includes('WNA')
      ? 'WNA'
      : 'WNI',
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
  return {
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
}

export async function extractNpwpTextFromImage(
  fileOrInput: File | Blob | string,
  fileName?: string,
  meta?: ScanMeta,
): Promise<ParsedNpwpData> {
  const res = await extractIdDocumentFromImage(fileOrInput, 'npwp', fileName, {subType: 'NPWPSTAKEHOLDER', ...meta});
  const d = res.data || {};
  return {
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
  return {
    scan: res.scan,
    permitNumber: d.permit_number || d.permitNumber,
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
}
