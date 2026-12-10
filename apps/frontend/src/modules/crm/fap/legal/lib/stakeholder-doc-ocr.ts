/** How the OCR result of an ID document (KTP, passport, NPWP, KITAS) is merged into the stakeholder form. */
import {splitPersonName} from '@/modules/crm/ocr/lib/id-documents/parse-ktp';
import type {StakeholderDocType} from '@/modules/crm/fap/legal/lib/types';
import {normalizeBirthDate} from '@/shared/lib/dates';
import {calculateAgeYearsMonths} from '@/shared/lib/format';
import {extractStreetAddress} from '@liugong/shared';

const stripDigits = (v: unknown) => String(v ?? '').replace(/\d/g, '').replace(/\s+/g, ' ').trim();

/** Clears all form fields controlled by one ID document type plus its stored scan metadata (used when replacing with a new/unclear scan). */
export function clearDocScanData(curVal: any, targetType: StakeholderDocType) {
  const nextVal = {...curVal};
  if (targetType === 'KTP') {
    Object.assign(nextVal, {
      ...CLEARED('ktp'),
      ktpRemoved: false,
      idNumber: '',
      name: '',
      firstName: '',
      middleName: '',
      lastName: '',
      placeOfBirth: '',
      dateOfBirth: '',
      ageYears: '',
      ageMonths: '',
      gender: '',
      maritalStatus: '',
      citizenship: '',
      nationalityType: '',
      country: '',
      address: '',
      province: '',
      cityRegency: '',
      district: '',
      village: '',
      rt: '',
      rw: '',
      postalCode: '',
      occupation: '',
    });
  } else if (targetType === 'PASSPORT') {
    Object.assign(nextVal, {
      ...CLEARED('passport'),
      passportRemoved: false,
      idNumber: '',
      name: '',
      firstName: '',
      middleName: '',
      lastName: '',
      placeOfBirth: '',
      dateOfBirth: '',
      ageYears: '',
      ageMonths: '',
      gender: '',
      citizenship: '',
      nationalityType: '',
      country: '',
    });
  } else if (targetType === 'NPWP') {
    Object.assign(nextVal, {
      ...CLEARED('npwp'),
      npwpRemoved: false,
      idNumberSecondary: '',
      taxId: '',
      npwp: '',
    });
  } else if (targetType === 'KITAS') {
    const keepPassportIdentity = Boolean(curVal?.passportUrl) && !curVal?.kitasUrl && !curVal?.kitasData;
    Object.assign(nextVal, {
      ...CLEARED('kitas'),
      kitasRemoved: false,
      idNumberSecondary: '',
      ...(!keepPassportIdentity
        ? {
            name: '',
            firstName: '',
            middleName: '',
            lastName: '',
            dateOfBirth: '',
            ageYears: '',
            ageMonths: '',
            gender: '',
            country: '',
          }
        : {}),
    });
  }
  return nextVal;
}

