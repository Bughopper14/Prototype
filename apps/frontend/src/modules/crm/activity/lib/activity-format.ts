/** Labels, colours and times of the audit trail, and the search of the notifications. */
import type {SystemActivity} from '@/modules/crm/activity/lib/types';
import {ArrowUpRight, FolderCheck, Pencil, ShieldCheck, Sparkles, type LucideIcon, ScanLine, XCircle} from 'lucide-react';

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
    case 'REJECT':
    case 'DEED_REJECT':
      return {bg: '#fee2e2', text: '#b91c1c', icon: XCircle, label: 'Rejected'};
    case 'DEED_REMARKS':
      return {bg: '#f1f5f9', text: '#475569', icon: Pencil, label: 'Remarks'};
    case 'DEED_APPROVE':
    case 'APPROVE':
      return {bg: '#dcfce7', text: '#15803d', icon: ShieldCheck, label: 'Approved'};
    case 'DEED_SUBMIT':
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

const asDate = (isoString: string) => {
  const d = new Date(isoString);
  return Number.isNaN(d.getTime()) ? null : d;
};

export const formatTime = (isoString: string) =>
  asDate(isoString)?.toLocaleString('en-GB', {day: '2-digit', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit'}) || 'Recently';

/** The day heading of the audit trail, and the time within that day. */
export const formatDay = (isoString: string) => asDate(isoString)?.toLocaleDateString('en-GB', {weekday: 'long', day: 'numeric', month: 'long', year: 'numeric'}) || 'Recently';
export const formatClock = (isoString: string) => asDate(isoString)?.toLocaleTimeString('en-GB', {hour: '2-digit', minute: '2-digit'}) || '';

/** Notifications that match the search text (title, message or company). */
export function filterNotifications<
  T extends {
    title: string;
    message: string;
    companyName?: string | null;
    applicationNumber?: string | null;
    authorityName?: string | null;
    targetRecipient?: string | null;
  },
>(list: T[], search: string) {
  return list.filter(n => {
    if (!search.trim()) return true;
    const term = search.toLowerCase();
    return (
      n.title.toLowerCase().includes(term) ||
      n.message.toLowerCase().includes(term) ||
      (n.companyName && n.companyName.toLowerCase().includes(term)) ||
      (n.applicationNumber && n.applicationNumber.toLowerCase().includes(term)) ||
      (n.authorityName && n.authorityName.toLowerCase().includes(term)) ||
      (n.targetRecipient && n.targetRecipient.toLowerCase().includes(term))
    );
  });
}
