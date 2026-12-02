import crypto from 'node:crypto';
import {Injectable} from '@nestjs/common';
import type {PoolConnection} from 'mysql2/promise';
import {CrmDatabase} from '../../../core/db/crm-database';
import {CRM} from '../../../core/db/crm-tables';
import {type UserId} from '../../../core/db/user-id';
import {clean} from './company-record';

type Conn = Pick<PoolConnection, 'query' | 'execute'>;

export interface NpwpPerusahaanInput {
  npwpNumber?: string | null;
  npwp_number?: string | null;
  npwp?: string | null;
  rawNpwp?: string | null;
  raw_npwp?: string | null;
  nama?: string | null;
  nik?: string | null;
  alamat?: string | null;
  kelurahanKecamatan?: string | null;
  kelurahan_kecamatan?: string | null;
  kotaProvinsi?: string | null;
  kota_provinsi?: string | null;
  kpp?: string | null;
  tanggalTerdaftar?: string | null;
  tanggal_terdaftar?: string | null;
  tanggalTerdaftarRaw?: string | null;
  tanggal_terdaftar_raw?: string | null;
  customFields?: Record<string, unknown> | null;
  custom_fields?: Record<string, unknown> | null;
  sourceFileName?: string | null;
  source_file_name?: string | null;
  tempKey?: string | null;
  temp_key?: string | null;
  documentPath?: string | null;
  document_path?: string | null;
  documentFileId?: string | null;
  document_file_id?: string | null;
  businessPartnerId?: string | null;
  business_partner_id?: string | null;
}

/** Parses DD-MM-YYYY, DD/MM/YYYY, or YYYY-MM-DD into a valid SQL DATE (YYYY-MM-DD), or null. */
function parseSqlDate(raw: unknown): string | null {
  const cleaned = clean(raw);
  if (!cleaned) return null;
  const s = String(cleaned).trim();
  const iso = /^(\d{4})[-/](\d{1,2})[-/](\d{1,2})$/.exec(s.slice(0, 10));
  if (iso) {
    const [, y, m, d] = iso;
    return validCalendarDate(Number(y), Number(m), Number(d));
  }
  const dmy = /^(\d{1,2})[-/.](\d{1,2})[-/.](\d{2,4})$/.exec(s);
  if (dmy) {
    const d = Number(dmy[1]);
    const m = Number(dmy[2]);
    const y = dmy[3].length === 2 ? Number(Number(dmy[3]) < 50 ? `20${dmy[3]}` : `19${dmy[3]}`) : Number(dmy[3]);
    return validCalendarDate(y, m, d);
  }
  return null;
}

