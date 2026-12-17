import {COMPARE_SCOPES, compareKey, deedOfScope, fieldCodeOf, FORM_SECTION, legalDeedFields} from '@liugong/shared';

/**
 * The fields of the deeds a deed rule can compare with (the establishment deed, the first amendment deed: COMPARE_SCOPES), by the key the
 * rule reads them with ("<field code>@<scope>"). `deeds` includes the deed being edited, with the values as they are typed.
 */
export function otherDeedValues(deeds: any[]): Record<string, unknown> {
  return Object.fromEntries(
    COMPARE_SCOPES.flatMap(({code}) => {
      const deed = deedOfScope(deeds, code);
      return deed ? legalDeedFields.map(f => [compareKey({compareFieldCode: fieldCodeOf(FORM_SECTION.FAP_DEEDS, f.key), compareScope: code}), deed[f.key]]) : [];
    }),
  );
}
