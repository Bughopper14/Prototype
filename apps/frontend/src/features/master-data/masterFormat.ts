import type {MasterItem} from '@liugong/shared';

export interface MasterItemUsageInfo {
  usedIn: number;
  updatedAt: string | null;
  createdAt: string | null;
  lastChangedAt: string | null;
}

export interface MasterGroupUsagePayload {
  groupKey: string;
  hasActiveToggle: boolean;
  items: Record<string, MasterItemUsageInfo>;
}

export interface MasterOverviewMetaPayload {
  lastChangedAt: string | null;
  lastChangedBy: string | null;
  approvalsCount: number;
}

export interface MasterItemUsageApplication {
  id: string;
  applicationNumber: string;
  companyName: string;
  status: 'Approved' | 'In progress';
}

export interface MasterItemUsageDetailsPayload {
  groupKey: string;
  value: string;
  name: string;
  usedIn: number;
  inProgressCount: number;
  applications: MasterItemUsageApplication[];
  businessPartnersCount: number;
  childItemsCount: number;
  childLabel: string | null;
  workflowDocsCount: number;
  canDelete: boolean;
  blockReasons: string[];
}

export function itemUsageUrl(groupKey: string, value: string, parentValue?: string): string {
  const q = parentValue ? `?parentValue=${encodeURIComponent(parentValue)}` : '';
  return `/master-data/groups/${encodeURIComponent(groupKey)}/items/${encodeURIComponent(value)}/usage${q}`;
}

export function itemDeleteUrl(groupKey: string, value: string, parentValue?: string): string {
  const q = parentValue ? `?parentValue=${encodeURIComponent(parentValue)}` : '';
  return `/master-data/groups/${encodeURIComponent(groupKey)}/items/${encodeURIComponent(value)}${q}`;
}

const DATE_FMT = new Intl.DateTimeFormat('en-GB', {
  day: 'numeric',
  month: 'short',
  year: 'numeric',
});

export function formatMasterDate(value?: string | null): string {
  if (!value) return '—';
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return '—';
  return DATE_FMT.format(date);
}

export function formatUsedInCount(count: number): string {
  if (!count) return 'Not used yet';
  return count === 1 ? '1 application' : `${count} applications`;
}

export function formatCountLabel(count: number, singular: string, plural: string): string {
  return `${count} ${count === 1 ? singular : plural}`;
}

/** Counts active + total items displayed on the overview card for a category. */
export function overviewItemCount(items: MasterItem[] | undefined): number {
  return items ? items.length : 0;
}

export function escapeCsvCell(value: string | number | boolean | null | undefined): string {
  const raw = value === null || value === undefined ? '' : String(value);
  const safe = /^[=+\-@\t\r]/.test(raw) ? `'${raw}` : raw;
  return `"${safe.replace(/"/g, '""')}"`;
}

export function downloadCsv(
  filename: string,
  headers: string[],
  dataRows: Array<Array<string | number | boolean | null | undefined>>,
) {
  const lines = [
    headers.map(escapeCsvCell).join(','),
    ...dataRows.map(cells => cells.map(escapeCsvCell).join(',')),
  ];
  const blob = new Blob([`\uFEFF${lines.join('\r\n')}`], {type: 'text/csv;charset=utf-8;'});
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  link.remove();
  URL.revokeObjectURL(url);
}
