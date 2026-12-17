import {Injectable} from '@nestjs/common';
import {
  businessRuleError,
  CONDITION_OPTIONS,
  fieldKind,
  fieldKeyOfCode,
  hasNoValue,
  formatValueText,
  isAnyOfOperator,
  isFormatOperator,
  readFormatValue,
  readListValue,
  isLengthOperator,
  isSumOfOperator,
  isSpecialOperator,
  normalizeSpecialChars,
  ruleValueTypesOf,
  isRuleValueType,
  noRuleReason,
  normalizeRuleValue,
  ruleConflicts,
  ruleContradiction,
  ruleValueType,
  type AttachedDocumentRule,
  type AttachedRule,
  type BusinessRule,
  type FieldKind,
  type RuleValueType,
} from '@liugong/shared';
import type {Pool, PoolConnection} from 'mysql2/promise';
import {CrmDatabase} from '../../../../core/db/crm-database';
import {CRM} from '../../../../core/db/crm-tables';
import {ensure, Problem} from '../../../../core/domain';
import {uniqueCode} from '../../../../core/domain/code';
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
  /** The rule types the field takes (a code typed as digits takes text and number rules). */
  valueTypes: RuleValueType[];
  /** How the field is filled in; FIELD_KINDS[kind].noRule says why some kinds take no rules. */
  kind: FieldKind;
  /** Codes of the rules on this field (the link table uses the rule code as its foreign key). */
  ruleCodes: string[];
};

export type RuleDocument = {
  code: string;
  name: string;
  title: string;
  defaultSection: string | null;
  description: string | null;
  isOther: boolean;
  ruleCodes: string[];
};

const DUPLICATE = 1062;

const toRule = (r: any): BusinessRuleRow => ({
  id: r.id,
  code: r.code,
  name: r.name ?? null,
  valueType: r.value_type,
  operatorCode: r.operator_code,
  value: r.value,
  compareFieldCode: r.compare_field_code ?? null,
  compareScope: r.compare_scope ?? null,
  compareLabel: r.compare_label ?? null,
  conditionFieldCode: r.condition_field_code ?? null,
  conditionValue: r.condition_value ?? null,
  conditionLabel: r.condition_label ?? null,
  sumFieldCodes: [],
  sumLabels: [],
  isActive: !!r.is_active,
  usedBy: Number(r.used_by ?? 0),
});

type SumField = {code: string; label: string; formCode: string; sectionCode: string};

/** The fields each IS_SUM rule adds up, by rule code (in the order they were added). */
async function loadSumFields(db: Pool | PoolConnection): Promise<Map<string, SumField[]>> {
  const [rows] = await db.query<any[]>(
    `SELECT sf.business_rule_code, sf.form_field_code, ff.label, ff.form_code, ff.section_code
     FROM ${CRM.masterBusinessRuleSumFields} sf JOIN ${CRM.masterFormFields} ff ON ff.code=sf.form_field_code ORDER BY sf.sort_order`,
  );
  const out = new Map<string, SumField[]>();
  for (const r of rows) out.set(r.business_rule_code, [...(out.get(r.business_rule_code) || []), {code: r.form_field_code, label: r.label, formCode: r.form_code, sectionCode: r.section_code}]);
  return out;
}

const withSums = (rule: BusinessRuleRow, sums: Map<string, SumField[]>): BusinessRuleRow => {
  const list = sums.get(rule.code) || [];
  return {...rule, sumFieldCodes: list.map(s => s.code), sumLabels: list.map(s => s.label)};
};

