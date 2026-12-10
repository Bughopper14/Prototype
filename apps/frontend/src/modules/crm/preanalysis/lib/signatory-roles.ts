/** The roles that sign the Pre-Analysis come from Master Data (Signatory Roles). */
import {FORM_SECTION, fieldCodeOf, fieldKeyOfCode, type MasterItem} from '@liugong/shared';

/** The role as printed on the form: "Propose by :". */
export const roleLabel = (role: Pick<MasterItem, 'name'>) => `${role.name} :`;

/** The form field a role answers, from its master code (PROPOSED-BY answers PRE-ANALYSIS-FORM.EXPERT-JUDGEMENT-CONCLUSION.PROPOSED-BY): the fields the workflow can require. */
export const roleFieldCode = (code: string) => fieldCodeOf(FORM_SECTION.PA_EXPERT, code);

/** Where the signers of a role are saved in the Pre-Analysis data (proposedBy for PROPOSED-BY). */
export const roleFieldKey = (code: string) => fieldKeyOfCode(roleFieldCode(code));

/** The role text without its colon, to compare what was typed with the master names. */
export const roleKey = (label: string) => label.replace(/[:\s]+$/g, '').trim().toLowerCase();
