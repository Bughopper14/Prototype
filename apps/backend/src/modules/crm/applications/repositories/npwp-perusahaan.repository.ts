import crypto from 'node:crypto';
import {Injectable} from '@nestjs/common';
import type {PoolConnection} from 'mysql2/promise';
import {CrmDatabase} from '../../../../core/db/crm-database';
import {CRM} from '../../../../core/db/crm-tables';
import {type UserId} from '../../../../core/db/user-id';
import {clean} from './company-record';

type Conn = Pick<PoolConnection, 'query' | 'execute'>;

export interface NpwpPerusahaanInput {
  npwpPerusahaanCode?: string | null;
  npwp_perusahaan_code?: string | null;
  npwpNumber?: string | null;
  npwp_number?: string | null;
  npwp?: string | null;
  companyName?: string | null;
  company_name?: string | null;
  nama?: string | null;
  address?: string | null;
  alamat?: string | null;
  registeredDate?: string | null;
  registered_date?: string | null;
  tanggalTerdaftar?: string | null;
  tanggal_terdaftar?: string | null;
  sourceFileName?: string | null;
  source_file_name?: string | null;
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

const stripNpwpDigits = (v: unknown) => String(v ?? '').replace(/\D/g, '');

/** Persistent storage of extracted Company NPWP OCR results (`crm_npwp_business_partner`), linked via `crm_applications.npwp_business_partner_id`. */
@Injectable()
export class NpwpPerusahaanRepository {
  constructor(private readonly db: CrmDatabase) {}

  private toDto(row: any) {
    const sqlDate = row.registered_date
      ? row.registered_date instanceof Date
        ? `${row.registered_date.getFullYear()}-${String(row.registered_date.getMonth() + 1).padStart(2, '0')}-${String(row.registered_date.getDate()).padStart(2, '0')}`
        : String(row.registered_date).slice(0, 10)
      : null;
    const displayDate = formatDmy(row.registered_date);
    return {
      id: row.id,
      npwpPerusahaanCode: row.npwp_perusahaan_code ?? null,
      npwp_perusahaan_code: row.npwp_perusahaan_code ?? null,
      npwpNumber: row.npwp_number ?? null,
      npwp: row.npwp_number ?? null,
      companyName: row.company_name ?? null,
      nama: row.company_name ?? null,
      address: row.address ?? null,
      alamat: row.address ?? null,
      registeredDate: sqlDate,
      tanggalTerdaftar: displayDate ?? null,
      tanggalTerdaftarDate: sqlDate,
      sourceFileName: row.source_file_name ?? null,
      isActive: !!row.is_active,
      createdAt: row.created_at,
      updatedAt: row.updated_at,
    };
  }

  async findByNpwpNumber(npwpNumber: string, conn?: Conn) {
    const cleaned = clean(npwpNumber);
    if (!cleaned) return null;
    const digits = stripNpwpDigits(cleaned);
    const exec = conn ?? this.db.pool;
    const [rows] = await exec.execute<any[]>(
      `SELECT * FROM ${CRM.npwpBusinessPartner}
       WHERE is_active=1
         AND (npwp_number=? OR (? <> '' AND REPLACE(REPLACE(REPLACE(COALESCE(npwp_number,''),'.',''),'-',''),' ','')=?))
       ORDER BY updated_at DESC, created_at DESC LIMIT 1`,
      [cleaned, digits, digits],
    );
    return rows[0] ? this.toDto(rows[0]) : null;
  }

  async getByApplicationId(applicationId: string, conn?: Conn) {
    const exec = conn ?? this.db.pool;
    const [[row]] = await exec.execute<any[]>(
      `SELECT a.npwp_business_partner_id,
              COALESCE(NULLIF(TRIM(p.npwp), ''), NULLIF(TRIM(bp.npwp), '')) AS app_npwp
       FROM ${CRM.applications} a
       LEFT JOIN ${CRM.fapApplicationProfiles} p ON p.application_id = a.id
       LEFT JOIN ${CRM.masterBusinessPartners} bp ON bp.id = a.business_partner_id
       WHERE a.id=? AND a.deleted_at IS NULL LIMIT 1`,
      [applicationId],
    );
    if (!row) return null;
    if (row.npwp_business_partner_id) {
      const [rows] = await exec.execute<any[]>(
        `SELECT * FROM ${CRM.npwpBusinessPartner} WHERE id=? AND is_active=1 LIMIT 1`,
        [row.npwp_business_partner_id],
      );
      if (rows[0]) return this.toDto(rows[0]);
    }
    if (!row.app_npwp) return null;
    return this.findByNpwpNumber(row.app_npwp, exec);
  }