/** The active rules attached to form fields, flat: what the application screens and the save check use. */
export async function loadAttachedRules(db: Pool | PoolConnection): Promise<AttachedRule[]> {
  const [rows] = await db.query<any[]>(
    `SELECT ff.code AS form_field_code, ff.form_code, ff.section_code, ff.label, s.name AS section_name,
            br.code, br.name AS rule_name, br.value_type, br.operator_code, br.value, br.compare_field_code, br.compare_scope,
            br.condition_field_code, br.condition_value,
            cf.label AS compare_label, cf.form_code AS compare_form_code, cf.section_code AS compare_section_code,
            cd.label AS condition_label, cd.form_code AS condition_form_code, cd.section_code AS condition_section_code
     FROM ${CRM.masterFormFieldBusinessRules} l
     JOIN ${CRM.masterBusinessRules} br ON br.code=l.business_rule_code AND br.is_active=1
     LEFT JOIN ${CRM.masterFormFields} cf ON cf.code=br.compare_field_code
     LEFT JOIN ${CRM.masterFormFields} cd ON cd.code=br.condition_field_code
     JOIN ${CRM.masterFormFields} ff ON ff.code=l.form_field_code
     JOIN ${CRM.masterFormSections} s ON s.code=ff.section_code
     ORDER BY ff.code, br.code`,
  );
  const sums = await loadSumFields(db);
  return rows.map(r => {
    const parts = sums.get(r.code) || [];
    const refs: NonNullable<AttachedRule['refs']> = {};
    if (r.compare_field_code) refs[r.compare_field_code] = {formCode: r.compare_form_code, sectionCode: r.compare_section_code, label: r.compare_label};
    if (r.condition_field_code) refs[r.condition_field_code] = {formCode: r.condition_form_code, sectionCode: r.condition_section_code, label: r.condition_label};
    for (const p of parts) refs[p.code] = {formCode: p.formCode, sectionCode: p.sectionCode, label: p.label};
    return {
    formFieldCode: r.form_field_code,
    formCode: r.form_code,
    sectionCode: r.section_code,
    label: r.label,
    sectionName: r.section_name,
    code: r.code,
    name: r.rule_name ?? null,
    valueType: r.value_type,
    operatorCode: r.operator_code,
    value: r.value,
    compareFieldCode: r.compare_field_code ?? null,
    compareScope: r.compare_scope ?? null,
    compareLabel: r.compare_label ?? null,
    compareFormCode: r.compare_form_code ?? null,
    compareSectionCode: r.compare_section_code ?? null,
    conditionFieldCode: r.condition_field_code ?? null,
    conditionValue: r.condition_value ?? null,
    conditionLabel: r.condition_label ?? null,
    sumFieldCodes: parts.map(p => p.code),
    sumLabels: parts.map(p => p.label),
    refs,
  };
  });
}

@Injectable()
export class BusinessRulesRepository {
  constructor(private readonly db: CrmDatabase) {}

  async list(): Promise<BusinessRuleRow[]> {
    const [rows] = await this.db.pool.query<any[]>(
      `SELECT br.*, cf.label AS compare_label, cd.label AS condition_label,
              ((SELECT COUNT(*) FROM ${CRM.masterFormFieldBusinessRules} l WHERE l.business_rule_code=br.code) +
               (SELECT COUNT(*) FROM ${CRM.masterDocumentTypeBusinessRules} d WHERE d.business_rule_code=br.code)) AS used_by
       FROM ${CRM.masterBusinessRules} br
       LEFT JOIN ${CRM.masterFormFields} cf ON cf.code=br.compare_field_code
       LEFT JOIN ${CRM.masterFormFields} cd ON cd.code=br.condition_field_code
       ORDER BY FIELD(br.value_type,'NUMBER','DATE','TEXT','FILE'), br.operator_code, br.value`,
    );
    const sums = await loadSumFields(this.db.pool);
    return rows.map(r => withSums(toRule(r), sums));
  }

