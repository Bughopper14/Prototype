import crypto from 'node:crypto';
import {Injectable} from '@nestjs/common';
import type {PoolConnection} from 'mysql2/promise';
import {FAP_TERMS_COLUMNS, parseAmount, resolveFinancingMethodGroup, termsColumnHas} from '@liugong/shared';
export {parseAmount};
import {CrmDatabase} from '../../../../core/db/crm-database';
import {CRM} from '../../../../core/db/crm-tables';
import {installment} from '../../../../core/domain';
import {clean} from './company-record';
import {MasterIdLookup, type CodeMaster} from './master-ids';
import {type UserId} from '../../../../core/db/user-id';
import {cleanRichText} from '../../../../core/sanitize-html';
import {placeholders} from '../../../../core/db/placeholders';

type Conn = Pick<PoolConnection, 'query' | 'execute'>;
const bad = (message: string) => Object.assign(new Error(message), {status: 422});

const num = (v: any) => (v === null || v === undefined || v === '' ? null : Number(v));

/** An amount of the proposal as the form shows it: '' for none or 0, else the number as text. */
const amountText = (v: unknown) => (v === null || v === undefined || Number(v) === 0 ? '' : String(Number(v)));
/** An amount of the proposal for business-rule validation: '' only for none/empty, keeping 0 as '0'. */
const ruleAmountText = (v: unknown) =>
  v === null || v === undefined || v === '' ? '' : Number.isFinite(Number(v)) ? String(Number(v)) : '';

/**
 * Facility Proposed and the Terms & Conditions column of the financing method, as they are read back from the proposal row: from the
 * summary (`summary`: financing method, currency and amounts, as stored). The read builds them from the row, the page-1 save check from
 * the request, so a business rule reads the exact numeric values the save stores.
 */
export function proposalCards(summary: Record<string, any>, keepZero = false): Record<string, any> {
  const fmt = keepZero ? ruleAmountText : amountText;
  const cards: Record<string, any> = {
    facilityProposed: {
      financingMethod: summary.financingMethod,
      currencyChoice: summary.currency,
      financingValue: fmt(summary.financingValue),
      applicationSource: summary.applicationSource,
    },
  };
  // the terms of the financing method the customer asked for (one column of the printed FAP; the other two do not exist)
  const column = Object.entries(FAP_TERMS_COLUMNS).find(([, code]) => code === summary.financingMethod)?.[0];
  if (column)
    cards[column] = {
      workingCapitalInvestment: summary.facilityPurpose ?? '',
      currency: summary.currency ?? '',
      securityDeposit: fmt(summary.securityDeposit),
      downPayment: fmt(summary.downPaymentValue),
      interestRate: fmt(summary.interestRate),
      tenor: fmt(summary.tenorMonths),
      paymentMethod: summary.paymentMethod ?? '',
    };
  return cards;
}

/** One repeated FAP section stored as rows (soft-deleted with deleted_at, ordered by row_position). */
type RowSection = {
  table: string;
  /** API field → column; `master` columns hold the id of that master's code. */
  fields: {key: string; column: string; master?: CodeMaster; type?: 'number' | 'enum'}[];
};

const PROJECTS: RowSection = {
  table: CRM.fapProjectContracts,
  fields: [
    {key: 'projectOwner', column: 'project_owner'},
    {key: 'projectLocation', column: 'project_location'},
    {key: 'projectRole', column: 'project_role_id', master: 'projectRole'},
    {key: 'contractStatus', column: 'contract_status', type: 'enum'},
  ],
};
const BANKS: RowSection = {
  table: CRM.fapBankFacilities,
  fields: [
    {key: 'bankOrFinInstitution', column: 'financial_institution_id', master: 'financialInstitution'},
    {key: 'currency', column: 'currency_id', master: 'currency'},
    {key: 'creditFacility', column: 'credit_facility', type: 'number'},
    {key: 'monthlyInstallment', column: 'monthly_installment', type: 'number'},
    {key: 'yearStarted', column: 'year_started', type: 'number'},
    {key: 'interestRate', column: 'interest_rate', type: 'number'},
    {key: 'paymentRecord', column: 'payment_record'},
    {key: 'facilityStatus', column: 'facility_status', type: 'enum'},
  ],
};
const UNITS: RowSection = {
  table: CRM.fapEquipmentUnits,
  fields: [
    {key: 'unitCategory', column: 'unit_category_id', master: 'unitCategory'},
    {key: 'brand', column: 'brand_id', master: 'brand'},
    {key: 'unitType', column: 'unit_type_id', master: 'unitType'},
    {key: 'modelName', column: 'model_id', master: 'model'},
    {key: 'assetName', column: 'asset_id', master: 'asset'},
    {key: 'classTon', column: 'class_ton', type: 'number'},
    {key: 'quantity', column: 'quantity', type: 'number'},
    {key: 'years', column: 'unit_year', type: 'number'},
    {key: 'specifications', column: 'specifications'},
  ],
};

