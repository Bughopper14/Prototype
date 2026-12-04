/** What an OCR scan read, as the rows of its activity entry: one per key the reader returned, labelled and in this order. */
const LABELS: [key: string, label: string][] = [
  ['nib', 'NIB'],
  ['company_name', 'Company Name'],
  ['npwp_number', 'NPWP'],
  ['id_number', 'NIK'],
  ['passport_number', 'Passport Number'],
  ['niora', 'NIORA'],
  ['permit_number', 'Residence Permit Number'],
  ['full_name', 'Name'],
  ['nama', 'Name'],
  ['first_name', 'First Name'],
  ['middle_name', 'Middle Name'],
  ['last_name', 'Last Name'],
  ['surname', 'Surname'],
  ['given_names', 'Given Names'],
  ['nama_native', 'Native Name'],
  ['place_of_birth', 'Place of Birth'],
  ['tempat_lahir', 'Place of Birth'],
  ['date_of_birth', 'Date of Birth'],
  ['tanggal_lahir', 'Date of Birth'],
  ['gender', 'Gender'],
  ['jenis_kelamin', 'Gender'],
  ['blood_type', 'Blood Type'],
  ['company_address', 'Address'],
  ['address', 'Address'],
  ['alamat', 'Address'],
  ['company_full_address', 'Full Address'],
  ['rt', 'RT'],
  ['rw', 'RW'],
  ['village', 'Village / Sub-District'],
  ['district', 'District'],
  ['kelurahan_kecamatan', 'Village / District'],
  ['city', 'City / Regency'],
  ['province', 'Province'],
  ['kota_provinsi', 'City / Province'],
  ['postal_code', 'Postal / ZIP Code'],
  ['company_email', 'Email'],
  ['phone_fax', 'Phone'],
  ['religion', 'Religion'],
  ['marital_status', 'Marital Status'],
  ['occupation', 'Occupation'],
  ['citizenship', 'Citizenship'],
  ['kewarganegaraan', 'Citizenship'],
  ['nationality', 'Citizenship'],
  ['country_name', 'Issuing Country'],
  ['country_code', 'Country Code'],
  ['nib_date', 'Issue Date'],
  ['tanggal_pengeluaran', 'Issue Date'],
  ['valid_until', 'Valid Until'],
  ['berlaku_hingga', 'Valid Until'],
  ['tanggal_berlaku', 'Valid Until'],
  ['kantor_penerbit', 'Issuing Office'],
  ['instansi_penerbit', 'Issuing Office'],
  ['kpp', 'KPP'],
  ['tanggal_terdaftar', 'Registration Date'],
  ['personal_id', 'Personal ID'],
  ['mrz_line1', 'MRZ Line 1'],
  ['mrz_line2', 'MRZ Line 2'],
];

/** About the scan itself, not read from the document. */
const NOT_DATA = ['status', 'type_mismatch', 'temp_key', 'fileName', 'file_name', 'filePath', 'document_path', 'fileUrl', 'raw_text', 'rawText', 'confidence'];

export type OcrChange = {section: 'OCR'; field: string; label: string; newValue: string};

export function ocrChanges(read: Record<string, unknown>): OcrChange[] {
  const order = (key: string) => {
    const i = LABELS.findIndex(([k]) => k === key);
    return i < 0 ? LABELS.length : i;
  };
  return (
    Object.entries(read)
      .filter(([k, v]) => !NOT_DATA.includes(k) && v !== null && v !== undefined && v !== '' && typeof v !== 'object')
      // a document with one address returns it as the full address too
      .filter(([k, v]) => !(k === 'company_full_address' && v === read.company_address))
      .sort(([a], [b]) => order(a) - order(b))
      .map(([field, v]) => ({section: 'OCR', field, label: LABELS[order(field)]?.[1] ?? field, newValue: String(v)}))
  );
}