/** Right after an upload: replaces the stored scan/preview with the latest upload and rewrites that document's fields (empty if unreadable). */
export function mergeExtractedDoc(
  curVal: any,
  targetType: StakeholderDocType,
  extracted: any,
  dataUrl: string,
  f: {name: string; type: string},
) {
  let nextVal = {...curVal};
  const storedUrl = extracted?.fileUrl || dataUrl;
  const storedName = extracted?.fileName || f.name;
  const storedPath = extracted?.documentPath || undefined;
  const ocrId = extracted?.ocrRecordId || undefined;
  if (targetType === 'KTP') {
    nextVal = {
      ...nextVal,
      ktpUrl: storedUrl,
      ktpFileName: storedName,
      ktpDocumentPath: storedPath,
      ktpOcrId: ocrId,
      ktpRemoved: false,
      ktpMime: f.type,
      ktpOcrText: extracted.rawText || '',
      ktpData: extracted,
      idType: 'KTP_NPWP',
      idNumber: extracted.nik || '',
      name: stripDigits(extracted.nama),
      firstName: extracted.nama ? stripDigits(extracted.firstName) : '',
      middleName: extracted.nama ? stripDigits(extracted.middleName) : '',
      lastName: extracted.nama ? stripDigits(extracted.lastName) : '',
      placeOfBirth: stripDigits(extracted.tempatLahir || extracted.placeOfBirth),
    };
    if (extracted.dateOfBirth) {
      nextVal.dateOfBirth = normalizeBirthDate(extracted.dateOfBirth) || extracted.dateOfBirth;
      const {years, months} = calculateAgeYearsMonths(nextVal.dateOfBirth);
      nextVal.ageYears = years;
      nextVal.ageMonths = months;
    } else {
      nextVal.dateOfBirth = '';
      nextVal.ageYears = '';
      nextVal.ageMonths = '';
    }
    nextVal.gender = extracted.gender || '';
    nextVal.maritalStatus = extracted.maritalStatus || '';
    if (extracted.kewarganegaraan?.includes('CHINA')) {
      nextVal.nationalityType = 'WNA';
      nextVal.citizenship = 'FOREIGN';
      nextVal.country = 'CHINA';
    } else if (extracted.citizenship) {
      nextVal.citizenship = extracted.citizenship === 'WNI' ? 'INDONESIAN' : 'FOREIGN';
      nextVal.nationalityType = extracted.citizenship;
      nextVal.country = '';
    } else {
      nextVal.citizenship = '';
      nextVal.nationalityType = '';
      nextVal.country = '';
    }
    const ktpStreet = extracted.streetAddress || extractStreetAddress(extracted.alamat, extracted);
    nextVal.address = ktpStreet || '';
    nextVal.province = extracted.province || '';
    nextVal.cityRegency = extracted.cityRegency || extracted.city || '';
    nextVal.district = extracted.kecamatan || extracted.district || '';
    nextVal.village = extracted.kelDesa || extracted.village || '';
    nextVal.rt = extracted.rt || '';
    nextVal.rw = extracted.rw || '';
    nextVal.postalCode = extracted.kodePos || extracted.postalCode || '';
    nextVal.occupation = extracted.pekerjaan || '';
  } else if (targetType === 'PASSPORT') {
    const resolvedName =
      extracted.fullName || [extracted.givenNames, extracted.surname].filter(Boolean).join(' ') || '';
    nextVal = {
      ...nextVal,
      passportUrl: storedUrl,
      passportFileName: storedName,
      passportDocumentPath: storedPath,
      passportOcrId: ocrId,
      passportRemoved: false,
      passportMime: f.type,
      passportOcrText: extracted.rawText || '',
      passportData: extracted,
      idType: 'PASSPORT_KITAS',
      idNumber: extracted.passportNumber || '',
      name: stripDigits(resolvedName),
      firstName: resolvedName ? stripDigits(extracted.givenNames) : '',
      middleName: '',
      lastName: resolvedName ? stripDigits(extracted.surname) : '',
      placeOfBirth: stripDigits(extracted.tempatLahir || extracted.placeOfBirth),
    };
    if (extracted.dateOfBirth) {
      nextVal.dateOfBirth = normalizeBirthDate(extracted.dateOfBirth) || extracted.dateOfBirth;
      const {years, months} = calculateAgeYearsMonths(nextVal.dateOfBirth);
      nextVal.ageYears = years;
      nextVal.ageMonths = months;
    } else {
      nextVal.dateOfBirth = '';
      nextVal.ageYears = '';
      nextVal.ageMonths = '';
    }
    nextVal.gender = extracted.gender || '';
    if (extracted.countryCode || extracted.nationality) {
      const isIndo =
        extracted.countryCode === 'IDN' || extracted.nationality?.toUpperCase().includes('INDONESIA');
      nextVal.citizenship = isIndo ? 'INDONESIAN' : 'FOREIGN';
      nextVal.nationalityType = isIndo ? 'WNI' : 'WNA';
      nextVal.country = extracted.countryName || extracted.nationality || (isIndo ? 'INDONESIA' : '');
    } else {
      nextVal.citizenship = '';
      nextVal.nationalityType = '';
      nextVal.country = '';
    }
  } else if (targetType === 'NPWP') {
    const npwpNum = String(extracted.npwpNumber || extracted.rawNpwp || '').replace(/\D/g, '').slice(0, 16);
    nextVal = {
      ...nextVal,
      npwpUrl: storedUrl,
      npwpFileName: storedName,
      npwpDocumentPath: storedPath,
      npwpOcrId: ocrId,
      npwpRemoved: false,
      npwpMime: f.type,
      npwpOcrText: extracted.rawText || '',
      npwpData: extracted,
      idType: 'KTP_NPWP',
      idNumberSecondary: npwpNum,
      taxId: npwpNum,
      npwp: npwpNum,
    };
    if (extracted.nik && !nextVal.idNumber) {
      nextVal.idNumber = extracted.nik;
    }
    if (extracted.nama && !nextVal.name) {
      nextVal.name = extracted.nama;
      const sn = splitPersonName(extracted.nama);
      nextVal.firstName = sn.firstName;
      nextVal.middleName = sn.middleName;
      nextVal.lastName = sn.lastName;
    }
    if (extracted.alamat && !nextVal.address) nextVal.address = extracted.alamat;
  } else if (targetType === 'KITAS') {
    const keepPassportIdentity = Boolean(curVal?.passportUrl) && !curVal?.kitasUrl && !curVal?.kitasData;
    const rewriteIdentity = !keepPassportIdentity;
    nextVal = {
      ...nextVal,
      kitasUrl: storedUrl,
      kitasFileName: storedName,
      kitasDocumentPath: storedPath,
      kitasOcrId: ocrId,
      kitasRemoved: false,
      kitasMime: f.type,
      kitasOcrText: extracted.rawText || '',
      kitasData: extracted,
      idType: 'PASSPORT_KITAS',
      idNumberSecondary: extracted.permitNumber || extracted.niora || '',
      citizenship: 'FOREIGN',
      nationalityType: 'WNA',
    };
    if (extracted.nama) {
      nextVal.name = extracted.nama;
      const sn = splitPersonName(extracted.nama);
      nextVal.firstName = sn.firstName;
      nextVal.middleName = sn.middleName;
      nextVal.lastName = sn.lastName;
    } else if (rewriteIdentity) {
      nextVal.name = '';
      nextVal.firstName = '';
      nextVal.middleName = '';
      nextVal.lastName = '';
    }
    if (extracted.tanggalLahir) {
      nextVal.dateOfBirth = normalizeBirthDate(extracted.tanggalLahir) || extracted.tanggalLahir;
      const {years, months} = calculateAgeYearsMonths(nextVal.dateOfBirth);
      nextVal.ageYears = years;
      nextVal.ageMonths = months;
    } else if (rewriteIdentity) {
      nextVal.dateOfBirth = '';
      nextVal.ageYears = '';
      nextVal.ageMonths = '';
    }
    if (extracted.gender) nextVal.gender = extracted.gender;
    else if (rewriteIdentity) nextVal.gender = '';
    if (extracted.kewarganegaraan) nextVal.country = extracted.kewarganegaraan;
    else if (rewriteIdentity) nextVal.country = '';
  }
  return nextVal;
}

