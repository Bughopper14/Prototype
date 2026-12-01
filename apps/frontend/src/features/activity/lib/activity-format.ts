/** Labels, colours and stage filtering used by the activity feed. */
import type {SystemActivity} from '@/features/activity/lib/types';
import {SCREEN} from '@/shared/master-data';
import {ArrowUpRight, FolderCheck, Pencil, ShieldCheck, Sparkles, type LucideIcon, ScanLine} from 'lucide-react';

export interface ActivityStageOption {
  code: string;
  name: string;
  formCode?: string | null;
}

const FAP_STAGE_SECTIONS = new Set([
  'Customer & PIC',
  'Stakeholders',
  'Legal',
  'FAP',
  'FAP Form',
  'Documents',
  'Workflow',
]);

/** Resolves which stage an activity belongs to, handling both explicit `stage` and legacy null-stage logs. */
export function resolveActivityStageCode(item: SystemActivity, stages: ActivityStageOption[]): string | null {
  if (!stages.length) return item.stage || null;

  if (item.stage) {
    const matched = stages.find(s => s.code.toLowerCase() === item.stage!.toLowerCase());
    return matched ? matched.code : item.stage;
  }

  const titleLower = (item.title || '').trim().toLowerCase();
  const byTitle = stages.find(
    s =>
      titleLower.startsWith(`${s.name.toLowerCase()} `) ||
      titleLower.startsWith(`${s.code.toLowerCase()} `) ||
      titleLower.includes(s.code.toLowerCase()),
  );
  if (byTitle) return byTitle.code;

  if (item.tabIndex === 8 || item.section === 'Pre Analysis form') {
    const pre = stages.find(
      s =>
        String(s.formCode || '').toUpperCase().includes('PRE') ||
        /pre.?analysis/i.test(s.code) ||
        /pre.?analysis/i.test(s.name),
    );
    if (pre) return pre.code;
  }

  if (
    item.tabIndex === 0 ||
    item.tabIndex === 1 ||
    item.tabIndex === 4 ||
    item.tabIndex === 5 ||
    item.tabIndex === 6 ||
    FAP_STAGE_SECTIONS.has(item.section)
  ) {
    const fap =
      stages.find(s => String(s.formCode || '').toUpperCase() === SCREEN.FAP || /fap/i.test(s.code)) || stages[0];
    return fap ? fap.code : null;
  }

  return null;
}

export interface ActionBadge {
  bg: string;
  text: string;
  icon: LucideIcon;
  label: string;
}

export const getActionBadge = (type: string): ActionBadge => {
  switch (type) {
    case 'CREATE':
      return {bg: '#e0f2fe', text: '#0369a1', icon: Sparkles, label: 'Created'};
    case 'APPROVE':
      return {bg: '#dcfce7', text: '#15803d', icon: ShieldCheck, label: 'Approved'};
    case 'SUBMIT':
      return {bg: '#e0e7ff', text: '#4338ca', icon: ArrowUpRight, label: 'Submitted'};
    case 'OCR_SCAN':
      return {bg: '#f3e8ff', text: '#7e22ce', icon: ScanLine, label: 'OCR scan'};
    case 'VERIFY':
      return {bg: '#ccfbf1', text: '#0f766e', icon: FolderCheck, label: 'Verified'};
    default:
      return {bg: '#fef3c7', text: '#b45309', icon: Pencil, label: 'Updated'};
  }
};

export const formatTime = (isoString: string) => {
  try {
    const d = new Date(isoString);
    if (isNaN(d.getTime())) return 'Recently';
    return d.toLocaleString('en-GB', {
      day: '2-digit',
      month: 'short',
      year: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
    });
  } catch {
    return 'Recently';
  }
};

/** Notifications that match the search text (title, message or company). */
export function filterNotifications<
  T extends {title: string; message: string; companyName?: string | null},
>(list: T[], search: string) {
  return list.filter(n => {
    if (!search.trim()) return true;
    const term = search.toLowerCase();
    return (
      n.title.toLowerCase().includes(term) ||
      n.message.toLowerCase().includes(term) ||
      (n.companyName && n.companyName.toLowerCase().includes(term))
    );
  });
}
