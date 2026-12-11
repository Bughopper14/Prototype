import {Injectable} from '@nestjs/common';
import {
  businessRuleCode,
  businessRuleError,
  fieldKind,
  isRuleValueType,
  noRuleReason,
  normalizeRuleValue,
  ruleValueType,
  type AttachedRule,
  type BusinessRule,
  type FieldKind,
  type RuleValueType,
} from '@liugong/shared';
import type {Pool, PoolConnection} from 'mysql2/promise';
import {CrmDatabase} from '../../../../core/db/crm-database';
import {CRM} from '../../../../core/db/crm-tables';
import {ensure, Problem} from '../../../../core/domain';
import {dropUploadFileTypes} from '../../documents/upload-file-types';

/**
 * Business rules (crm_master_business_rules: one value type + operator + value) and which form fields have them
 * (crm_master_form_field_business_rules). The operators and value types are in packages/shared/src/field-rules.ts.
 */
export type BusinessRuleRow = BusinessRule & {usedBy: number};
export type RuleField = {
  code: string;
  formCode: string;
  formName: string;
  sectionCode: string;
  sectionName: string;
  label: string;
  valueType: RuleValueType;
  /** How the field is filled in; FIELD_KINDS[kind].noRule says why some kinds take no rules. */
  kind: FieldKind;
  ruleIds: string[];
};

const DUPLICATE = 1062;

const toRule = (r: any): BusinessRuleRow => ({
  id: r.id,
  code: r.code,
  name: r.name ?? null,
  valueType: r.value_type,
  operatorCode: r.operator_code,
  value: r.value,
  isActive: !!r.is_active,
  isUploadDefault: !!r.is_upload_default,
  usedBy: Number(r.used_by ?? 0),
});

/** The active rules attached to form fields, flat: what the application screens and the save check use. */
export async function loadAttachedRules(db: Pool | PoolConnection): Promise<AttachedRule[]> {
  const [rows] = await db.query<any[]>(
    `SELECT ff.code AS form_field_code, ff.form_code, ff.section_code, ff.label, s.name AS section_name,
            br.code, br.value_type, br.operator_code, br.value
     FROM ${CRM.masterFormFieldBusinessRules} l
     JOIN ${CRM.masterBusinessRules} br ON br.id=l.business_rule_id AND br.is_active=1
     JOIN ${CRM.masterFormFields} ff ON ff.code=l.form_field_code
     JOIN ${CRM.masterFormSections} s ON s.code=ff.section_code
     ORDER BY ff.code, br.code`,
  );
  return rows.map(r => ({
    formFieldCode: r.form_field_code,
    formCode: r.form_code,
    sectionCode: r.section_code,
    label: r.label,
    sectionName: r.section_name,
    code: r.code,
    valueType: r.value_type,
    operatorCode: r.operator_code,
    value: r.value,
  }));
}

@Injectable()
export class BusinessRulesRepository {
  constructor(private readonly db: CrmDatabase) {}

  async list(): Promise<BusinessRuleRow[]> {
    const [rows] = await this.db.pool.query<any[]>(
      `SELECT br.*, (SELECT COUNT(*) FROM ${CRM.masterFormFieldBusinessRules} l WHERE l.business_rule_id=br.id) AS used_by
       FROM ${CRM.masterBusinessRules} br
       ORDER BY FIELD(br.value_type,'NUMBER','DATE','TEXT','FILE'), br.operator_code, br.value`,
    );
    return rows.map(toRule);
  }

