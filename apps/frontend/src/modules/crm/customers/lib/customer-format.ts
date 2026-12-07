import type {useMasterData} from '@/shared/master-data';

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

export function formatShortDate(raw: any): string {
  if (!raw) return '—';
  const d = new Date(raw);
  if (isNaN(d.getTime())) return '—';
  return `${d.getDate()} ${MONTHS[d.getMonth()]} ${d.getFullYear()}`;
}

export function formatNpwpDisplay(raw?: string | null): string {
  const s = String(raw || '').trim();
  if (!s) return '—';
  if (/[.-]/.test(s)) return s;
  const digits = s.replace(/\D/g, '');
  if (digits.length === 15) {
    return `${digits.slice(0, 2)}.${digits.slice(2, 5)}.${digits.slice(5, 8)}.${digits.slice(8, 9)}-${digits.slice(9, 12)}.${digits.slice(12, 15)}`;
  }
  return s;
}

export function cleanStageName(raw?: string | null): string {
  const s = String(raw || '').trim();
  if (!s) return '';
  return s
    .replace(/[-_ ]?STAGE$/i, '')
    .replace(/^PRE[-_ ]?ANALYSIS$/i, 'Pre-analysis');
}

export function segmentBadgeClass(typeLabel?: string | null): string {
  const lower = String(typeLabel || '').toLowerCase();
  if (lower.includes('commercial')) return 'commercial';
  if (lower.includes('micro')) return 'micro';
  if (lower.includes('makro') || lower.includes('macro')) return 'makro';
  return 'corporate';
}

export function branchName(master: ReturnType<typeof useMasterData>, code: string): string {
  return master.branchCode?.find(b => b.value === code)?.name || code;
}
