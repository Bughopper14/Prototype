/** Checks a stakeholder before it is saved: total shares of the deed and the mandatory fields. */
import {isFieldMandatory} from '@/shared/master-data';
import {FORM_SECTION, isStakeholderFieldEmpty, stakeholderFields, type Field} from '@liugong/shared';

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
    .filter(f => f.required !== false && !f.locked && isFieldMandatory(mandatoryRules, FORM_SECTION.STAKEHOLDERS, f.key))
    .filter(f => isStakeholderFieldEmpty(f.key, valToSave?.[f.key]))
    .map(f => ({key: f.key, label: f.label}));
}

/** The error message to show, or null when the stakeholder can be saved. */
export function stakeholderSaveError({
  valToSave,
  rows,
  index,
  mandatoryRules,
}: {
  valToSave: any;
  rows: any[];
  index: number;
  mandatoryRules: Parameters<typeof isFieldMandatory>[0];
}): string | null {
  // The shares of one deed can never add up to more than 100%
  const otherRows = index >= 0 ? rows.filter((_, i) => i !== index) : rows;
  const otherTotal = otherRows.reduce((sum, r) => sum + (parseFloat(String(r.sharePercentage || 0)) || 0), 0);
  const thisShare = parseFloat(String(valToSave.sharePercentage || 0)) || 0;
  const totalShare = Math.round((otherTotal + thisShare) * 100) / 100;
  if (totalShare > 100) {
    return `Cannot save: the total share percentage of this deed would be ${totalShare.toFixed(2)}% (above the 100% limit). Other shareholders: ${otherTotal.toFixed(2)}%. The most you can enter: ${Math.max(0, 100 - otherTotal).toFixed(2)}%.`;
  }
  const missing = stakeholderMissingFields({valToSave, mandatoryRules}).map(f => f.label);
  if (missing.length) return `Fill in the mandatory fields: ${missing.join(', ')}.`;
  return null;
}