/** Financing proposal summary: API field → column. */
const PROPOSAL_FIELDS: RowSection['fields'] = [
  {key: 'facilityPurpose', column: 'facility_purpose_id', master: 'facilityPurpose'},
  {key: 'purposeDetail', column: 'purpose_detail'},
  {key: 'financingMethod', column: 'financing_method_id', master: 'financingMethod'},
  {key: 'currency', column: 'currency_id', master: 'currency'},
  {key: 'financingValue', column: 'financing_value', type: 'number'},
  {key: 'downPaymentValue', column: 'down_payment_value', type: 'number'},
  {key: 'securityDeposit', column: 'security_deposit', type: 'number'},
  {key: 'interestRate', column: 'interest_rate', type: 'number'},
  {key: 'tenorMonths', column: 'tenor_months', type: 'number'},
  {key: 'paymentMethod', column: 'payment_timing_id', master: 'paymentTiming'},
  {key: 'applicationSource', column: 'application_source_id', master: 'applicationSource'},
];
/**
 * The cards a page-1 save will read back (proposalCards), from the request: `summary` is the proposal of the request merged over the
 * stored one (its amounts are parsed the way the save stores them).
 */
export function proposalCardsAfterSave(summary: Record<string, any>): Record<string, any> {
  const stored = {...summary};
  for (const f of PROPOSAL_FIELDS) if (f.type === 'number') stored[f.key] = parseAmount(summary[f.key]);
  return proposalCards(stored, true);
}
/** Unit realization plan of section 08 (financingProposal.realizationPlan) → proposal columns. */
const REALIZATION = [
  ['lgHe', 'realization_liugong_he'],
  ['lgTruck', 'realization_liugong_truck'],
  ['nlgHe', 'realization_non_liugong_he'],
  ['nlgTruck', 'realization_non_liugong_truck'],
] as const;

/**
 * FAP sections 05–08 of an application on crm_liugong: financing purposes, projects, bank facilities, the financing
 * proposal with its equipment units, the three terms columns and the document requirements. The API keeps the shape
 * the workspace uses (projects, bankReferences, proposal, financingProposal, financingPurposeDetail).
 */
@Injectable()
export class FapSectionsRepository {
  constructor(
    private readonly db: CrmDatabase,
    private readonly ids: MasterIdLookup,
  ) {}

  /* ---------- read ---------- */

  private async readRows(section: RowSection, where: string, args: any[]) {
    const [rows] = await this.db.pool.execute<any[]>(
      `SELECT * FROM ${section.table} WHERE ${where} AND deleted_at IS NULL ORDER BY row_position,created_at,id`,
      args,
    );
    return Promise.all(rows.map(row => this.decode(section.fields, row)));
  }

  private async decode(fields: RowSection['fields'], row: any) {
    const out: Record<string, any> = {id: row.id, createdAt: row.created_at, updatedAt: row.updated_at};
    for (const f of fields)
      out[f.key] = f.master ? await this.ids.codeOf(f.master, row[f.column]) : f.type === 'number' ? num(row[f.column]) : row[f.column] ?? null;
    return out;
  }