  /** Every form field with its value type and the ids of its rules (FAP form first, then Pre-analysis, in screen order). */
  async fields(): Promise<RuleField[]> {
    const [rows] = await this.db.pool.query<any[]>(
      `SELECT ff.code, ff.form_code, f.name AS form_name, ff.section_code, s.name AS section_name, ff.label,
              (SELECT GROUP_CONCAT(l.business_rule_id ORDER BY l.created_at) FROM ${CRM.masterFormFieldBusinessRules} l WHERE l.form_field_code=ff.code) AS rule_ids
       FROM ${CRM.masterFormFields} ff
       JOIN ${CRM.masterForms} f ON f.code=ff.form_code
       JOIN ${CRM.masterFormSections} s ON s.code=ff.section_code
       ORDER BY f.sort_order, s.sort_order, ff.sort_order`,
    );
    return rows.map(r => ({
      code: r.code,
      formCode: r.form_code,
      formName: r.form_name,
      sectionCode: r.section_code,
      sectionName: r.section_name,
      label: r.label,
      valueType: ruleValueType(r.code),
      kind: fieldKind(r.code),
      ruleIds: r.rule_ids ? String(r.rule_ids).split(',') : [],
    }));
  }

  /** Checks the input and gives the columns to store (type, operator, normalized value, code). */
  private columns(input: any) {
    const type = input?.valueType;
    const operator = String(input?.operatorCode ?? '');
    const err = businessRuleError(type, operator, input?.value);
    ensure(!err, err, 422, err.includes('value') || err.includes('number') || err.includes('date') ? 'value' : 'operatorCode');
    const valueType = type as RuleValueType;
    const value = normalizeRuleValue(valueType, input.value);
    const name = String(input?.name ?? '').trim().slice(0, 150) || null;
    const uploadDefault = !!input?.isUploadDefault;
    ensure(!uploadDefault || valueType === 'FILE', 'Only a file type rule can be the default for all uploads.', 422, 'isUploadDefault');
    return {valueType, operator, value, name, uploadDefault, code: businessRuleCode(valueType, operator, value)};
  }

  /** One active default file-type rule: switching one on switches the default off on the others (the table allows one, uk_business_rule_upload_default). */
  private async clearOtherDefaults(conn: PoolConnection, id: string, by: number | null) {
    await conn.query(`UPDATE ${CRM.masterBusinessRules} SET is_upload_default=0, updated_by=? WHERE is_upload_default=1 AND id<>?`, [by, id]);
  }

  private async byId(id: string, conn?: PoolConnection): Promise<BusinessRuleRow> {
    const [rows] = await (conn ?? this.db.pool).query<any[]>(
      `SELECT br.*, (SELECT COUNT(*) FROM ${CRM.masterFormFieldBusinessRules} l WHERE l.business_rule_id=br.id) AS used_by
       FROM ${CRM.masterBusinessRules} br WHERE br.id=?`,
      [id],
    );
    ensure(rows[0], 'Business rule not found', 404);
    return toRule(rows[0]);
  }

  private duplicate(e: any): never {
    if (e?.errno === DUPLICATE) throw new Problem(409, 'This business rule already exists.', [{field: 'value', detail: 'This business rule already exists.'}]);
    throw e;
  }

  async create(input: any, by: number | null): Promise<BusinessRuleRow> {
    const c = this.columns(input);
    const id = crypto.randomUUID();
    try {
      await this.db.transaction(async conn => {
        if (c.uploadDefault) await this.clearOtherDefaults(conn, id, by);
        await conn.query(
          `INSERT INTO ${CRM.masterBusinessRules} (id, code, name, value_type, operator_code, value, is_active, is_upload_default, created_by) VALUES (?,?,?,?,?,?,1,?,?)`,
          [id, c.code, c.name, c.valueType, c.operator, c.value, c.uploadDefault ? 1 : 0, by],
        );
      });
    } catch (e) {
      this.duplicate(e);
    }
    dropUploadFileTypes();
    return this.byId(id);
  }