function validCalendarDate(year: number, month: number, day: number): string | null {
  if (month < 1 || month > 12 || day < 1 || day > 31) return null;
  const iso = `${String(year).padStart(4, '0')}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
  const dt = new Date(`${iso}T00:00:00Z`);
  if (Number.isNaN(dt.getTime()) || dt.toISOString().slice(0, 10) !== iso) return null;
  return iso;
}

function formatDmy(dateVal: unknown): string | null {
  if (!dateVal) return null;
  if (dateVal instanceof Date) {
    const y = dateVal.getFullYear();
    const m = String(dateVal.getMonth() + 1).padStart(2, '0');
    const d = String(dateVal.getDate()).padStart(2, '0');
    return `${d}-${m}-${y}`;
  }
  const s = String(dateVal).slice(0, 10);
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(s);
  return m ? `${m[3]}-${m[2]}-${m[1]}` : s;
}

function parseJsonColumn(val: unknown): Record<string, unknown> {
  if (!val) return {};
  if (typeof val === 'object') return val as Record<string, unknown>;
  try {
    const parsed = JSON.parse(String(val));
    return parsed && typeof parsed === 'object' ? parsed : {};
  } catch {
    return {};
  }
}

/** Persistent storage of extracted Company NPWP OCR results (`crm_npwp_perusahaan`). */
@Injectable()
export class NpwpPerusahaanRepository {
  constructor(private readonly db: CrmDatabase) {}

  private toDto(row: any) {
    const sqlDate = row.tanggal_terdaftar
      ? row.tanggal_terdaftar instanceof Date
        ? `${row.tanggal_terdaftar.getFullYear()}-${String(row.tanggal_terdaftar.getMonth() + 1).padStart(2, '0')}-${String(row.tanggal_terdaftar.getDate()).padStart(2, '0')}`
        : String(row.tanggal_terdaftar).slice(0, 10)
      : null;
    const displayDate = row.tanggal_terdaftar_raw || formatDmy(row.tanggal_terdaftar);
    const customFields = parseJsonColumn(row.custom_fields);
    return {
      id: row.id,
      applicationId: row.application_id ?? null,
      businessPartnerId: row.business_partner_id ?? null,
      documentFileId: row.document_file_id ?? null,
      npwpNumber: row.npwp_number ?? null,
      npwp: row.npwp_number ?? null,
      rawNpwp: row.raw_npwp ?? null,
      nama: row.nama ?? null,
      nik: row.nik ?? null,
      alamat: row.alamat ?? null,
      kelurahanKecamatan: row.kelurahan_kecamatan ?? null,
      kelurahan_kecamatan: row.kelurahan_kecamatan ?? null,
      kotaProvinsi: row.kota_provinsi ?? null,
      kota_provinsi: row.kota_provinsi ?? null,
      kpp: row.kpp ?? null,
      tanggalTerdaftar: displayDate ?? null,
      tanggalTerdaftarDate: sqlDate,
      tanggal_terdaftar: sqlDate,
      tanggal_terdaftar_raw: row.tanggal_terdaftar_raw ?? null,
      customFields,
      custom_fields: customFields,
      sourceFileName: row.source_file_name ?? null,
      tempKey: row.temp_key ?? null,
      createdAt: row.created_at,
      updatedAt: row.updated_at,
    };
  }

  async getByApplicationId(applicationId: string, conn?: Conn) {
    const exec = conn ?? this.db.pool;
    const [rows] = await exec.execute<any[]>(
      `SELECT * FROM ${CRM.npwpPerusahaan} WHERE application_id=? AND deleted_at IS NULL AND is_active=1 LIMIT 1`,
      [applicationId],
    );
    return rows[0] ? this.toDto(rows[0]) : null;
  }

  async upsertForApplication(
    applicationId: string,
    input: NpwpPerusahaanInput,
    by: UserId,
    conn?: Conn,
  ) {
    const run = async (c: Conn) => {
      const [[appRow]] = await c.execute<any[]>(
        `SELECT business_partner_id FROM ${CRM.applications} WHERE id=? AND deleted_at IS NULL LIMIT 1`,
        [applicationId],
      );
      if (!appRow) return null;

      const npwpNumber = clean(input.npwpNumber ?? input.npwp_number ?? input.npwp);
      const rawDigits = npwpNumber ? String(npwpNumber).replace(/\D/g, '').slice(0, 20) || null : clean(input.rawNpwp ?? input.raw_npwp);
      const nama = clean(input.nama);
      const nik = clean(input.nik);
      const alamat = clean(input.alamat);
      const kelurahanKecamatan = clean(input.kelurahanKecamatan ?? input.kelurahan_kecamatan);
      const kotaProvinsi = clean(input.kotaProvinsi ?? input.kota_provinsi);
      const kpp = clean(input.kpp);
      const rawDateInput = clean(input.tanggalTerdaftarRaw ?? input.tanggal_terdaftar_raw ?? input.tanggalTerdaftar ?? input.tanggal_terdaftar);
      const sqlDate = parseSqlDate(rawDateInput);
      const customObj = input.customFields ?? input.custom_fields ?? null;
      const customJson = customObj && typeof customObj === 'object' ? JSON.stringify(customObj) : null;
      const sourceFileName = clean(input.sourceFileName ?? input.source_file_name);
      const tempKey = clean(input.tempKey ?? input.temp_key);
      const businessPartnerId = clean(input.businessPartnerId ?? input.business_partner_id) || appRow.business_partner_id || null;

      let documentFileId = clean(input.documentFileId ?? input.document_file_id);
      const docPath = clean(input.documentPath ?? input.document_path);
      const storagePath = docPath ? String(docPath).replace(/^documents\//, '') : null;
      if (!documentFileId && storagePath) {
        const [[fileRow]] = await c.execute<any[]>(
          `SELECT id FROM ${CRM.applicationDocumentFiles} WHERE application_id=? AND storage_path=? AND deleted_at IS NULL LIMIT 1`,
          [applicationId, storagePath],
        );
        documentFileId = fileRow?.id ?? null;
      }
      if (!documentFileId) {
        const [[latestNpwpFile]] = await c.execute<any[]>(
          `SELECT f.id FROM ${CRM.applicationDocumentFiles} f
           JOIN ${CRM.applicationDocumentChecklists} chk ON chk.id=f.checklist_id
           WHERE f.application_id=? AND f.deleted_at IS NULL AND f.is_active=1
             AND f.stakeholder_id IS NULL AND UPPER(chk.document_code) IN ('NPWPUSAHA','NPWP')
           ORDER BY f.uploaded_at DESC, f.created_at DESC LIMIT 1`,
          [applicationId],
        );
        documentFileId = latestNpwpFile?.id ?? null;
      }

      const [[existing]] = await c.execute<any[]>(
        `SELECT id FROM ${CRM.npwpPerusahaan} WHERE application_id=? FOR UPDATE`,
        [applicationId],
      );

      if (existing) {
        await c.execute(
          `UPDATE ${CRM.npwpPerusahaan}
           SET business_partner_id=?,
               document_file_id=COALESCE(?, document_file_id),
               npwp_number=?,
               raw_npwp=?,
               nama=?,
               nik=?,
               alamat=?,
               kelurahan_kecamatan=?,
               kota_provinsi=?,
               kpp=?,
               tanggal_terdaftar=?,
               tanggal_terdaftar_raw=?,
               custom_fields=COALESCE(?, custom_fields),
               source_file_name=COALESCE(?, source_file_name),
               temp_key=COALESCE(?, temp_key),
               is_active=1,
               deleted_at=NULL,
               updated_by=?,
               updated_at=CURRENT_TIMESTAMP(3)
           WHERE id=?`,
          [
            businessPartnerId,
            documentFileId,
            npwpNumber,
            rawDigits,
            nama,
            nik,
            alamat,
            kelurahanKecamatan,
            kotaProvinsi,
            kpp,
            sqlDate,
            rawDateInput,
            customJson,
            sourceFileName,
            tempKey,
            by,
            existing.id,
          ],
        );
      } else {
        const id = crypto.randomUUID();
        await c.execute(
          `INSERT INTO ${CRM.npwpPerusahaan}
           (id, application_id, business_partner_id, document_file_id, npwp_number, raw_npwp, nama, nik, alamat, kelurahan_kecamatan, kota_provinsi, kpp, tanggal_terdaftar, tanggal_terdaftar_raw, custom_fields, source_file_name, temp_key, is_active, created_by, updated_by)
           VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,1,?,?)`,
          [
            id,
            applicationId,
            businessPartnerId,
            documentFileId,
            npwpNumber,
            rawDigits,
            nama,
            nik,
            alamat,
            kelurahanKecamatan,
            kotaProvinsi,
            kpp,
            sqlDate,
            rawDateInput,
            customJson,
            sourceFileName,
            tempKey,
            by,
            by,
          ],
        );
      }

      return this.getByApplicationId(applicationId, c);
    };

    if (conn) return run(conn);
    return this.db.transaction(run);
  }
}
