/** Checks a stakeholder before it is saved: total shares of the deed and the mandatory fields. */
import {isFieldMandatory} from '@/shared/master-data';
import {FORM_SECTION, fieldCodeOf, isStakeholderFieldEmpty, stakeholderFields, type Field} from '@liugong/shared';

export type MissingStakeholderField = {
  key: string;
  label: string;
};

/** Re-export shared empty check so stakeholder modal & deed submit checks share identical rules. */
export {isStakeholderFieldEmpty as isStakeholderValueEmpty};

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
