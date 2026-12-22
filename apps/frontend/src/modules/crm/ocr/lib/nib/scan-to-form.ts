/** The NIB form and how the OCR server's scan result is turned into it. */
import {extractWilayahFromAddressAndText, guessAddressParts} from '@/shared/lib/address-wilayah';
import {normalizeWilayahInput, type useMasterData} from '@/shared/master-data';
import {extractStreetAddress, formatCompanyName} from '@liugong/shared';

export interface NibFormData {
  nib: string;
  companyName: string;
  fullAddress: string;
  /** The address exactly as the OCR read it (street, region names, postal code) */
  alamat: string;
  /** Only the street / building part of it: what is left after the region fields below are taken out */
  streetAddress: string;
  email: string;
  phone: string;
  tanggalTerbit: string;
  city: string;
  district: string;
  village: string;
  postalCode: string;
  province: string;
  rt: string;
  rw: string;
}

export const EMPTY_NIB_FORM: NibFormData = {
  nib: '',
  companyName: '',
  fullAddress: '',
  alamat: '',
  streetAddress: '',
  email: '',
  phone: '',
  tanggalTerbit: '',
  city: '',
  district: '',
  village: '',
  postalCode: '',
  province: '',
  rt: '',
  rw: '',
};

/** The street / building part of a full NIB address: what is not a province, city, district, village, RT/RW or postal code. */
function nibStreetAddress(
  fullAddress: string,
  regions: {province?: string; city?: string; district?: string; village?: string; postalCode?: string},
): string {
  return extractStreetAddress(fullAddress, regions)
    .replace(/^[/:,\-\s.–—=]+/, '')
    .trim();
}

/** The NIB form filled from what the application already has saved (regions shown by name, as a scan gives them). */
export function nibFormFromApplication(application: any, master: ReturnType<typeof useMasterData>): NibFormData {
  const a = application || {};
  const c = a.customer || {};
  const text = (v: unknown) => (v === null || v === undefined ? '' : String(v));
  const nameOf = (list: {value: string; name: string}[] | undefined, v: unknown) =>
    (list || []).find(x => x.value === v)?.name ?? text(v);
  const street = text(a.companyAddress);
  return {
    ...EMPTY_NIB_FORM,
    nib: text(c.nib ?? a.nib),
    companyName: text(c.companyName ?? a.companyName),
    fullAddress: text(a.companyFullAddress),
    alamat: street,
    streetAddress: street,
    email: text(a.email),
    phone: text(a.phoneFax),
    tanggalTerbit: text(c.nibDate ?? a.nibDate).slice(0, 10),
    province: nameOf(master.province, a.province),
    city: nameOf(master.city, a.city ?? a.cityRegency),
    district: nameOf(master.district, a.district),
    village: nameOf(master.village, a.village),
    postalCode: text(a.postalCode),
    rt: text(a.rt),
    rw: text(a.rw),
  };
}

/** The form values (and the text shown as "raw") for the data the OCR server returned. */
export function scanResultToForm(d: any, master: ReturnType<typeof useMasterData>) {
  const newNib = String(d.nib || '')
    .replace(/\D/g, '')
    .slice(0, 13);
  const newCompanyName = formatCompanyName(String(d.company_name || '').trim());
  let rawAddress = String(d.company_full_address || d.company_address || '').trim();
  // Keep the correspondence address only, without the labels that follow it on the NIB
  if (/korespondensi/i.test(rawAddress)) rawAddress = rawAddress.split(/korespondensi/i).pop() || rawAddress;
  rawAddress = rawAddress
    .replace(/^[/:,\-\s.–—=]+/, '')
    .replace(
      /\s*(?:NPWP|Nomor\s*Pokok\s*Wajib\s*Pajak|(?:No\.?\s*)?Telepon|(?:No\.?\s*)?Telp|Email|Status\s*Penanaman|Kode\s*KBLI)\s*[:.\-–—=]?.*/i,
      '',
    )
    .replace(/[,.\s\-]+$/, '')
    .trim();

  // The address parts guessed from the full address (street, RT/RW, kelurahan, kecamatan, kota, provinsi, kode pos); a part the address
  // does not name keeps what the OCR server read
  const parts = guessAddressParts({
    full: rawAddress,
    master,
    value: {
      alamat: '',
      province: d.province || '',
      city: d.city || '',
      district: d.district || '',
      village: d.village || '',
      postalCode: d.postal_code || '',
      rt: String(d.rt || '').trim(),
      rw: String(d.rw || '').trim(),
    },
  });
  let newProvince = normalizeWilayahInput(parts.province || '');
  let newCity = String(parts.city || '').trim();
  let newDistrict = normalizeWilayahInput(parts.district || '');
  let newVillage = normalizeWilayahInput(parts.village || '');
  let newPostal = String(parts.postalCode || '').replace(/\D/g, '').slice(0, 5);
  let newRt = parts.rt;
  let newRw = parts.rw;
  const streetAddress = parts.alamat || rawAddress;

  const newEmail = String(d.company_email || '').trim();
  const newPhone = String(d.phone_fax || '').trim();
  const rawTanggal = String(d.nib_date || '').trim();
  let newTanggal = rawTanggal;
  const isoMatch = rawTanggal.match(/^(\d{4})-(\d{1,2})-(\d{1,2})$/);
  if (isoMatch) {
    newTanggal = `${isoMatch[1]}-${isoMatch[2].padStart(2, '0')}-${isoMatch[3].padStart(2, '0')}`;
  } else {
    const dmMatch = rawTanggal.match(/^(\d{1,2})[-/.](\d{1,2})[-/.](\d{4})$/);
    if (dmMatch) {
      newTanggal = `${dmMatch[3]}-${dmMatch[2].padStart(2, '0')}-${dmMatch[1].padStart(2, '0')}`;
    }
  }

  const fullAddress = rawAddress;

  const formData: NibFormData = {
    nib: newNib,
    companyName: newCompanyName,
    fullAddress: fullAddress,
    alamat: rawAddress,
    streetAddress:
      streetAddress ||
      nibStreetAddress(rawAddress, {
        province: newProvince,
        city: newCity,
        district: newDistrict,
        village: newVillage,
        postalCode: newPostal,
      }),
    province: newProvince,
    city: newCity,
    district: newDistrict,
    village: newVillage,
    postalCode: newPostal,
    email: newEmail,
    phone: newPhone,
    tanggalTerbit: newTanggal,
    rt: newRt,
    rw: newRw,
  };
  const rawAddressParts = extractWilayahFromAddressAndText(rawAddress, rawAddress, master).rawDetected;
  const detectedRegions = {
    province: String(d.province || rawAddressParts?.province || '').trim(),
    city: String(d.city || rawAddressParts?.city || '').trim(),
    district: String(d.district || rawAddressParts?.district || '').trim(),
    village: String(d.village || rawAddressParts?.village || '').trim(),
    postalCode: String(d.postal_code || rawAddressParts?.postalCode || '')
      .replace(/\D/g, '')
      .slice(0, 5),
  };

  return {formData, rawText: fullAddress || JSON.stringify(d, null, 2), detectedRegions};
}