  /**
   * Edits a rule: type, operator, value, name and active. The code follows the new rule. The type may change only when no field uses
   * the rule (a field of the old type would get a rule it cannot use). Values saved before stay valid: rules check input only.
   */
  async update(id: string, input: any, by: number | null): Promise<BusinessRuleRow> {
    const saved = await this.db.transaction(async conn => {
      const current = await this.byId(id, conn);
      const c = this.columns({
        valueType: input?.valueType ?? current.valueType,
        operatorCode: input?.operatorCode ?? current.operatorCode,
        value: input?.value ?? current.value,
        name: input?.name !== undefined ? input.name : current.name,
        isUploadDefault: input?.isUploadDefault !== undefined ? input.isUploadDefault : current.isUploadDefault,
      });
      ensure(c.valueType === current.valueType || current.usedBy === 0, `The value type cannot change while ${current.usedBy} field(s) use this rule.`, 409, 'valueType');
      const active = input?.isActive === undefined ? current.isActive : !!input.isActive;
      if (c.uploadDefault && active) await this.clearOtherDefaults(conn, id, by);
      try {
        await conn.query(
          `UPDATE ${CRM.masterBusinessRules} SET code=?, name=?, value_type=?, operator_code=?, value=?, is_active=?, is_upload_default=?, updated_by=? WHERE id=?`,
          [c.code, c.name, c.valueType, c.operator, c.value, active ? 1 : 0, c.uploadDefault ? 1 : 0, by, id],
        );
      } catch (e) {
        this.duplicate(e);
      }
      return this.byId(id, conn);
    });
    dropUploadFileTypes();
    return saved;
  }

  /** Deletes a rule no field uses; a rule in use can only be switched off. */
  async remove(id: string): Promise<void> {
    const current = await this.byId(id);
    ensure(current.usedBy === 0, `This rule is used by ${current.usedBy} field(s). Remove it from those fields first, or switch it off.`, 409);
    await this.db.pool.query(`DELETE FROM ${CRM.masterBusinessRules} WHERE id=?`, [id]);
    dropUploadFileTypes();
  }

  /** Replaces the rules of one form field. Every rule must exist, be active (or already on the field) and have the field's value type. */
  async setFieldRules(fieldCode: string, ruleIds: unknown, by: number | null): Promise<RuleField> {
    ensure(Array.isArray(ruleIds) && ruleIds.every(x => typeof x === 'string'), 'ruleIds must be a list of rule ids');
    const ids = [...new Set(ruleIds as string[])];
    await this.db.transaction(async conn => {
      const [fields] = await conn.query<any[]>(`SELECT code, section_code FROM ${CRM.masterFormFields} WHERE code=?`, [fieldCode]);
      ensure(fields[0], 'Form field not found', 404);
      const noRule = noRuleReason(fieldCode);
      ensure(!ids.length || !noRule, noRule, 422);
      const type = ruleValueType(fieldCode);
      const [had] = await conn.query<any[]>(`SELECT business_rule_id FROM ${CRM.masterFormFieldBusinessRules} WHERE form_field_code=?`, [fieldCode]);
      const already = new Set(had.map(r => r.business_rule_id));
      if (ids.length) {
        const [rules] = await conn.query<any[]>(`SELECT id, code, value_type, is_active FROM ${CRM.masterBusinessRules} WHERE id IN (?)`, [ids]);
        ensure(rules.length === ids.length, 'A business rule was not found (it may have been deleted). Reload the page.', 404);
        for (const r of rules) {
          ensure(isRuleValueType(r.value_type) && r.value_type === type, `${r.code} is a ${String(r.value_type).toLowerCase()} rule; this field takes ${type.toLowerCase()} values.`, 422);
          ensure(r.is_active || already.has(r.id), `${r.code} is switched off.`, 422);
        }
      }
      await conn.query(`DELETE FROM ${CRM.masterFormFieldBusinessRules} WHERE form_field_code=?${ids.length ? ' AND business_rule_id NOT IN (?)' : ''}`, ids.length ? [fieldCode, ids] : [fieldCode]);
      for (const id of ids.filter(x => !already.has(x))) {
        await conn.query(`INSERT INTO ${CRM.masterFormFieldBusinessRules} (id, form_field_code, business_rule_id, created_by) VALUES (?,?,?,?)`, [crypto.randomUUID(), fieldCode, id, by]);
      }
    });
    dropUploadFileTypes();
    return (await this.fields()).find(f => f.code === fieldCode)!;
  }

  attached(): Promise<AttachedRule[]> {
    return loadAttachedRules(this.db.pool);
  }
}