  async read(applicationId: string) {
    const projects = await this.readRows(PROJECTS, 'application_id=?', [applicationId]);
    const bankReferences = await this.readRows(BANKS, 'application_id=?', [applicationId]);
    const [proposals] = await this.db.pool.execute<any[]>(
      `SELECT * FROM ${CRM.fapFinancingProposals} WHERE application_id=? AND is_active=1`,
      [applicationId],
    );
    const p = proposals[0];
    const proposal: Record<string, any> | null = p
      ? {
          ...(await this.decode(PROPOSAL_FIELDS, p)),
          termsNotes: p.proposal_notes ?? null,
          estimatedInstallment: num(p.estimated_monthly_installment),
          units: await this.readRows(UNITS, 'proposal_id=?', [p.id]),
        }
      : null;

    const financingProposal: Record<string, any> = {};
    if (p) {
      const {facilityProposed, ...terms} = proposalCards(proposal!);
      financingProposal.facilityProposed = facilityProposed;
      financingProposal.realizationPlan = Object.fromEntries(
        REALIZATION.map(([k, c]) => [k, p[c] === null || p[c] === undefined ? '' : Number(p[c])]),
      );
      financingProposal.notes = p.proposal_notes ?? '';
      Object.assign(financingProposal, terms);
    }
    const [docs] = await this.db.pool.execute<any[]>(
      `SELECT m.code,d.is_checked FROM ${CRM.fapDocRequirements} d
       JOIN ${CRM.masterFapDocumentRequirements} m ON m.id=d.doc_requirement_id WHERE d.application_id=?`,
      [applicationId],
    );
    if (docs.length) financingProposal.documentRequirements = Object.fromEntries(docs.map(d => [d.code, !!d.is_checked]));

    const [purposes] = await this.db.pool.execute<any[]>(
      `SELECT m.code FROM ${CRM.fapFinancingPurposes} f
       JOIN ${CRM.masterFinancingPurposeOptions} m ON m.id=f.purpose_option_id
       WHERE f.application_id=? AND f.is_selected=1 ORDER BY m.sort_order`,
      [applicationId],
    );
    return {
      projects,
      bankReferences,
      proposal,
      financingProposal: Object.keys(financingProposal).length ? financingProposal : null,
      financingPurposeDetail: purposes.map(r => r.code).join(','),
    };
  }

  /* ---------- save ---------- */

  private async encode(conn: Conn, fields: RowSection['fields'], row: any) {
    const out: Record<string, any> = {};
    for (const f of fields) {
      const v = row?.[f.key];
      if (f.master) out[f.column] = await this.ids.idOf(f.master, v, conn);
      else if (f.type === 'number') out[f.column] = parseAmount(v);
      else if (f.type === 'enum') out[f.column] = clean(v) === null ? null : String(v).trim().toUpperCase();
      else out[f.column] = clean(v);
    }
    return out;
  }

  /** Replaces the rows of one section: known ids are updated, new rows inserted, missing rows soft-deleted. */
  private async saveRows(
    conn: Conn,
    section: RowSection,
    scope: Record<string, string>,
    rows: any[],
    by: UserId,
  ) {
    if (!Array.isArray(rows) || rows.length > 1000) throw bad('A section can have at most 1000 rows.');
    const scopeSql = Object.keys(scope).map(k => `${k}=?`).join(' AND ');
    const [old] = await conn.execute<any[]>(`SELECT id FROM ${section.table} WHERE ${scopeSql} FOR UPDATE`, Object.values(scope));
    const known = new Set(old.map(r => r.id));
    const kept = new Set<string>();
    for (const [position, row] of rows.entries()) {
      const values = {...(await this.encode(conn, section.fields, row)), row_position: position};
      const id = row?.id && known.has(row.id) ? String(row.id) : crypto.randomUUID();
      if (kept.has(id)) throw bad('A row id is used twice.');
      kept.add(id);
      const cols = Object.keys(values);
      if (known.has(id))
        await conn.execute(
          `UPDATE ${section.table} SET ${cols.map(c => `${c}=?`).join(',')},deleted_at=NULL,updated_by=? WHERE id=?`,
          [...Object.values(values), by, id],
        );
      else {
        const all = {...scope, ...values, created_by: by};
        await conn.execute(
          `INSERT INTO ${section.table} (id,${Object.keys(all).join(',')}) VALUES (?,${placeholders(Object.keys(all).length)})`,
          [id, ...Object.values(all)],
        );
      }
    }
    const gone = [...known].filter(id => !kept.has(id));
    if (gone.length)
      await conn.execute(
        `UPDATE ${section.table} SET deleted_at=CURRENT_TIMESTAMP(3),updated_by=? WHERE deleted_at IS NULL AND id IN (${placeholders(gone.length)})`,
        [by, ...gone],
      );
  }

  /** The active proposal row of the application, created when missing. */
  private async proposalRow(conn: Conn, applicationId: string, by: UserId): Promise<{row: Record<string, any> | null; id: string}> {
    const [rows] = await conn.execute<any[]>(
      `SELECT * FROM ${CRM.fapFinancingProposals} WHERE application_id=? AND is_active=1 FOR UPDATE`,
      [applicationId],
    );
    if (rows.length) return {row: rows[0], id: rows[0].id as string};
    const id = crypto.randomUUID();
    await conn.execute(
      `INSERT INTO ${CRM.fapFinancingProposals} (id,application_id,is_active,created_by) VALUES (?,?,1,?)`,
      [id, applicationId, by],
    );
    return {row: null, id};
  }

