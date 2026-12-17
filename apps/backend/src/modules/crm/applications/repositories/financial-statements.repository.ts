import crypto from 'node:crypto';
import {Injectable} from '@nestjs/common';
import type {PoolConnection} from 'mysql2/promise';
import {z} from 'zod';
import {CrmDatabase} from '../../../../core/db/crm-database';
import {CRM} from '../../../../core/db/crm-tables';
import {money, ratios} from '../../../../core/domain';
import {type UserId} from '../../../../core/db/user-id';
import {placeholders} from '../../../../core/db/placeholders';

type Conn = Pick<PoolConnection, 'query' | 'execute'>;

/** API field → column of crm_fap_financial_statements. */
const METRICS = {
  currentAssets: 'current_assets',
  nonCurrentAssets: 'non_current_assets',
  totalAssets: 'total_assets',
  currentLiabilities: 'current_liabilities',
  nonCurrentLiabilities: 'non_current_liabilities',
  totalLiabilities: 'total_liabilities',
  equity: 'equity',
  totalLiabAndEquity: 'total_liabilities_and_equity',
  revenue: 'revenue',
  grossMargin: 'gross_profit',
  operatingMargin: 'operating_profit_ebit',
  tax: 'tax',
  netIncome: 'net_income',
} as const;

/** FAP section 09: up to three fiscal years of financial statements with their ratios. */
@Injectable()
export class FinancialStatementsRepository {
  constructor(private readonly db: CrmDatabase) {}

  async read(applicationId: string) {
    const [rows] = await this.db.pool.execute<any[]>(
      `SELECT * FROM ${CRM.fapFinancialStatements} WHERE application_id=? AND is_active=1 ORDER BY fiscal_year`,
      [applicationId],
    );
    const financialStatements = rows.map(row => ({
      id: row.id,
      fiscalYear: row.fiscal_year,
      isAudited: !!row.is_audited,
      ...Object.fromEntries(Object.entries(METRICS).map(([key, column]) => [key, row[column]])),
    }));
    return {
      financialStatements,
      ratios: financialStatements.map(row => ({fiscalYear: row.fiscalYear, ...ratios(row)})),
    };
  }

  /** Replaces the statements: years not sent are soft-deleted (deleted_at set, is_active NULL as the design asks). */
  async save(conn: Conn, applicationId: string, input: unknown, by: UserId) {
    // A year whose figures are all blank is an empty line of the form, not a statement: it is left out instead of failing the whole save.
    const blank = (v: unknown) => v === undefined || v === null || String(v).trim() === '';
    if (Array.isArray(input))
      input = input.filter((r: any) => !r || typeof r !== 'object' || Object.keys(METRICS).some(k => !blank(r[k])));
    const amount = z.preprocess(
      v => (v === undefined || v === null || String(v).trim() === '' ? null : v),
      z.union([z.string().regex(/^-?\d{1,18}(\.\d{1,2})?$/), z.number().finite()]).transform(String).nullable(),
    );
    const rows = z
      .array(
        z.object({
          fiscalYear: z.preprocess(
            v => (typeof v === 'string' && /^\d+$/.test(v.trim()) ? Number(v.trim()) : v),
            z.number().int(),
          ),
          isAudited: z.boolean(),
          ...Object.fromEntries(Object.keys(METRICS).map(key => [key, amount])),
        }),
      )
      .parse(input);
    // how many years and that a year is used once are business rules (checked before this save); a year twice would also merge two rows into one
    // (the table keeps one active row per year), so it is refused here too
    const years = rows.map(r => r.fiscalYear);
    if (new Set(years).size !== years.length)
      throw Object.assign(new Error('Fiscal years must be unique'), {status: 422});
    await conn.execute(
      `UPDATE ${CRM.fapFinancialStatements} SET deleted_at=CURRENT_TIMESTAMP(3),is_active=NULL,updated_by=?
       WHERE application_id=? AND is_active=1 ${years.length ? `AND fiscal_year NOT IN (${placeholders(years.length)})` : ''}`,
      [by, applicationId, ...years],
    );
    for (const row of rows as any[]) {
      const ratio = ratios(row);
      const assets = money(row.currentAssets).plus(money(row.nonCurrentAssets));
      const liabilitiesAndEquity = money(row.currentLiabilities)
        .plus(money(row.nonCurrentLiabilities))
        .plus(money(row.equity));
      const values: Record<string, any> = {
        is_audited: row.isAudited ? 1 : 0,
        ...Object.fromEntries(Object.entries(METRICS).map(([key, column]) => [column, row[key]])),
        is_balanced: assets.eq(liabilitiesAndEquity) ? 1 : 0,
        current_ratio: ratio.currentRatio,
        debt_to_equity_ratio: ratio.debtToEquity,
        net_profit_margin_pct: ratio.netProfitMargin,
      };
      const [old] = await conn.execute<any[]>(
        `SELECT id FROM ${CRM.fapFinancialStatements} WHERE application_id=? AND fiscal_year=? AND is_active=1 FOR UPDATE`,
        [applicationId, row.fiscalYear],
      );
      const cols = Object.keys(values);
      if (old.length)
        await conn.execute(
          `UPDATE ${CRM.fapFinancialStatements} SET ${cols.map(c => `${c}=?`).join(',')},updated_by=? WHERE id=?`,
          [...Object.values(values), by, old[0].id],
        );
      else
        await conn.execute(
          `INSERT INTO ${CRM.fapFinancialStatements} (id,application_id,fiscal_year,is_active,${cols.join(',')},created_by)
           VALUES (?,?,?,1,${placeholders(cols.length)},?)`,
          [crypto.randomUUID(), applicationId, row.fiscalYear, ...Object.values(values), by],
        );
    }
  }
}
