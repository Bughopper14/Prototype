/**
 * The section names of the FAP and the Pre-analysis, one list each, shared by the screens and the server (comparison rows, activity log).
 */

export const FAP_SECTION_NAMES = [
  {id: 'fap-preview-sec-header', no: 1, title: 'Debtor Identity & Classification', short: 'Identity'},
  {id: 'fap-preview-sec-company', no: 2, title: 'Registration Office & Company Domicile', short: 'Domicile'},
  {id: 'fap-preview-sec-business', no: 3, title: 'Business Profile & Deed Legality', short: 'Business Profile'},
  {id: 'fap-preview-sec-pic', no: 4, title: 'Primary Contact / Person in Charge (PIC)', short: 'PIC'},
  {id: 'fap-preview-sec-purpose-assets', no: 5, title: 'Financing Purpose & List of Fixed Assets', short: 'Purpose & Assets'},
  {id: 'fap-preview-sec-projects', no: 6, title: 'Industry Segmentation & Active Projects', short: 'Projects'},
  {id: 'fap-preview-sec-banks', no: 7, title: 'References', short: 'References'},
  {id: 'fap-preview-sec-proposal', no: 8, title: 'Financing Proposal', short: 'Financing Proposal'},
  {id: 'fap-preview-sec-financial', no: 9, title: 'Financial Statements', short: 'Financial Statements'},
] as const;

const byId = new Map<string, (typeof FAP_SECTION_NAMES)[number]>(FAP_SECTION_NAMES.map(s => [s.id, s]));

/** Full name, e.g. "Registration Office & Company Domicile". */
export const fapSectionTitle = (id: string) => byId.get(id)?.title ?? '';
/** Chip name, e.g. "Domicile". */
export const fapSectionShort = (id: string) => byId.get(id)?.short ?? '';
/** Numbered chip name, e.g. "2. Domicile". */
export const fapSectionChip = (id: string) => (byId.has(id) ? `${byId.get(id)!.no}. ${byId.get(id)!.short}` : '');
/** Numbered full name, e.g. "2. Registration Office & Company Domicile". */
export const fapSectionHeading = (id: string) => (byId.has(id) ? `${byId.get(id)!.no}. ${byId.get(id)!.title}` : '');
/** Two-digit step of a form card, e.g. "02". */
export const fapSectionStep = (id: string) => (byId.has(id) ? String(byId.get(id)!.no).padStart(2, '0') : '');

/** Which FAP section a compared sheet cell belongs to, by the start of its cell name (`fap-cell-<cell>`). */
export const FAP_CELL_SECTIONS: [RegExp, string][] = [
  [/^(fapNumber|sign-)/, 'fap-preview-sec-header'],
  [/^(sh-|proj-)/, 'fap-preview-sec-projects'],
  [/^(purpose-|asset-)/, 'fap-preview-sec-purpose-assets'],
  [/^(seg-|role-)/, 'fap-preview-sec-projects'], // the segmentation checklist and the main business role are on form card 6
  [/^shareholderDeedRef$/, 'fap-preview-sec-business'], // "Based on Act No" belongs to card 3 (Business Profile & Deed Legality)
  [/^ref-/, 'fap-preview-sec-banks'],
  [/^(tc-|prop-|doc-)/, 'fap-preview-sec-proposal'],
  [/^fin-/, 'fap-preview-sec-financial'],
];

/** The FAP section id of a sheet cell name (with or without the `fap-cell-` prefix). */
export const fapCellSectionId = (cell: string) => FAP_CELL_SECTIONS.find(([start]) => start.test(cell.replace(/^fap-cell-/, '')))?.[1] ?? 'fap-preview-sec-header';

export const PA_SECTION_NAMES = [
  {id: '1', title: 'General Information', short: 'General'},
  {id: '2', title: 'Project Information', short: 'Project'},
  {id: '3', title: 'Customer & Group Background', short: 'Customer & Group'},
  {id: '4', title: 'Equipment Possibility of Success', short: 'Equipment'},
  {id: '5', title: 'Unit Delivery Status & QA Check', short: 'Delivery & QA'},
  {id: '6', title: 'Cross-Check with Dealer / LMI', short: 'Dealer / LMI'},
  {id: '7', title: 'Preliminary Assessment', short: 'Assessment'},
] as const;

const paById = new Map<string, (typeof PA_SECTION_NAMES)[number]>(PA_SECTION_NAMES.map(s => [s.id, s]));

/** Full name, e.g. "Project Information". */
export const paSectionTitle = (id: string) => paById.get(id)?.title ?? '';
/** Chip name, e.g. "Project". */
export const paSectionShort = (id: string) => paById.get(id)?.short ?? '';
/** Numbered chip name, e.g. "2. Project". */
export const paSectionChip = (id: string) => (paById.has(id) ? `${id}. ${paById.get(id)!.short}` : '');
/** Numbered full name, e.g. "2. Project Information". */
export const paSectionHeading = (id: string) => (paById.has(id) ? `${id}. ${paById.get(id)!.title}` : '');
/** Two-digit step of a form card, e.g. "02". */
export const paSectionStep = (id: string) => (paById.has(id) ? id.padStart(2, '0') : '');