  /** Every form field with its value type and the ids of its rules (FAP form first, then Pre-analysis, in screen order). */
  async fields(): Promise<RuleField[]> {
    const [rows] = await this.db.pool.query<any[]>(
      `SELECT ff.code, ff.form_code, f.name AS form_name, ff.section_code, s.name AS section_name, ff.label,
              (SELECT GROUP_CONCAT(l.business_rule_code ORDER BY l.created_at SEPARATOR '\n') FROM ${CRM.masterFormFieldBusinessRules} l WHERE l.form_field_code=ff.code) AS rule_codes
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
      valueTypes: ruleValueTypesOf(r.code),
      kind: fieldKind(r.code),
      ruleCodes: r.rule_codes ? String(r.rule_codes).split('\n') : [],
    }));
  }

  /** Checks the input and gives the columns to store (type, operator, normalized value, name, the other field). The code is made from the name when the rule is created. */
  private columns(input: any) {
    const type = input?.valueType;
    const operator = String(input?.operatorCode ?? '');
    const compare = String(input?.compareFieldCode ?? '').trim() || null;
    // where the compared field is read: null = the same row or form, else another deed (COMPARE_SCOPES)
    const compareScope = (compare && String(input?.compareScope ?? '').trim()) || null;
    const sumFields: string[] = Array.isArray(input?.sumFieldCodes) ? [...new Set<string>(input.sumFieldCodes.map((x: unknown) => String(x).trim()).filter(Boolean))] : [];
    const err = businessRuleError(type, operator, input?.value, compare, sumFields.length, compareScope);
    ensure(!err, err, 422, compare ? 'compareFieldCode' : err.includes('value') || err.includes('number') || err.includes('date') || err.includes('characters') ? 'value' : 'operatorCode');
    const valueType = type as RuleValueType;
    // a rule against another field has no fixed value; a length is a whole number
    const value = compare ? '' : isLengthOperator(operator) ? String(Number(String(input.value).trim())) : operator === 'ROWS_LTE' || operator === 'ROWS_GTE' ? String(Number(String(input.value).trim())) : hasNoValue(operator) ? 'none' : isFormatOperator(operator) ? formatValueText(operator, readFormatValue(operator, input.value)) : isAnyOfOperator(operator) ? JSON.stringify(readListValue(input.value)) : isSpecialOperator(operator) ? normalizeSpecialChars(input.value) : normalizeRuleValue(valueType, input.value);
    const name = String(input?.name ?? '').trim().slice(0, 150);
    ensure(name, 'Name is required.', 422, 'name');
    // "applies only when": one field with a known list of values, and one of those values
    const conditionField = String(input?.conditionFieldCode ?? '').trim() || null;
    const conditionValue = conditionField ? String(input?.conditionValue ?? '').trim() : null;
    if (conditionField) {
      const options = CONDITION_OPTIONS[fieldKeyOfCode(conditionField)];
      ensure(options, 'A condition can only be set on a field with a list of values (for example ID Type).', 422, 'conditionFieldCode');
      ensure(options.some(o => o.value === conditionValue), 'Choose the value of the condition.', 422, 'conditionValue');
    }
    return {valueType, operator, value, name, compare, compareScope, conditionField, conditionValue, sumFields: isSumOfOperator(operator) ? sumFields : []};
  }

  /** The other field of a rule against a field must exist and be a number or date field the rule's type can be compared with (a number is compared with the year of a date). */
  private async ensureCompareField(conn: PoolConnection, c: {valueType: RuleValueType; compare: string | null}) {
    if (!c.compare) return;
    const [rows] = await conn.query<any[]>(`SELECT code FROM ${CRM.masterFormFields} WHERE code=?`, [c.compare]);
    ensure(rows[0], 'The field to compare with was not found.', 422, 'compareFieldCode');
    const other = ruleValueType(c.compare);
    const fits = other === c.valueType || (c.valueType === 'NUMBER' && other === 'DATE');
    ensure(fits, `A ${c.valueType.toLowerCase()} rule cannot be compared with a ${other.toLowerCase()} field.`, 422, 'compareFieldCode');
  }

  /** The rules with these codes, with the labels their messages use. */
  private async byCodes(conn: PoolConnection, codes: string[]): Promise<BusinessRuleRow[]> {
    if (!codes.length) return [];
    const [rows] = await conn.query<any[]>(
      `SELECT br.*, cf.label AS compare_label, cd.label AS condition_label
       FROM ${CRM.masterBusinessRules} br LEFT JOIN ${CRM.masterFormFields} cf ON cf.code=br.compare_field_code
       LEFT JOIN ${CRM.masterFormFields} cd ON cd.code=br.condition_field_code WHERE br.code IN (?) ORDER BY br.code`,
      [codes],
    );
    return rows.map(toRule);
  }

  /** A changed rule must still go together with the other rules of every field and document type that uses it. */
  private async ensureFitsWhereUsed(conn: PoolConnection, ruleCode: string) {
    const [links] = await conn.query<any[]>(
      `SELECT ff.code AS target, CONCAT(ff.label, ' (', s.name, ')') AS label, o.business_rule_code
       FROM ${CRM.masterFormFieldBusinessRules} l
       JOIN ${CRM.masterFormFieldBusinessRules} o ON o.form_field_code=l.form_field_code
       JOIN ${CRM.masterFormFields} ff ON ff.code=l.form_field_code
       JOIN ${CRM.masterFormSections} s ON s.code=ff.section_code
       WHERE l.business_rule_code=?
       UNION ALL
       SELECT d.code, d.name, o.business_rule_code
       FROM ${CRM.masterDocumentTypeBusinessRules} l
       JOIN ${CRM.masterDocumentTypeBusinessRules} o ON o.document_code=l.document_code
       JOIN ${CRM.masterDocumentTypes} d ON d.code=l.document_code
       WHERE l.business_rule_code=?`,
      [ruleCode, ruleCode],
    );
    // the changed rule is named by what it checks now: its name stays as it was first given ("At least 7 characters" that became 20)
    const rules = new Map((await this.byCodes(conn, [...new Set(links.map(l => String(l.business_rule_code)))])).map(r => [r.code, r.code === ruleCode ? {...r, name: null} : r]));
    const targets = new Map<string, {label: string; codes: string[]}>();
    for (const l of links) targets.set(l.target, {label: l.label, codes: [...(targets.get(l.target)?.codes || []), l.business_rule_code]});
    for (const {label, codes} of targets.values()) {
      const broken = ruleConflicts(codes.map(c => rules.get(c)!)).find(c => c.kind === 'CONTRADICTION' && c.ruleCodes.includes(ruleCode));
      ensure(!broken, `${label}: ${broken?.message}`, 422);
    }
  }

  private async byId(id: string, conn?: PoolConnection): Promise<BusinessRuleRow> {
    const [rows] = await (conn ?? this.db.pool).query<any[]>(
      `SELECT br.*, cf.label AS compare_label, cd.label AS condition_label,
              ((SELECT COUNT(*) FROM ${CRM.masterFormFieldBusinessRules} l WHERE l.business_rule_code=br.code) +
               (SELECT COUNT(*) FROM ${CRM.masterDocumentTypeBusinessRules} d WHERE d.business_rule_code=br.code)) AS used_by
       FROM ${CRM.masterBusinessRules} br LEFT JOIN ${CRM.masterFormFields} cf ON cf.code=br.compare_field_code
       LEFT JOIN ${CRM.masterFormFields} cd ON cd.code=br.condition_field_code WHERE br.id=?`,
      [id],
    );
    ensure(rows[0], 'Business rule not found', 404);
    return withSums(toRule(rows[0]), await loadSumFields(conn ?? this.db.pool));
  }

  private duplicate(e: any): never {
    if (e?.errno === DUPLICATE) throw new Problem(409, 'This business rule already exists.', [{field: 'value', detail: 'This business rule already exists.'}]);
    throw e;
  }

  /** Same type, operator and value as another rule: refused (the code now comes from the name, so it no longer shows a duplicate). */
  private async ensureNotDuplicate(conn: PoolConnection, c: {valueType: string; operator: string; value: string; compare: string | null; compareScope: string | null; conditionField: string | null; conditionValue: string | null; sumFields: string[]}, exceptId?: string) {
    const [found] = await conn.query<any[]>(
      `SELECT code FROM ${CRM.masterBusinessRules} WHERE value_type=? AND operator_code=? AND value=? AND compare_field_code<=>? AND compare_scope<=>? AND condition_field_code<=>? AND condition_value<=>?${exceptId ? ' AND id<>?' : ''}`,
      [c.valueType, c.operator, c.value, c.compare, c.compareScope, c.conditionField, c.conditionValue, ...(exceptId ? [exceptId] : [])],
    );
    // a rule that adds up fields is the same only when it adds up the same fields
    const sums = c.sumFields.length ? await loadSumFields(conn) : new Map<string, SumField[]>();
    const same = (code: string) => !c.sumFields.length || [...(sums.get(code) || []).map(s => s.code)].sort().join('|') === [...c.sumFields].sort().join('|');
    const rows = found.filter(r => same(r.code));
    if (rows[0]) throw new Problem(409, `This business rule already exists (${rows[0].code}).`, [{field: 'value', detail: 'This business rule already exists.'}]);
  }

  async create(input: any, by: number | null): Promise<BusinessRuleRow> {
    const c = this.columns(input);
    const id = crypto.randomUUID();
    try {
      await this.db.transaction(async conn => {
        await this.ensureCompareField(conn, c);
        await this.ensureNotDuplicate(conn, c);
        const code = await uniqueCode(c.name, async candidate => {
          const [taken] = await conn.query<any[]>(`SELECT 1 FROM ${CRM.masterBusinessRules} WHERE code=? LIMIT 1`, [candidate]);
          return taken.length > 0;
        }, 150, 'RULE');
        await conn.query(
          `INSERT INTO ${CRM.masterBusinessRules} (id, code, name, value_type, operator_code, value, compare_field_code, compare_scope, condition_field_code, condition_value, is_active, created_by) VALUES (?,?,?,?,?,?,?,?,?,?,1,?)`,
          [id, code, c.name, c.valueType, c.operator, c.value, c.compare, c.compareScope, c.conditionField, c.conditionValue, by],
        );
        await this.setSumFields(conn, code, c.sumFields, by);
      });
    } catch (e) {
      this.duplicate(e);
    }
    dropUploadFileTypes();
    return this.byId(id);
  }

  /**
   * Edits a rule: type, operator, value, name and active. The code stays as it was made from the first name (fields link to it). The type may change only when no field uses
   * the rule (a field of the old type would get a rule it cannot use). Values saved before stay valid: rules check input only.
   */
  async update(id: string, input: any, by: number | null): Promise<BusinessRuleRow> {
    const saved = await this.db.transaction(async conn => {
      const current = await this.byId(id, conn);
      const c = this.columns({
        valueType: input?.valueType ?? current.valueType,
        operatorCode: input?.operatorCode ?? current.operatorCode,
        value: input?.value ?? current.value,
        compareFieldCode: input?.compareFieldCode !== undefined ? input.compareFieldCode : current.compareFieldCode,
        compareScope: input?.compareFieldCode !== undefined ? input.compareScope : current.compareScope,
        conditionFieldCode: input?.conditionFieldCode !== undefined ? input.conditionFieldCode : current.conditionFieldCode,
        conditionValue: input?.conditionFieldCode !== undefined ? input.conditionValue : current.conditionValue,
        sumFieldCodes: input?.sumFieldCodes !== undefined ? input.sumFieldCodes : current.sumFieldCodes,
        name: current.name, // the name is set when the rule is created (the code is made from it) and cannot be changed
      });
      ensure(c.valueType === current.valueType || current.usedBy === 0, `The type cannot change while ${current.usedBy} field(s) or document type(s) use this rule.`, 409, 'valueType');
      const active = input?.isActive === undefined ? current.isActive : !!input.isActive;
      await this.ensureCompareField(conn, c);
      await this.ensureNotDuplicate(conn, c, id);
      try {
        await conn.query(
          `UPDATE ${CRM.masterBusinessRules} SET name=?, value_type=?, operator_code=?, value=?, compare_field_code=?, compare_scope=?, condition_field_code=?, condition_value=?, is_active=?, updated_by=? WHERE id=?`,
          [c.name, c.valueType, c.operator, c.value, c.compare, c.compareScope, c.conditionField, c.conditionValue, active ? 1 : 0, by, id],
        );
        await this.setSumFields(conn, current.code, c.sumFields, by);
      } catch (e) {
        this.duplicate(e);
      }
      await this.ensureFitsWhereUsed(conn, current.code);
      return this.byId(id, conn);
    });
    dropUploadFileTypes();
    return saved;
  }

  /** Replaces the fields an IS_SUM rule adds up. Every field must exist, be a number field, and not be the same as a field the rule is on. */
  private async setSumFields(conn: PoolConnection, ruleCode: string, fields: string[], by: number | null) {
    await conn.query(`DELETE FROM ${CRM.masterBusinessRuleSumFields} WHERE business_rule_code=?`, [ruleCode]);
    if (!fields.length) return;
    const [found] = await conn.query<any[]>(`SELECT code FROM ${CRM.masterFormFields} WHERE code IN (?)`, [fields]);
    ensure(found.length === fields.length, 'A field to add up was not found.', 422, 'sumFieldCodes');
    for (const f of fields) ensure(ruleValueType(f) === 'NUMBER', 'Only number fields can be added up.', 422, 'sumFieldCodes');
    const [on] = await conn.query<any[]>(`SELECT form_field_code FROM ${CRM.masterFormFieldBusinessRules} WHERE business_rule_code=? AND form_field_code IN (?)`, [ruleCode, fields]);
    ensure(!on.length, 'A rule cannot add up the field it is on.', 422, 'sumFieldCodes');
    for (const [i, f] of fields.entries())
      await conn.query(`INSERT INTO ${CRM.masterBusinessRuleSumFields} (id, business_rule_code, form_field_code, sort_order, created_by) VALUES (?,?,?,?,?)`, [crypto.randomUUID(), ruleCode, f, i, by]);
  }

  /** Deletes a rule no field or document type uses; a rule in use can only be switched off. */
  async remove(id: string): Promise<void> {
    const current = await this.byId(id);
    ensure(current.usedBy === 0, `This rule is used by ${current.usedBy} field(s) or document type(s). Remove it from them first, or switch it off.`, 409);
    await this.db.pool.query(`DELETE FROM ${CRM.masterBusinessRules} WHERE id=?`, [id]);
    dropUploadFileTypes();
  }

  /** Replaces the rules of one form field. Every rule must exist, be active (or already on the field), have the field's value type and go together with the others. */
  async setFieldRules(fieldCode: string, ruleCodes: unknown, by: number | null): Promise<RuleField> {
    ensure(Array.isArray(ruleCodes) && ruleCodes.every(x => typeof x === 'string'), 'ruleCodes must be a list of rule codes');
    const ids = [...new Set(ruleCodes as string[])];
    await this.db.transaction(async conn => {
      const [fields] = await conn.query<any[]>(`SELECT code, section_code FROM ${CRM.masterFormFields} WHERE code=?`, [fieldCode]);
      ensure(fields[0], 'Form field not found', 404);
      const noRule = noRuleReason(fieldCode);
      ensure(!ids.length || !noRule, noRule, 422);
      const types = ruleValueTypesOf(fieldCode);
      const [had] = await conn.query<any[]>(`SELECT business_rule_code FROM ${CRM.masterFormFieldBusinessRules} WHERE form_field_code=?`, [fieldCode]);
      const already = new Set(had.map(r => r.business_rule_code));
      if (ids.length) {
        const [rules] = await conn.query<any[]>(`SELECT code, value_type, is_active, compare_field_code, compare_scope FROM ${CRM.masterBusinessRules} WHERE code IN (?)`, [ids]);
        ensure(rules.length === ids.length, 'A business rule was not found (it may have been deleted). Reload the page.', 404);
        for (const r of rules) {
          ensure(isRuleValueType(r.value_type) && types.includes(r.value_type), `${r.code} is a ${String(r.value_type).toLowerCase()} rule; this field takes ${types.map(t => t.toLowerCase()).join(' or ')} values.`, 422);
          ensure(r.is_active || already.has(r.code), `${r.code} is switched off.`, 422);
          // the same field of another deed is another value (the amendment deed date against the establishment deed date)
          ensure(r.compare_field_code !== fieldCode || !!r.compare_scope, `${r.code} compares a field with itself.`, 422);
        }
        const [adds] = await conn.query<any[]>(`SELECT business_rule_code FROM ${CRM.masterBusinessRuleSumFields} WHERE form_field_code=? AND business_rule_code IN (?)`, [fieldCode, ids]);
        ensure(!adds.length, `${adds[0]?.business_rule_code} adds up this field, so it cannot also be on this field.`, 422);
        const contradiction = ruleContradiction(await this.byCodes(conn, ids));
        ensure(!contradiction, contradiction, 422);
      }
      await conn.query(`DELETE FROM ${CRM.masterFormFieldBusinessRules} WHERE form_field_code=?${ids.length ? ' AND business_rule_code NOT IN (?)' : ''}`, ids.length ? [fieldCode, ids] : [fieldCode]);
      for (const id of ids.filter(x => !already.has(x))) {
        await conn.query(`INSERT INTO ${CRM.masterFormFieldBusinessRules} (id, form_field_code, business_rule_code, created_by) VALUES (?,?,?,?)`, [crypto.randomUUID(), fieldCode, id, by]);
      }
    });
    dropUploadFileTypes();
    return (await this.fields()).find(f => f.code === fieldCode)!;
  }

  attached(): Promise<AttachedRule[]> {
    return loadAttachedRules(this.db.pool);
  }

  /** Every document type (including OTHER for custom typed documents) with its attached FILE business rule codes. */
  async documents(): Promise<RuleDocument[]> {
    const [rows] = await this.db.pool.query<any[]>(
      `SELECT d.code, d.name, d.title, d.default_section, d.description,
              (SELECT GROUP_CONCAT(l.business_rule_code ORDER BY l.created_at SEPARATOR '\n') FROM ${CRM.masterDocumentTypeBusinessRules} l WHERE l.document_code=d.code) AS rule_codes
       FROM ${CRM.masterDocumentTypes} d
       ORDER BY CASE WHEN d.code='OTHER' THEN 1 ELSE 0 END, d.sort_order, d.created_at, d.id`,
    );
    return rows.map(r => ({
      code: String(r.code),
      name: String(r.name),
      title: String(r.title || r.name),
      defaultSection: r.default_section ?? null,
      description: r.description ?? null,
      isOther: String(r.code).toUpperCase() === 'OTHER',
      ruleCodes: r.rule_codes ? String(r.rule_codes).split('\n').filter(Boolean) : [],
    }));
  }

  /** Replaces the FILE business rules of one document type (used by both Document Rules and Document Types drawer). */
  async setDocumentRules(documentCode: string, ruleCodes: unknown, by: number | null, conn?: PoolConnection): Promise<RuleDocument> {
    ensure(Array.isArray(ruleCodes) && ruleCodes.every(x => typeof x === 'string'), 'ruleCodes must be a list of rule codes');
    const code = String(documentCode || '').trim().toUpperCase();
    const ids = [...new Set((ruleCodes as string[]).map(x => x.trim()).filter(Boolean))];
    await this.db.within(conn, async c => {
      const [docs] = await c.query<any[]>(`SELECT code FROM ${CRM.masterDocumentTypes} WHERE code=?`, [code]);
      ensure(docs[0], 'Document type not found', 404);
      const [had] = await c.query<any[]>(`SELECT business_rule_code FROM ${CRM.masterDocumentTypeBusinessRules} WHERE document_code=?`, [code]);
      const already = new Set(had.map(r => r.business_rule_code));
      if (ids.length) {
        const [rules] = await c.query<any[]>(`SELECT code, value_type, is_active FROM ${CRM.masterBusinessRules} WHERE code IN (?)`, [ids]);
        ensure(rules.length === ids.length, 'A business rule was not found (it may have been deleted). Reload the page.', 404);
        for (const r of rules) {
          ensure(r.value_type === 'FILE', `${r.code} is a ${String(r.value_type).toLowerCase()} rule; document types take file type rules only.`, 422);
          ensure(r.is_active || already.has(r.code), `${r.code} is switched off.`, 422);
        }
        const contradiction = ruleContradiction(await this.byCodes(c, ids));
        ensure(!contradiction, contradiction, 422);
      }
      await c.query(
        `DELETE FROM ${CRM.masterDocumentTypeBusinessRules} WHERE document_code=?${ids.length ? ' AND business_rule_code NOT IN (?)' : ''}`,
        ids.length ? [code, ids] : [code],
      );
      for (const id of ids.filter(x => !already.has(x))) {
        await c.query(
          `INSERT INTO ${CRM.masterDocumentTypeBusinessRules} (id, document_code, business_rule_code, created_by) VALUES (?,?,?,?)`,
          [crypto.randomUUID(), code, id, by],
        );
      }
    });
    dropUploadFileTypes();
    if (conn) {
      return {code, name: code, title: code, defaultSection: null, description: null, isOther: code === 'OTHER', ruleCodes: ids};
    }
    return (await this.documents()).find(d => d.code === code)!;
  }

  /** Active FILE rules attached to document types, flat: what the upload screens and dropzones use. */
  async attachedDocuments(): Promise<AttachedDocumentRule[]> {
    const [rows] = await this.db.pool.query<any[]>(
      `SELECT d.code AS document_code, d.name AS document_name,
              br.code, br.name AS rule_name, br.value_type, br.operator_code, br.value
       FROM ${CRM.masterDocumentTypeBusinessRules} l
       JOIN ${CRM.masterBusinessRules} br ON br.code=l.business_rule_code AND br.is_active=1 AND br.value_type='FILE'
       JOIN ${CRM.masterDocumentTypes} d ON d.code=l.document_code
       ORDER BY d.code, br.code`,
    );
    return rows.map(r => ({
      documentCode: String(r.document_code),
      documentName: String(r.document_name),
      code: String(r.code),
      name: r.rule_name ?? null,
      valueType: r.value_type,
      operatorCode: String(r.operator_code),
      value: String(r.value),
    }));
  }
}
