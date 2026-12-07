/** The roles that sign the Pre-Analysis come from Master Data (Signatory Roles). */
import type {MasterItem} from '@liugong/shared';

/** The role as printed on the form: "Propose by :". */
export const roleLabel = (role: Pick<MasterItem, 'name'>) => `${role.name} :`;

/** The form field a role answers, from its code (PROPOSED-BY answers proposedBy): the fields the workflow can require. */
export const roleFieldKey = (code: string) => code.toLowerCase().replace(/-([a-z])/g, (_, c: string) => c.toUpperCase());

/** The role text without its colon, to compare what was typed with the master names. */
export const roleKey = (label: string) => label.replace(/[:\s]+$/g, '').trim().toLowerCase();
