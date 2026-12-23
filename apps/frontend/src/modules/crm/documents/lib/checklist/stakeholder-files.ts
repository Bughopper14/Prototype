/** Groups stakeholder identity checklist files (KTP, Passport, NPWP, e-KITAS) by Legal deed. */
import {stakeholderDisplayName as sharedStakeholderDisplayName} from '@liugong/shared';
import {storedFileUrl} from '@/modules/crm/documents/lib/checklist/file-url';

export type StakeholderDocKind = 'KTP' | 'Passport' | 'NPWP' | 'e-KITAS' | 'Other';

export interface StakeholderFileEntry {
  file: any;
  stakeholderName: string;
  docKind: StakeholderDocKind;
}

export interface StakeholderDeedCounts {
  total: number;
  ktp: number;
  passport: number;
  npwp: number;
  kitas: number;
  other: number;
}

export interface StakeholderDeedGroup {
  key: string;
  deedNumber: string;
  title: string;
  kindLabel: string;
  deedDate: string | null;
  stakeholderCount: number;
  isFallback?: boolean;
  items: StakeholderFileEntry[];
  counts: StakeholderDeedCounts;
  breakdownParts: {label: string; count: number; tone: 'ktp' | 'passport' | 'npwp' | 'kitas' | 'other'}[];
}

function stakeholderDisplayName(s: any): string {
  const name = String(s?.name || '').trim();
  if (name) return name;
  const full = sharedStakeholderDisplayName(s);
  if (full !== 'Stakeholder') return full;
  return String(s?.idNumber || '').trim() || 'Stakeholder';
}

function detectStakeholderDocKind(file: any, stakeholder?: any): StakeholderDocKind {
  const upperName = String(file?.fileName || '').toUpperCase();
  if (upperName.startsWith('KTP_')) return 'KTP';
  if (upperName.startsWith('PASSPORT_')) return 'Passport';
  if (upperName.startsWith('NPWPSTAKEHOLDER_') || upperName.startsWith('NPWP_')) return 'NPWP';
  if (upperName.startsWith('KITAS_')) return 'e-KITAS';

  if (stakeholder) {
    const fileUrl = storedFileUrl(file);
    if (fileUrl) {
      if (stakeholder.ktpUrl === fileUrl) return 'KTP';
      if (stakeholder.passportUrl === fileUrl) return 'Passport';
      if (stakeholder.npwpUrl === fileUrl) return 'NPWP';
      if (stakeholder.kitasUrl === fileUrl) return 'e-KITAS';
    }
  }
  return 'Other';
}

function countItems(items: StakeholderFileEntry[]): StakeholderDeedCounts {
  const counts: StakeholderDeedCounts = {total: items.length, ktp: 0, passport: 0, npwp: 0, kitas: 0, other: 0};
  for (const it of items) {
    if (it.docKind === 'KTP') counts.ktp += 1;
    else if (it.docKind === 'Passport') counts.passport += 1;
    else if (it.docKind === 'NPWP') counts.npwp += 1;
    else if (it.docKind === 'e-KITAS') counts.kitas += 1;
    else counts.other += 1;
  }
  return counts;
}

function buildBreakdownParts(
  counts: StakeholderDeedCounts,
  docCode?: string | null,
): StakeholderDeedGroup['breakdownParts'] {
  const upper = String(docCode || '').toUpperCase();
  const isKtpPassport = upper === 'KTP-PASSPORT' || upper === 'KTP' || upper === 'PASSPORT';
  const isNpwpKitas = upper === 'NPWP-EKITAS' || upper === 'KITAS' || upper === 'NPWP_STAKEHOLDER' || upper === 'NPWPSTAKEHOLDER';

  const parts: StakeholderDeedGroup['breakdownParts'] = [];
  if (isKtpPassport) {
    parts.push({label: 'KTP', count: counts.ktp, tone: 'ktp'});
    parts.push({label: 'Passport', count: counts.passport, tone: 'passport'});
    if (counts.npwp > 0) parts.push({label: 'NPWP', count: counts.npwp, tone: 'npwp'});
    if (counts.kitas > 0) parts.push({label: 'e-KITAS', count: counts.kitas, tone: 'kitas'});
    if (counts.other > 0) parts.push({label: 'Other', count: counts.other, tone: 'other'});
    return parts;
  }
  if (isNpwpKitas) {
    parts.push({label: 'NPWP', count: counts.npwp, tone: 'npwp'});
    parts.push({label: 'e-KITAS', count: counts.kitas, tone: 'kitas'});
    if (counts.ktp > 0) parts.push({label: 'KTP', count: counts.ktp, tone: 'ktp'});
    if (counts.passport > 0) parts.push({label: 'Passport', count: counts.passport, tone: 'passport'});
    if (counts.other > 0) parts.push({label: 'Other', count: counts.other, tone: 'other'});
    return parts;
  }

  if (counts.ktp > 0) parts.push({label: 'KTP', count: counts.ktp, tone: 'ktp'});
  if (counts.passport > 0) parts.push({label: 'Passport', count: counts.passport, tone: 'passport'});
  if (counts.npwp > 0) parts.push({label: 'NPWP', count: counts.npwp, tone: 'npwp'});
  if (counts.kitas > 0) parts.push({label: 'e-KITAS', count: counts.kitas, tone: 'kitas'});
  if (counts.other > 0) parts.push({label: 'Other', count: counts.other, tone: 'other'});
  return parts;
}