  async upsertForApplication(
    applicationId: string,
    input: NpwpPerusahaanInput,
    by: UserId,
    conn?: Conn,
  ) {
    const run = async (c: Conn) => {
      const [[appRow]] = await c.execute<any[]>(
        `SELECT a.id, a.npwp_business_partner_id,
                COALESCE(NULLIF(TRIM(p.npwp), ''), NULLIF(TRIM(bp.npwp), '')) AS app_npwp
         FROM ${CRM.applications} a
         LEFT JOIN ${CRM.fapApplicationProfiles} p ON p.application_id = a.id
         LEFT JOIN ${CRM.masterBusinessPartners} bp ON bp.id = a.business_partner_id
         WHERE a.id=? AND a.deleted_at IS NULL LIMIT 1 FOR UPDATE`,
        [applicationId],
      );
      if (!appRow) return null;

      const npwpNumber = clean(input.npwpNumber ?? input.npwp_number ?? input.npwp ?? appRow.app_npwp);
      const companyName = clean(input.companyName ?? input.company_name ?? input.nama);
      const address = clean(input.address ?? input.alamat);
      const registeredDate = parseSqlDate(
        input.registeredDate ?? input.registered_date ?? input.tanggalTerdaftar ?? input.tanggal_terdaftar,
      );
      const sourceFileName = clean(input.sourceFileName ?? input.source_file_name);

      if (!npwpNumber && !companyName && !address && !registeredDate && !sourceFileName) {
        return null;
      }

      const digits = stripNpwpDigits(npwpNumber);
      const requestedCode = clean(input.npwpPerusahaanCode ?? input.npwp_perusahaan_code);
      const code = requestedCode || (digits ? `NPWP-${digits}` : `NPWP-${applicationId.slice(0, 8).toUpperCase()}`);

      // Prefer an existing row matching the NPWP code/number to avoid unique-key collisions across applications, else reuse the app's linked row.
      const [[byCodeOrNumber]] = await c.execute<any[]>(
        `SELECT id FROM ${CRM.npwpBusinessPartner}
         WHERE npwp_perusahaan_code=?
            OR (? IS NOT NULL AND (npwp_number=? OR (? <> '' AND REPLACE(REPLACE(REPLACE(COALESCE(npwp_number,''),'.',''),'-',''),' ','')=?)))
         LIMIT 1 FOR UPDATE`,
        [code, npwpNumber, npwpNumber, digits, digits],
      );
      let targetId: string | null = byCodeOrNumber?.id ?? null;
      if (!targetId && appRow.npwp_business_partner_id) {
        const [[linked]] = await c.execute<any[]>(
          `SELECT id FROM ${CRM.npwpBusinessPartner} WHERE id=? LIMIT 1 FOR UPDATE`,
          [appRow.npwp_business_partner_id],
        );
        targetId = linked?.id ?? null;
      }

      if (targetId) {
        await c.execute(
          `UPDATE ${CRM.npwpBusinessPartner}
           SET npwp_perusahaan_code=?,
               npwp_number=COALESCE(?, npwp_number),
               company_name=COALESCE(?, company_name),
               address=COALESCE(?, address),
               registered_date=COALESCE(?, registered_date),
               source_file_name=COALESCE(?, source_file_name),
               is_active=1,
               updated_by=?,
               updated_at=CURRENT_TIMESTAMP(3)
           WHERE id=?`,
          [code, npwpNumber, companyName, address, registeredDate, sourceFileName, by, targetId],
        );
      } else {
        targetId = crypto.randomUUID();
        await c.execute(
          `INSERT INTO ${CRM.npwpBusinessPartner}
           (id, npwp_perusahaan_code, npwp_number, company_name, address, registered_date, source_file_name, is_active, created_by, updated_by)
           VALUES (?,?,?,?,?,?,?,1,?,?)`,
          [targetId, code, npwpNumber, companyName, address, registeredDate, sourceFileName, by, by],
        );
      }

      if (appRow.npwp_business_partner_id !== targetId) {
        await c.execute(
          `UPDATE ${CRM.applications} SET npwp_business_partner_id=?, updated_by=?, updated_at=CURRENT_TIMESTAMP(3) WHERE id=?`,
          [targetId, by, applicationId],
        );
      }

      const [[saved]] = await c.execute<any[]>(
        `SELECT * FROM ${CRM.npwpBusinessPartner} WHERE id=? LIMIT 1`,
        [targetId],
      );
      return saved ? this.toDto(saved) : null;
    };

    if (conn) return run(conn);
    return this.db.transaction(run);
  }
}
