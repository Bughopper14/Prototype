/**
 * Pure presentation and matching helpers for the Stakeholders tab
 * (Owners & board, Ownership history, and Stakeholder detail drawer).
 */
import {date} from '@/shared/lib/format';
import {formatFieldDisplayValue} from '@/shared/master-data';
import {stakeholderFields} from '@liugong/shared';
import {deedNoLabel} from '@/modules/crm/fap/legal/lib/deed-number';

const POSITIONS_FIELD = stakeholderFields.find(f => f.key === 'positions');

export function stakeholderFullName(person: any, fallback = 'Stakeholder'): string {
  return (
    [person?.firstName, person?.middleName, person?.lastName].filter(Boolean).join(' ').trim() ||
    String(person?.name || '').trim() ||
    fallback
  );
}

export function isSameStakeholder(a: any, b: any): boolean {
  if (!a || !b) return false;
  if (a.id && b.id && a.id === b.id) return true;

  const normId = (p: any) => String(p?.idNumber || '').replace(/[.\-\s]/g, '').toUpperCase();
  const idA = normId(a);
  const idB = normId(b);
  if (idA && idB) return idA === idB;

  const normSec = (p: any) =>
    String(p?.idNumberSecondary || p?.taxId || p?.npwp || '').replace(/[.\-\s]/g, '').toUpperCase();
  const secA = normSec(a);
  const secB = normSec(b);
  if (secA && secB) return secA === secB;

  const normName = (p: any) => stakeholderFullName(p, '').toLowerCase().replace(/\s+/g, ' ').trim();
  const nameA = normName(a);
  const nameB = normName(b);
  return Boolean(nameA) && nameA === nameB;
}

export function stakeholderSecondaryId(person: any): string {
  return String(
    person?.idNumberSecondary || person?.taxId || person?.npwp || person?.permitNumber || person?.niora || '',
  ).trim();
}

export function stakeholderInitials(name?: string | null): string {
  const parts = String(name || '')
    .trim()
    .split(/\s+/)
    .filter(Boolean);
  if (parts.length === 0) return 'S';
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return `${parts[0][0]}${parts[parts.length - 1][0]}`.toUpperCase();
}

export function formatStakeholderPct(value: any): string {
  const n = Number(value || 0);
  if (!Number.isFinite(n)) return '0';
  return Number.isInteger(n) ? String(n) : n.toFixed(2).replace(/\.?0+$/, '');
}

export function formatIdentityDisplay(raw?: string | null): string {
  const s = String(raw || '').trim();
  if (!s) return '—';
  const digits = s.replace(/\D/g, '');
  if (digits.length === 16 && /^\d+$/.test(s.replace(/\s+/g, ''))) {
    return `${digits.slice(0, 4)} ${digits.slice(4, 8)} ${digits.slice(8, 12)} ${digits.slice(12, 16)}`;
  }
  return s;
}

export function resolveStakeholderRole(person: any, master: any): string {
  if (!person) return '—';
  const fromMaster =
    POSITIONS_FIELD && person.positions ? formatFieldDisplayValue(POSITIONS_FIELD, person.positions, master) : '';
  const resolved = String(fromMaster || person.position || person.role || '').trim();
  return resolved || '—';
}

export function canStakeholderSign(person: any): boolean {
  return (
    String(person?.signatory || '').toUpperCase() === 'YES' ||
    person?.signatory === true ||
    String(person?.representativeType || '')
      .toUpperCase()
      .includes('SIGN')
  );
}

export function stakeholderTypeLabel(person: any): string {
  return String(person?.stakeholderType || '').toUpperCase() === 'CORPORATE' ? 'Corporate' : 'Individual';
}

export function formatDeedPillLabel(deed: any, kind: 'id' | 'en' = 'id'): string {
  if (!deed) return '—';
  const isEst = deed.type === 'establishment';
  const typeLabel =
    kind === 'id' ? (isEst ? 'Akta Pendirian' : 'Akta Perubahan') : isEst ? 'Establishment' : 'Amendment';
  const numPart = deed.deedNumber ? `${deedNoLabel(deed.deedNumber)}` : 'No. —';
  const datePart = deed.deedDate ? ` - ${date(deed.deedDate)}` : '';
  return `${typeLabel} ${numPart}${datePart}`;
}

export function resolveDeedCategories(deed: any, master: any): Array<{id: string; code: string; name: string}> {
  const catalog: any[] = master?.remarkCategoryId || [];
  const rawIds: string[] =
    Array.isArray(deed?.remarkCategoryIds) && deed.remarkCategoryIds.length > 0
      ? deed.remarkCategoryIds
      : deed?.remarkCategoryId
        ? [deed.remarkCategoryId]
        : [];

  if (rawIds.length === 0 && deed?.type === 'establishment') {
    return [{id: 'establishment-default', code: 'ESTABLISHMENT-DEED', name: 'Pendirian akta'}];
  }

  return rawIds.map(raw => {
    const match = catalog.find(c => c.id === raw || c.value === raw || c.name === raw);
    return {
      id: raw,
      code: String(match?.code || raw).toUpperCase(),
      name: String(match?.name || raw),
    };
  });
}

const rupiahText = (v: unknown) => {
  const n = Number(v);
  return Number.isFinite(n) && n > 0 ? `Rp ${n.toLocaleString('id-ID')}` : '—';
};

/**
 * What changed for one person against the same person on the deed before: shares, position, deposited capital and the right to sign.
 * One text per change ("Position: Main Director → Director"); empty when nothing changed.
 */
export function stakeholderChanges(person: any, prev: any, master: any): string[] {
  const out: string[] = [];
  const pct = Number(person?.sharePercentage || 0);
  const prevPct = Number(prev?.sharePercentage || 0);
  if (Math.abs(pct - prevPct) >= 0.01) out.push(`Shares: ${formatStakeholderPct(prevPct)}% → ${formatStakeholderPct(pct)}%`);
  const role = resolveStakeholderRole(person, master);
  const prevRole = resolveStakeholderRole(prev, master);
  if (role !== prevRole) out.push(`Position: ${prevRole} → ${role}`);
  const capital = rupiahText(person?.depositedCapital);
  const prevCapital = rupiahText(prev?.depositedCapital);
  if (capital !== prevCapital) out.push(`Deposited capital: ${prevCapital} → ${capital}`);
  const sign = canStakeholderSign(person);
  if (sign !== canStakeholderSign(prev)) out.push(`Can sign: ${canStakeholderSign(prev) ? 'Yes' : 'No'} → ${sign ? 'Yes' : 'No'}`);
  return out;
}

/** The people of the deed before who are not on this deed any more. */
export function stakeholdersLeft(rows: any[], prevRows: any[]): any[] {
  return prevRows.filter(p => !rows.some(r => isSameStakeholder(r, p)));
}
