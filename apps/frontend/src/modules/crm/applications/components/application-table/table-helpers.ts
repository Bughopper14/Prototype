import {masterDisplayValue, type useMasterData} from '@/shared/master-data';

export function formatDisplayDate(val: any): string {
  if (!val) return '–';
  const d = new Date(val);
  if (isNaN(d.getTime())) return '–';
  const months = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
  return `${d.getDate()} ${months[d.getMonth()]} ${d.getFullYear()}`;
}

export function getInitials(name?: string | null, id?: any): string {
  if (!name && !id) return '–';
  if (!name) return `U${id}`;
  const parts = name.trim().split(/\s+/);
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return (parts[0][0] + parts[parts.length - 1][0]).toUpperCase();
}

export const resolveBranchName = (masterData: ReturnType<typeof useMasterData>, code?: string | null) =>
  code ? masterDisplayValue(masterData, 'branchCode', code) : '';
