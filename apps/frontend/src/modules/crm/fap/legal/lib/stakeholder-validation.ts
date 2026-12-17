/** Checks a stakeholder before it is saved: total shares of the deed, business rules on filled fields, and mandatory fields. */
import {isForeignAddress, normalizeStakeholderIdType} from '@/modules/crm/fap/legal/lib/stakeholder-values';
import {isFieldMandatory, rulesOf} from '@/shared/master-data';
import {
  FOREIGN_REGION_KEYS,
  FORM_SECTION,
  fieldCodeOf,
  fieldInputError,
  fieldKeyOfCode,
  fieldRuleError,
  isStakeholderFieldEmpty,
  stakeholderFields,
  type AttachedRule,
  type Field,
} from '@liugong/shared';

export type MissingStakeholderField = {
  key: string;
  label: string;
};

export type InlineStakeholderFieldKey = 'name' | 'positions' | 'sharePercentage';

export type StakeholderRuleViolation = {
  key: string;
  code: string;
  inlineKey: InlineStakeholderFieldKey | null;
  message: string;
  isRule: boolean;
  value: unknown;
};

/** Re-export shared empty check so stakeholder modal & deed submit checks share identical rules. */
export {isStakeholderFieldEmpty as isStakeholderValueEmpty};

/** Maps a stakeholder field key to its inline Step 2 table column, or null when only editable inside "More". */
export function inlineStakeholderKey(fieldKey: string): InlineStakeholderFieldKey | null {
  if (fieldKey === 'firstName' || fieldKey === 'middleName' || fieldKey === 'lastName') return 'name';
  if (fieldKey === 'positions') return 'positions';
  if (fieldKey === 'sharePercentage') return 'sharePercentage';
  return null;
}

/**
 * Validates non-empty fields of one stakeholder against input format checks and Master Data business rules.
 * Empty fields are skipped (mandatory checks are separate so incomplete drafts can still be saved).
 */
export function findStakeholderRuleErrors({
  person,
  deedType,
  attachedRules,
  fields = stakeholderFields,
}: {
  person: any;
  deedType?: string;
  attachedRules: AttachedRule[];
  fields?: readonly Field[];
}): StakeholderRuleViolation[] {
  if (!person || typeof person !== 'object') return [];
  const foreign = isForeignAddress(person);
  const resolvedIdType = normalizeStakeholderIdType(person.idType, person) || '';
  const valueOfRow = (otherCode: string) => {
    const k = fieldKeyOfCode(otherCode);
    if (k === 'type') return deedType ? String(deedType).toUpperCase() : '';
    if (k === 'idType') return resolvedIdType;
    return person?.[k];
  };

  const violations: StakeholderRuleViolation[] = [];
  for (const f of fields) {
    if (f.locked) continue;
    if (foreign && FOREIGN_REGION_KEYS.includes(f.key)) continue;
    const val = person?.[f.key];
    if (isStakeholderFieldEmpty(f.key, val)) continue;
    const code = fieldCodeOf(FORM_SECTION.FAP_STAKEHOLDERS, f.key);
    const inputErr = fieldInputError(f.key, val);
    if (inputErr) {
      violations.push({
        key: f.key,
        code,
        inlineKey: inlineStakeholderKey(f.key),
        message: inputErr,
        isRule: false,
        value: val,
      });
      continue;
    }
    const ruleErr = fieldRuleError(code, rulesOf(attachedRules, code), val, valueOfRow);
    if (ruleErr) {
      violations.push({
        key: f.key,
        code,
        inlineKey: inlineStakeholderKey(f.key),
        message: ruleErr,
        isRule: true,
        value: val,
      });
    }
  }
  return violations;
}

/** Returns workflow-mandatory stakeholder fields that are currently empty, preserving the provided field order. */
export function stakeholderMissingFields({
  valToSave,
  fields = stakeholderFields,
  mandatoryRules,
}: {
  valToSave: any;
  fields?: readonly Field[];
  mandatoryRules: Parameters<typeof isFieldMandatory>[0];
}): MissingStakeholderField[] {
  return fields
    .filter(f => f.required !== false && !f.locked && isFieldMandatory(mandatoryRules, fieldCodeOf(FORM_SECTION.FAP_STAKEHOLDERS, f.key)))
    .filter(f => isStakeholderFieldEmpty(f.key, valToSave?.[f.key]))
    .map(f => ({key: f.key, label: f.label}));
}
