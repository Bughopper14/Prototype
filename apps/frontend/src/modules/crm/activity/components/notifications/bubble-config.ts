/** Shared configuration, persistence, and sample payloads for live notification bubble variants. */
import type {SystemNotificationItem} from '@/modules/crm/activity/lib/types';

export type BubbleVariant = 'clean-card' | 'navy-pill' | 'glass-toast' | 'compact-chip';
export type BubblePosition = 'top-right' | 'bottom-right';

export interface BubbleVariantOption {
  id: BubbleVariant;
  name: string;
  tagline: string;
}

export const BUBBLE_VARIANTS: BubbleVariantOption[] = [
  {
    id: 'clean-card',
    name: 'Clean Accent',
    tagline: 'White card with semantic accent stripe and clear CTA button',
  },
  {
    id: 'navy-pill',
    name: 'Navy Float',
    tagline: 'Deep LiuGong navy surface with crisp white type and bright pill CTA',
  },
  {
    id: 'glass-toast',
    name: 'Soft Glass',
    tagline: 'Frosted translucent bubble with glowing semantic icon halo',
  },
  {
    id: 'compact-chip',
    name: 'Compact Pill',
    tagline: 'Streamlined horizontal bubble pill with minimal workspace footprint',
  },
];

const VARIANT_KEY = 'crm.notifBubbleVariant';
const POSITION_KEY = 'crm.notifBubblePosition';

export function loadBubbleVariant(): BubbleVariant {
  try {
    const raw = window.localStorage.getItem(VARIANT_KEY);
    if (raw === 'clean-card' || raw === 'navy-pill' || raw === 'glass-toast' || raw === 'compact-chip') {
      return raw;
    }
  } catch {
    // ignore storage access issues
  }
  return 'clean-card';
}

export function saveBubbleVariant(variant: BubbleVariant) {
  try {
    window.localStorage.setItem(VARIANT_KEY, variant);
  } catch {
    // ignore storage access issues
  }
}

export function loadBubblePosition(): BubblePosition {
  try {
    const raw = window.localStorage.getItem(POSITION_KEY);
    if (raw === 'top-right' || raw === 'bottom-right') return raw;
  } catch {
    // ignore storage access issues
  }
  return 'top-right';
}

export function saveBubblePosition(position: BubblePosition) {
  try {
    window.localStorage.setItem(POSITION_KEY, position);
  } catch {
    // ignore storage access issues
  }
}

export interface BubbleSamplePreset {
  key: string;
  label: string;
  type: 'WORKFLOW' | 'DOCUMENT' | 'DEED' | 'PIC';
  action: 'ACTION' | 'APPROVED' | 'REJECTED' | 'ASSIGNED';
  title: string;
  message: string;
  stageCode?: string | null;
}

export const BUBBLE_SAMPLE_PRESETS: BubbleSamplePreset[] = [
  {
    key: 'workflow-action',
    label: 'Workflow Action',
    type: 'WORKFLOW',
    action: 'ACTION',
    title: 'Waiting for your approval: FAP-STAGE · level 1',
    message: 'FAP-STAGE · level 1 needs your approval (Credit Analyst Officer) · submitted by Marketing',
    stageCode: 'FAP-STAGE',
  },
  {
    key: 'workflow-approved',
    label: 'Workflow Approved',
    type: 'WORKFLOW',
    action: 'APPROVED',
    title: 'FAP-STAGE · level 2 approved',
    message: 'Approved at level 2 · ready for next stage',
    stageCode: 'FAP-STAGE',
  },
  {
    key: 'document-rejected',
    label: 'Document Rejected',
    type: 'DOCUMENT',
    action: 'REJECTED',
    title: 'Formulir Aplikasi Pembiayaan · level 1 was rejected',
    message: 'Reviewer: "Please re-upload signed scan"',
    stageCode: 'FAP-STAGE',
  },
  {
    key: 'deed-approved',
    label: 'Deed Approved',
    type: 'DEED',
    action: 'APPROVED',
    title: 'Establishment deed No. 1 approved',
    message: 'Legal verified establishment deed',
    stageCode: 'FAP-STAGE',
  },
];

/** Builds a realistic sample notification backed by the newest application when available so click-redirect also works in preview. */
export function buildSampleBubbleItem(
  preset: BubbleSamplePreset,
  currentUserId?: number | string | null,
  sampleApp?: {id?: string; applicationNumber?: string | null; companyName?: string | null} | null,
): SystemNotificationItem {
  const now = new Date().toISOString();
  return {
    id: `preview:${preset.key}:${Date.now()}:${Math.random().toString(36).slice(2, 6)}`,
    applicationId: sampleApp?.id,
    applicationNumber: sampleApp?.applicationNumber ?? 'A-001-26-00001',
    companyName: sampleApp?.companyName ?? 'PT Contoh Energi Nusantara',
    stageCode: preset.stageCode ?? 'FAP-STAGE',
    stageName: preset.stageCode ?? 'FAP-STAGE',
    type: preset.type,
    action: preset.action,
    recipientUserId: currentUserId != null && currentUserId !== '' ? Number(currentUserId) : 0,
    title: preset.title,
    message: preset.message,
    createdAt: now,
    isRead: false,
    readAt: null,
    isLiveAction: true,
  };
}
