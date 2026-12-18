/** Applying what the NIB scan found to the customer draft and to the FAP draft. */
import {resolveWilayahUpwards, type useMasterData} from '@/shared/master-data';
import {formatCompanyName} from '@liugong/shared';

export interface NibOcrExtract {
  nib?: string;
  companyName?: string;
  fullAddress?: string;
  alamat?: string;
  streetAddress?: string;
  email?: string;
  phone?: string;
  tanggalTerbit?: string;
  province?: string;
  city?: string;
  district?: string;
  village?: string;
  postalCode?: string;
  rt?: string;
  rw?: string;
}

const clean = (extracted: NibOcrExtract) => ({
  rawComp: extracted.companyName ? formatCompanyName(String(extracted.companyName).trim()) : '',
  rawNib: extracted.nib ? String(extracted.nib).replace(/\D/g, '').slice(0, 13) : '',
  rawDate: extracted.tanggalTerbit ? String(extracted.tanggalTerbit).trim() : '',
});

/** Company fields to merge into the customer draft, or null when the scan had none of them. */
export function nibCustomerPatch(extracted: NibOcrExtract) {
  const {rawComp, rawNib, rawDate} = clean(extracted);
  const street = extracted.streetAddress || extracted.alamat;
  if (!rawNib && !rawDate && !rawComp && !extracted.fullAddress && !street) return null;
  return {
    ...(rawNib ? {nib: rawNib} : {}),
    ...(rawComp ? {companyName: rawComp} : {}),
    ...(rawDate ? {nibDate: rawDate} : {}),
    ...(extracted.fullAddress ? {companyFullAddress: extracted.fullAddress} : {}),
    // the Street Address box of the pop-up, as for the application below
    ...(street ? {companyAddress: street} : {}),
  };
}

export function applyNibOcrToDraft(
  prev: any,
  extracted: NibOcrExtract,
  master: ReturnType<typeof useMasterData>,
) {
  const {rawComp, rawNib, rawDate} = clean(extracted);
  const next = {
    ...prev,
    ...(rawNib ? {nib: rawNib} : {}),
    ...(rawComp ? {companyName: rawComp} : {}),
    ...(extracted.fullAddress ? {companyFullAddress: extracted.fullAddress} : {}),
    // The application keeps the street part only (the regions have their own fields); the full OCR text is a reference in the pop-up
    ...(extracted.streetAddress || extracted.alamat ? {companyAddress: extracted.streetAddress || extracted.alamat} : {}),
    ...(extracted.email ? {email: extracted.email} : {}),
    ...(extracted.phone ? {phoneFax: extracted.phone} : {}),
    ...(rawDate ? {nibDate: rawDate} : {}),
    ...(extracted.province ? {province: extracted.province} : {}),
    ...(extracted.city ? {city: extracted.city, cityRegency: extracted.city} : {}),
    ...(extracted.district ? {district: extracted.district} : {}),
    ...(extracted.village ? {village: extracted.village} : {}),
    ...(extracted.postalCode ? {postalCode: extracted.postalCode} : {}),
    ...(extracted.rt ? {rt: extracted.rt} : {}),
    ...(extracted.rw ? {rw: extracted.rw} : {}),
    customer: {
      ...(prev.customer || {}),
      ...(rawNib ? {nib: rawNib} : {}),
      ...(rawComp ? {companyName: rawComp} : {}),
      ...(rawDate ? {nibDate: rawDate} : {}),
    },
  };
  return resolveWilayahUpwards(next, master);
}
