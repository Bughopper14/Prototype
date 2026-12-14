/** The roles that sign the Pre-Analysis come from Master Data (Signatory Roles). */
import {FORM_SECTION, fieldCodeOf, fieldKeyOfCode, type MasterItem} from '@liugong/shared';

/** The role as printed on the form: "Propose by :". */
export const roleLabel = (role: Pick<MasterItem, 'name'>) => `${role.name} :`;

/**
 * Where the screen keeps a copy of the signers of a role in the Pre-Analysis data (proposedBy for PROPOSED-BY). It is not a form field:
 * the signatories are one list, and its columns (SIGNATORY-ROLE, SIGNATORY-NAME, SIGNATORY-POSITION) are the fields (user, 2026-12-11).
 */
export const roleFieldKey = (code: string) => fieldKeyOfCode(fieldCodeOf(FORM_SECTION.PA_EXPERT, code));

/** The role text without its colon, to compare what was typed with the master names. */
export const roleKey = (label: string) => label.replace(/[:\s]+$/g, '').trim().toLowerCase();
