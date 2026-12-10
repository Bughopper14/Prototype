/** Grouping helpers for role authorities (extracted from trailing action token via regex). */
import type {Row} from '@/modules/users/user-management/lib/types';

const ACTION_PRIORITY = [
  'ACCESS',
  'VIEW',
  'ALL',
  'CREATE',
  'QUICK-ADD',
  'EDIT',
  'MANAGE',
  'UPLOAD',
  'DELETE',
  'SUBMIT',
  'START-REVIEW',
  'APPROVE',
  'APPROVAL',
  'ADMIN',
];

export type AuthorityActionGroup = {
  action: string;
  items: Row[];
};

/**
 * Extracts the trailing action token from an authority code via regex
 * (e.g. `CRM_CUSTOMER_VIEW` -> `VIEW`, `CRM_WORKFLOW_START-REVIEW` -> `START-REVIEW`).
 */
export function extractAuthorityAction(authorityName: unknown): string {
  const code = String(authorityName ?? '').trim();
  if (!code) return 'OTHER';
  const byUnderscore = /_([A-Za-z0-9-]+)$/.exec(code);
  if (byUnderscore) return byUnderscore[1].toUpperCase();
  const lastWord = /([A-Za-z0-9-]+)$/.exec(code);
  return lastWord ? lastWord[1].toUpperCase() : 'OTHER';
}

export function compareAuthorityActions(a: string, b: string): number {
  if (a === b) return 0;
  if (a === 'OTHER') return 1;
  if (b === 'OTHER') return -1;
  const ia = ACTION_PRIORITY.indexOf(a);
  const ib = ACTION_PRIORITY.indexOf(b);
  if (ia !== -1 && ib !== -1) return ia - ib;
  if (ia !== -1) return -1;
  if (ib !== -1) return 1;
  return a.localeCompare(b);
}

/** Groups authority rows by their trailing regex action token in priority order. */
export function groupAuthoritiesByAction(authorities: readonly Row[]): AuthorityActionGroup[] {
  const map = new Map<string, Row[]>();
  for (const auth of authorities) {
    const action = extractAuthorityAction(auth.authority_name);
    const bucket = map.get(action);
    if (bucket) bucket.push(auth);
    else map.set(action, [auth]);
  }
  return Array.from(map.entries())
    .sort(([a], [b]) => compareAuthorityActions(a, b))
    .map(([action, items]) => ({action, items}));
}

/** Whether the selected application in RoleForm uses CRM Dashboard authority grouping. */
export function isCrmDashboardRole(
  appName: unknown,
  roleAppName: unknown,
  authorities: readonly Row[],
): boolean {
  const primary = String(appName || roleAppName || '').trim().toLowerCase();
  if (primary === 'crm dashboard') return true;
  if (!primary && authorities.length > 0) {
    return authorities.every(a => /^CRM_/i.test(String(a.authority_name || '')));
  }
  return false;
}