  /**
   * Saves the sections present in `input`; sections that are not sent keep their stored rows.
   * financingProposal is the section 08 form state (facility proposed, terms columns, realization plan, document
   * requirements, notes); proposal is the summary the calculators use (with the equipment units).
   */
  async save(
    conn: Conn,
    applicationId: string,
    input: {
      projects?: any[];
      bankReferences?: any[];
      proposal?: any;
      financingProposal?: any;
      financingPurposeDetail?: string | string[] | null;
    },
    by: UserId,
  ) {
    if (input.projects) await this.saveRows(conn, PROJECTS, {application_id: applicationId}, input.projects, by);
    if (input.bankReferences)
      await this.saveRows(conn, BANKS, {application_id: applicationId}, input.bankReferences, by);

    if (input.proposal || input.financingProposal) {
      const {row: existingProposal, id: proposalId} = await this.proposalRow(conn, applicationId, by);
      const values: Record<string, any> = {};
      const fp = input.financingProposal;
      const fpFacility = fp?.facilityProposed;
      const hasFpTerms = Boolean(
        fpFacility || (fp && Object.keys(FAP_TERMS_COLUMNS).some(col => fp[col] && typeof fp[col] === 'object')),
      );
      if (input.proposal || hasFpTerms) {
        const baseProposal = existingProposal
          ? await this.decode(PROPOSAL_FIELDS, existingProposal)
          : {};
        const methodForCol = input.proposal?.financingMethod ?? fpFacility?.financingMethod ?? baseProposal.financingMethod;
        const termsColName = Object.entries(FAP_TERMS_COLUMNS).find(([, code]) => code === methodForCol)?.[0];
        const fpCol = termsColName ? fp?.[termsColName] : undefined;
        const fpFields: Record<string, any> = {};
        const pick = (k: string, ...candidates: any[]) => {
          for (const c of candidates) {
            if (c !== undefined) {
              fpFields[k] = c;
              return;
            }
          }
        };
        pick('facilityPurpose', fpFacility?.facilityPurpose, fpCol?.workingCapitalInvestment);
        pick('purposeDetail', fpFacility?.purposeDetail);
        pick('financingMethod', fpFacility?.financingMethod);
        pick('currency', fpFacility?.currencyChoice, fpFacility?.currency, fpCol?.currency);
        pick('financingValue', fpFacility?.financingValue);
        pick('downPaymentValue', fpFacility?.downPaymentValue, fpFacility?.downPayment, fpCol?.downPayment);
        pick('securityDeposit', fpFacility?.securityDeposit, fpCol?.securityDeposit);
        pick('interestRate', fpFacility?.interestRate, fpCol?.interestRate);
        pick('tenorMonths', fpFacility?.tenorMonths, fpFacility?.tenor, fpCol?.tenor);
        pick('paymentMethod', fpFacility?.paymentMethod, fpCol?.paymentMethod);
        pick('applicationSource', fpFacility?.applicationSource);

        const mergedProposalInput = {...baseProposal, ...fpFields, ...(input.proposal || {})};
        if (input.proposal?.financingValue == null && fpFacility?.financingValue != null) {
          mergedProposalInput.financingValue = fpFacility.financingValue;
        }
        Object.assign(values, await this.encode(conn, PROPOSAL_FIELDS, mergedProposalInput));
        // a terms amount the chosen method has no input for (down payment of a lease, security deposit of installment financing) is not kept from an
        // earlier method: only the down payment lowers the principal of the installment
        const column = resolveFinancingMethodGroup(mergedProposalInput.financingMethod);
        if (!column) {
          values.facility_purpose_id = null;
          values.purpose_detail = null;
          values.down_payment_value = null;
          values.security_deposit = null;
          values.interest_rate = null;
          values.tenor_months = null;
          values.payment_timing_id = null;
        } else {
          if (!termsColumnHas(column, 'downPayment')) values.down_payment_value = null;
          if (!termsColumnHas(column, 'securityDeposit')) values.security_deposit = null;
        }
        // a down payment above the financing value is refused by a business rule of Down Payment (Master Data), not here
        const [timing] = values.payment_timing_id
          ? await conn.execute<any[]>(`SELECT timing_type FROM ${CRM.masterPaymentTimings} WHERE id=?`, [values.payment_timing_id])
          : [[]];
        values.estimated_monthly_installment = installment(
          {
            financingValue: values.financing_value || 0,
            downPaymentValue: values.down_payment_value || 0,
            interestRate: values.interest_rate || 0,
            tenorMonths: values.tenor_months,
          },
          (timing as any[])[0]?.timing_type === 'ADVANCE',
        );
        if (input.proposal) {
          if (input.proposal.termsNotes !== undefined) values.proposal_notes = cleanRichText(clean(input.proposal.termsNotes));
          if (Array.isArray(input.proposal.units))
            await this.saveRows(conn, UNITS, {application_id: applicationId, proposal_id: proposalId}, input.proposal.units, by);
        }
      }
      if (fp) {
        if (fp.realizationPlan)
          for (const [k, c] of REALIZATION) {
            const raw = fp.realizationPlan[k];
            values[c] = raw === '' || raw === null || raw === undefined ? null : Math.max(0, Math.trunc(Number(raw) || 0));
          }
        if (fp.notes !== undefined) values.proposal_notes = cleanRichText(clean(fp.notes));
        if (fp.documentRequirements) await this.saveDocRequirements(conn, applicationId, fp.documentRequirements, by);
      }
      const cols = Object.keys(values).filter(c => {
        if (!existingProposal) return true;
        const oldVal = existingProposal[c];
        const newVal = values[c];
        if (oldVal == null && newVal == null) return false;
        if (typeof newVal === 'number' && oldVal != null && Number(oldVal) === newVal) return false;
        return String(oldVal ?? '') !== String(newVal ?? '');
      });
      if (cols.length)
        await conn.execute(
          `UPDATE ${CRM.fapFinancingProposals} SET ${cols.map(c => `${c}=?`).join(',')},updated_by=? WHERE id=?`,
          [...cols.map(c => values[c]), by, proposalId],
        );
    }
    if (input.financingPurposeDetail !== undefined && input.financingPurposeDetail !== null)
      await this.savePurposes(conn, applicationId, input.financingPurposeDetail, by);
  }

