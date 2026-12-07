/**
 * Splits an application's deeds into the four Legal sections:
 * 1. draftDeeds      - NOT_STARTED or REJECTED deeds (not yet submitted or returned for revision)
 * 2. waitingDeeds    - IN_APPROVAL deeds awaiting reviewer decision
 * 3. activeDeeds     - Fully APPROVED latest amendment (first) + primary establishment (second)
 * 4. historicalDeeds - Older fully APPROVED amendments superseded by a newer amendment
 */
import {isDeedReopened} from '@/modules/crm/fap/legal/lib/deed-approver-labels';
import {deedApprovalStatus} from '@liugong/shared';

function deedTime(d: any) {
  return Date.parse(String(d?.deedDate || d?.createdAt || '')) || 0;
}

function compareNewestDeed(a: any, b: any) {
  const diff = deedTime(b) - deedTime(a);
  if (diff !== 0) return diff;
  if (a?.type !== b?.type) {
    if (a?.type === 'amendment') return -1;
    if (b?.type === 'amendment') return 1;
  }
  return String(b?.approval?.decidedAt || b?.createdAt || '').localeCompare(String(a?.approval?.decidedAt || a?.createdAt || ''));
}

function compareOldestDeed(a: any, b: any) {
  const diff = deedTime(a) - deedTime(b);
  if (diff !== 0) return diff;
  return String(a?.createdAt || '').localeCompare(String(b?.createdAt || ''));
}

export function classifyDeeds(deeds: any[], application: any) {
  const establishmentDeeds = deeds.filter((d: any) => d.type === 'establishment');
  const amendmentDeeds = deeds.filter((d: any) => d.type === 'amendment');

  // 1. Drafts: not submitted yet or returned/rejected/reopened for revision
  const draftDeeds = deeds
    .filter((d: any) => {
      const s = deedApprovalStatus(d);
      if (isDeedReopened(application, d)) return true;
      return s !== 'IN_APPROVAL' && s !== 'APPROVED';
    })
    .slice()
    .sort(compareNewestDeed);

  // 2. Waiting for review: submitted and currently IN_APPROVAL
  const waitingDeeds = deeds
    .filter((d: any) => deedApprovalStatus(d) === 'IN_APPROVAL' && !isDeedReopened(application, d))
    .slice()
    .sort(compareNewestDeed);

  // 3. Approved deeds -> split strictly into Active deeds & History
  const approvedDeeds = deeds.filter(
    (d: any) => deedApprovalStatus(d) === 'APPROVED' && !isDeedReopened(application, d),
  );
  const approvedEstablishments = approvedDeeds.filter((d: any) => d.type === 'establishment');
  const approvedAmendments = approvedDeeds.filter((d: any) => d.type === 'amendment');

  const matchesCustomerEst = (d: any) =>
    Boolean(
      (application?.customer?.establishmentActNo && d.deedNumber === application.customer.establishmentActNo) ||
        (application?.establishmentActNo && d.deedNumber === application.establishmentActNo),
    );

  const matchedEst = approvedEstablishments.find(matchesCustomerEst) || establishmentDeeds.find(matchesCustomerEst);
  const primaryEstablishmentDeed =
    approvedEstablishments.find(matchesCustomerEst) ||
    approvedEstablishments.slice().sort(compareOldestDeed)[0] ||
    null;

  const sortedAmendments = approvedAmendments.slice().sort(compareNewestDeed);
  const latestAmendmentDeed = sortedAmendments[0] || amendmentDeeds.slice().sort(compareNewestDeed)[0] || null;
  const activeAmendmentDeed = sortedAmendments[0] || null;

  // Active deeds: latest fully approved Amendment FIRST, then primary fully approved Establishment SECOND
  const activeDeeds: any[] = [];
  if (activeAmendmentDeed) {
    activeDeeds.push(activeAmendmentDeed);
  }
  if (primaryEstablishmentDeed && primaryEstablishmentDeed.id !== activeAmendmentDeed?.id) {
    activeDeeds.push(primaryEstablishmentDeed);
  }
  for (const d of approvedDeeds) {
    if (d.type !== 'establishment' && d.type !== 'amendment' && !activeDeeds.some(a => a.id === d.id)) {
      activeDeeds.push(d);
    }
  }

  // History: older fully approved amendment deeds (empty when <= 1 approved amendment exists)
  const activeIdSet = new Set(activeDeeds.map((d: any) => d.id));
  const olderApprovedAmendments = sortedAmendments.slice(1);
  const replacedByMap: Record<string, string> = {};
  olderApprovedAmendments.forEach((d: any, idx: number) => {
    const newer = idx === 0 ? activeAmendmentDeed : olderApprovedAmendments[idx - 1];
    if (newer?.deedNumber) replacedByMap[d.id] = newer.deedNumber;
  });

  const extraApprovedEstablishments = approvedEstablishments.filter((d: any) => d.id !== primaryEstablishmentDeed?.id);
  const historicalDeeds = [...olderApprovedAmendments, ...extraApprovedEstablishments].sort(compareNewestDeed);

  return {
    establishmentDeeds,
    amendmentDeeds,
    matchedEst,
    primaryEstablishmentDeed,
    sortedAmendments,
    latestAmendmentDeed,
    activeAmendmentDeed,
    draftDeeds,
    waitingDeeds,
    activeDeeds,
    activeIdSet,
    historicalDeeds,
    replacedByMap,
  };
}
