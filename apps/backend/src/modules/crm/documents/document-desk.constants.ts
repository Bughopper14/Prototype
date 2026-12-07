/** Department code of the PIC Marketing and of the marketing authorities. */
export const DEPARTMENT_MARKETING = 'MKT';

/** Authority format: CRM_<use>_<departmentName>_APPROVE (or APPROVAL, APPROVER); the department name is the part before that ending. */
const AUTHORITY_WITH_USE = /^CRM_[^_]+_([A-Za-z0-9-]+)_(?:APPROVE|APPROVAL|APPROVER)$/i;
const AUTHORITY_ENDING = /_([A-Za-z0-9-]+)_(?:APPROVE|APPROVAL|APPROVER)$/i;
const PIC_MARKETING_NAME = /pic\s*marketing/i;

/** Department tokens written in more than one way, and the code they stand for. */
const DEPARTMENT_ALIASES: Record<string, string> = {
  MGMT: 'MANAGEMENT',
  MGT: 'MANAGEMENT',
  MANAGEMENT: 'MANAGEMENT',
  MARKETING: DEPARTMENT_MARKETING,
  MKT: DEPARTMENT_MARKETING,
  PIC: DEPARTMENT_MARKETING,
  LEGAL: 'LEGAL',
  LEGAL_BIZ: 'LEGAL',
  LEGAL_COMP: 'LEGAL',
};

/** The department an authority name belongs to, or null when the name says none. */
export function departmentOfAuthority(authorityName: string): string | null {
  if (!authorityName) return null;
  if (PIC_MARKETING_NAME.test(authorityName)) return DEPARTMENT_MARKETING;
  const m = authorityName.match(AUTHORITY_WITH_USE) || authorityName.match(AUTHORITY_ENDING);
  const token = (m?.[1] || '').toUpperCase();
  if (!token) return null;
  return DEPARTMENT_ALIASES[token] ?? token;
}