  /** One row per document requirement of Master Data; keys of `checked` are requirement codes. */
  private async saveDocRequirements(conn: Conn, applicationId: string, checked: Record<string, any>, by: UserId) {
    const [masters] = await conn.execute<any[]>(`SELECT id,code FROM ${CRM.masterFapDocumentRequirements}`);
    for (const m of masters) {
      if (!(m.code in checked)) continue;
      await conn.execute(
        `INSERT INTO ${CRM.fapDocRequirements} (id,application_id,doc_requirement_id,is_checked,created_by) VALUES (?,?,?,?,?)
         ON DUPLICATE KEY UPDATE is_checked=VALUES(is_checked),updated_by=VALUES(created_by)`,
        [crypto.randomUUID(), applicationId, m.id, checked[m.code] ? 1 : 0, by],
      );
    }
  }

  /** One row per financing purpose option of Master Data; `selected` lists option codes. */
  private async savePurposes(conn: Conn, applicationId: string, selected: string | string[], by: UserId) {
    const codes = new Set(
      (Array.isArray(selected) ? selected : String(selected).split(','))
        .map(s => String(s).trim().toUpperCase())
        .filter(Boolean),
    );
    const [masters] = await conn.execute<any[]>(`SELECT id,code FROM ${CRM.masterFinancingPurposeOptions}`);
    for (const m of masters)
      await conn.execute(
        `INSERT INTO ${CRM.fapFinancingPurposes} (id,application_id,purpose_option_id,is_selected,created_by) VALUES (?,?,?,?,?)
         ON DUPLICATE KEY UPDATE is_selected=VALUES(is_selected),updated_by=VALUES(created_by)`,
        [crypto.randomUUID(), applicationId, m.id, codes.has(m.code) ? 1 : 0, by],
      );
  }

  /** Financing summary per application for the application list. */
  async financingSummary(appIds?: string[]): Promise<Map<string, {financingValue: number | null; tenorMonths: number | null; financingMethod: string | null}>> {
    if (appIds !== undefined && !appIds.length) return new Map();
    const filter = appIds?.length ? ' AND p.application_id IN (?)' : '';
    const [rows] = await this.db.pool.query<any[]>(
      `SELECT p.application_id,p.financing_value,p.tenor_months,m.code AS method FROM ${CRM.fapFinancingProposals} p
       LEFT JOIN ${CRM.masterFinancingMethods} m ON m.id=p.financing_method_id WHERE p.is_active=1${filter}`,
      appIds?.length ? [appIds] : [],
    );
    return new Map(
      rows.map(r => [r.application_id, {financingValue: num(r.financing_value), tenorMonths: num(r.tenor_months), financingMethod: r.method ?? null}]),
    );
  }
}
