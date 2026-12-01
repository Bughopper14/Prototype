/** What an OCR scan read, as the rows of its activity entry: one per key the reader returned, labelled and in this order. */
const LABELS: [key: string, label: string][] = [
  ['nib', 'NIB'],
  ['company_name', 'Nama Perusahaan'],
  ['npwp_number', 'NPWP'],
  ['id_number', 'NIK'],
  ['passport_number', 'Nomor Paspor'],
  ['niora', 'NIORA'],
  ['permit_number', 'Nomor Izin Tinggal'],
  ['full_name', 'Nama'],
  ['nama', 'Nama'],
  ['first_name', 'Nama Depan'],
  ['middle_name', 'Nama Tengah'],
  ['last_name', 'Nama Belakang'],
  ['surname', 'Surname'],
  ['given_names', 'Given Names'],
  ['nama_native', 'Nama Asli'],
  ['place_of_birth', 'Tempat Lahir'],
  ['tempat_lahir', 'Tempat Lahir'],
  ['date_of_birth', 'Tanggal Lahir'],
  ['tanggal_lahir', 'Tanggal Lahir'],
  ['gender', 'Jenis Kelamin'],
  ['jenis_kelamin', 'Jenis Kelamin'],
  ['blood_type', 'Golongan Darah'],
  ['company_address', 'Alamat'],
  ['address', 'Alamat'],
  ['alamat', 'Alamat'],
  ['company_full_address', 'Alamat Lengkap'],
  ['rt', 'RT'],
  ['rw', 'RW'],
  ['village', 'Kelurahan / Desa'],
  ['district', 'Kecamatan'],
  ['kelurahan_kecamatan', 'Kelurahan / Kecamatan'],
  ['city', 'Kota / Kabupaten'],
  ['province', 'Provinsi'],
  ['kota_provinsi', 'Kota / Provinsi'],
  ['postal_code', 'Kode Pos'],
  ['company_email', 'Email'],
  ['phone_fax', 'Telepon'],
  ['religion', 'Agama'],
  ['marital_status', 'Status Perkawinan'],
  ['occupation', 'Pekerjaan'],
  ['citizenship', 'Kewarganegaraan'],
  ['kewarganegaraan', 'Kewarganegaraan'],
  ['nationality', 'Kewarganegaraan'],
  ['country_name', 'Negara Penerbit'],
  ['country_code', 'Kode Negara'],
  ['nib_date', 'Tanggal Terbit'],
  ['tanggal_pengeluaran', 'Tanggal Terbit'],
  ['valid_until', 'Berlaku Hingga'],
  ['berlaku_hingga', 'Berlaku Hingga'],
  ['tanggal_berlaku', 'Berlaku Hingga'],
  ['kantor_penerbit', 'Kantor Penerbit'],
  ['instansi_penerbit', 'Kantor Penerbit'],
  ['kpp', 'KPP'],
  ['tanggal_terdaftar', 'Tanggal Terdaftar'],
  ['personal_id', 'Personal ID'],
  ['mrz_line1', 'MRZ Baris 1'],
  ['mrz_line2', 'MRZ Baris 2'],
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