/** "Apply all" button: copy what was read from the active document onto the form. */
export function applyParsedDoc(curVal: any, docType: StakeholderDocType, parsed: any) {
  const p = parsed;
  const nextVal = {...curVal};
  if (docType === 'KTP') {
    if (p.nik) {
      nextVal.idNumber = p.nik;
    }
    nextVal.idType = 'KTP_NPWP';
    if (p.nama) {
      nextVal.name = stripDigits(p.nama);
      nextVal.firstName = stripDigits(p.firstName);
      nextVal.middleName = stripDigits(p.middleName);
      nextVal.lastName = stripDigits(p.lastName);
    }
    if (p.tempatLahir || p.placeOfBirth) {
      nextVal.placeOfBirth = stripDigits(p.tempatLahir || p.placeOfBirth);
    }
    if (p.dateOfBirth) {
      nextVal.dateOfBirth = normalizeBirthDate(p.dateOfBirth) || p.dateOfBirth;
      const {years, months} = calculateAgeYearsMonths(nextVal.dateOfBirth);
      nextVal.ageYears = years;
      nextVal.ageMonths = months;
    }
    if (p.gender) nextVal.gender = p.gender;
    if (p.maritalStatus) nextVal.maritalStatus = p.maritalStatus;
    if (p.citizenship) {
      nextVal.citizenship = p.citizenship === 'WNI' ? 'INDONESIAN' : 'FOREIGN';
      nextVal.nationalityType = p.citizenship;
    }
    if (p.kewarganegaraan?.includes('CHINA')) {
      nextVal.nationalityType = 'WNA';
      nextVal.citizenship = 'FOREIGN';
      nextVal.country = 'CHINA';
    }
    const ktpStreet = p.streetAddress || extractStreetAddress(p.alamat, p);
    if (ktpStreet) nextVal.address = ktpStreet;
    if (p.province) nextVal.province = p.province;
    if (p.cityRegency || p.city) nextVal.cityRegency = p.cityRegency || p.city;
    if (p.kecamatan || p.district) nextVal.district = p.kecamatan || p.district;
    if (p.kelDesa || p.village) nextVal.village = p.kelDesa || p.village;
    if (p.rt) nextVal.rt = p.rt;
    if (p.rw) nextVal.rw = p.rw;
    if (p.postalCode || p.kodePos) nextVal.postalCode = p.postalCode || p.kodePos;
    if (p.pekerjaan) nextVal.occupation = p.pekerjaan;
  } else if (docType === 'PASSPORT') {
    if (p.passportNumber) {
      nextVal.idNumber = p.passportNumber;
    }
    nextVal.idType = 'PASSPORT_KITAS';
    if (p.fullName || p.surname || p.givenNames) {
      nextVal.name = stripDigits(p.fullName || [p.givenNames, p.surname].filter(Boolean).join(' '));
      nextVal.firstName = stripDigits(p.givenNames);
      nextVal.lastName = stripDigits(p.surname);
    }
    if (p.tempatLahir || p.placeOfBirth) {
      nextVal.placeOfBirth = stripDigits(p.tempatLahir || p.placeOfBirth);
    }
    if (p.dateOfBirth) {
      nextVal.dateOfBirth = normalizeBirthDate(p.dateOfBirth) || p.dateOfBirth;
      const {years, months} = calculateAgeYearsMonths(nextVal.dateOfBirth);
      nextVal.ageYears = years;
      nextVal.ageMonths = months;
    }
    if (p.gender) nextVal.gender = p.gender;
    if (p.countryCode || p.nationality) {
      const isIndo = p.countryCode === 'IDN' || p.nationality?.toUpperCase().includes('INDONESIA');
      nextVal.citizenship = isIndo ? 'INDONESIAN' : 'FOREIGN';
      nextVal.nationalityType = isIndo ? 'WNI' : 'WNA';
      nextVal.country = p.countryName || p.nationality || (isIndo ? 'INDONESIA' : '');
    }
  } else if (docType === 'NPWP') {
    if (p.npwpNumber || p.rawNpwp) {
      const npwpDigits = String(p.npwpNumber || p.rawNpwp || '').replace(/\D/g, '').slice(0, 16);
      nextVal.idNumberSecondary = npwpDigits;
      nextVal.taxId = npwpDigits;
      nextVal.npwp = npwpDigits;
    }
    if (p.nik && !nextVal.idNumber) {
      nextVal.idNumber = p.nik;
    }
    nextVal.idType = 'KTP_NPWP';
    if (p.nama && !nextVal.name) {
      nextVal.name = p.nama;
      const sn = splitPersonName(p.nama);
      nextVal.firstName = sn.firstName;
      nextVal.middleName = sn.middleName;
      nextVal.lastName = sn.lastName;
    }
    if (p.alamat && !nextVal.address) nextVal.address = p.alamat;
    if (p.kotaProvinsi && !nextVal.cityRegency) nextVal.cityRegency = p.kotaProvinsi;
  } else if (docType === 'KITAS') {
    if (p.permitNumber || p.niora) {
      nextVal.idNumberSecondary = p.permitNumber || p.niora;
    }
    nextVal.idType = 'PASSPORT_KITAS';
    if (p.nama) {
      nextVal.name = p.nama;
      const sn = splitPersonName(p.nama);
      nextVal.firstName = sn.firstName;
      nextVal.middleName = sn.middleName;
      nextVal.lastName = sn.lastName;
    }
    if (p.tanggalLahir) {
      nextVal.dateOfBirth = p.tanggalLahir;
      const {years, months} = calculateAgeYearsMonths(p.tanggalLahir);
      nextVal.ageYears = years;
      nextVal.ageMonths = months;
    }
    if (p.gender) nextVal.gender = p.gender;
    // A KITAS is only issued to foreigners, even when the nationality line is unreadable
    nextVal.citizenship = 'FOREIGN';
    nextVal.nationalityType = 'WNA';
    if (p.kewarganegaraan) nextVal.country = p.kewarganegaraan;
  }
  return nextVal;
}

const CLEARED = (prefix: string) => ({
  [prefix + 'Url']: undefined,
  [prefix + 'FileName']: undefined,
  [prefix + 'DocumentPath']: undefined,
  [prefix + 'OcrId']: undefined,
  [prefix + 'Removed']: true,
  [prefix + 'Mime']: undefined,
  [prefix + 'OcrText']: '',
  [prefix + 'Data']: undefined,
});

/** The stakeholder without the file (and OCR text) of one document type. */
export function withoutDoc(curVal: any, docType: StakeholderDocType) {
  const prefix = {KTP: 'ktp', PASSPORT: 'passport', NPWP: 'npwp', KITAS: 'kitas'}[docType];
  const removedUrl = curVal?.[prefix + 'Url'];
  const clearsPrimary = removedUrl && curVal?.fileUrl === removedUrl;
  return {
    ...curVal,
    ...CLEARED(prefix),
    ...(clearsPrimary ? {fileUrl: undefined, document_path: undefined, file_name: undefined} : {}),
  };
}