function groupStakeholderFilesByDeed(
  files: any[],
  docCode: string | null | undefined,
  application: any,
): StakeholderDeedGroup[] {
  const deeds: any[] = Array.isArray(application?.legal?.deeds) ? application.legal.deeds : [];
  if (deeds.length === 0) return [];

  const stakeholderById = new Map<string, {deedKey: string; stakeholder: any}>();
  const stakeholderByUrl = new Map<string, {deedKey: string; stakeholder: any}>();
  const itemsByDeed = new Map<string, StakeholderFileEntry[]>();

  deeds.forEach((d, idx) => {
    const deedKey = String(d?.id || d?.deedNumber || `deed-${idx}`);
    itemsByDeed.set(deedKey, []);
    const stakeholders: any[] = Array.isArray(d?.stakeholders) ? d.stakeholders : [];
    for (const s of stakeholders) {
      if (s?.id) stakeholderById.set(String(s.id), {deedKey, stakeholder: s});
      for (const urlField of ['ktpUrl', 'passportUrl', 'npwpUrl', 'kitasUrl']) {
        const u = s?.[urlField];
        if (u && !stakeholderByUrl.has(u)) {
          stakeholderByUrl.set(u, {deedKey, stakeholder: s});
        }
      }
    }
  });

  const unassigned: StakeholderFileEntry[] = [];
  for (const file of files) {
    let matched = file?.stakeholderId ? stakeholderById.get(String(file.stakeholderId)) : undefined;
    if (!matched) {
      const fUrl = storedFileUrl(file);
      if (fUrl) matched = stakeholderByUrl.get(fUrl);
    }

    const docKind = detectStakeholderDocKind(file, matched?.stakeholder);
    const stakeholderName = matched
      ? stakeholderDisplayName(matched.stakeholder)
      : 'Unlinked stakeholder';

    const entry: StakeholderFileEntry = {file, stakeholderName, docKind};
    if (matched) {
      itemsByDeed.get(matched.deedKey)!.push(entry);
    } else {
      unassigned.push(entry);
    }
  }

  const groups: StakeholderDeedGroup[] = deeds.map((d, idx) => {
    const deedKey = String(d?.id || d?.deedNumber || `deed-${idx}`);
    const items = itemsByDeed.get(deedKey) || [];
    const counts = countItems(items);
    const isAmendment = d?.type === 'amendment';
    const deedNum = String(d?.deedNumber || '').trim();
    return {
      key: deedKey,
      deedNumber: deedNum,
      title: deedNum ? `Deed ${deedNum}` : isAmendment ? 'Amendment Deed' : 'Establishment Deed',
      kindLabel: isAmendment ? 'Amendment' : 'Establishment',
      deedDate: d?.deedDate || null,
      stakeholderCount: Array.isArray(d?.stakeholders) ? d.stakeholders.length : 0,
      items,
      counts,
      breakdownParts: buildBreakdownParts(counts, docCode),
    };
  });

  if (unassigned.length > 0) {
    const counts = countItems(unassigned);
    groups.push({
      key: '__unassigned__',
      deedNumber: '',
      title: 'Other files',
      kindLabel: 'Unlinked',
      deedDate: null,
      stakeholderCount: 0,
      isFallback: true,
      items: unassigned,
      counts,
      breakdownParts: buildBreakdownParts(counts, docCode),
    });
  }

  return groups;
}

/** The per-deed groups of a document that holds stakeholder files; none for any other document. */
export function stakeholderDeedGroups(files: any[], docCode: string | null | undefined, application: any): StakeholderDeedGroup[] {
  const groups = groupStakeholderFilesByDeed(files, docCode, application);
  return groups.some(g => !g.isFallback && g.items.length > 0) ? groups : [];
}
