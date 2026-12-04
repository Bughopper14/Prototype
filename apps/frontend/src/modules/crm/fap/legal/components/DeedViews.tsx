import {StakeholdersView} from '@/modules/crm/fap/legal/components/stakeholders/StakeholdersView';

export const deedNames: Record<string, string> = {
  establishment: 'Establishment Deed',
  amendment: 'Amendment Deed',
};

export function legalDeedList(legal: any, application: any) {
  const appId = application?.id || 'app';
  const entered: any[] = Array.isArray(legal.deeds) ? legal.deeds : [];
  const system: any[] = [];
  const estNo = String(application?.customer?.establishmentActNo || '')
    .trim()
    .toLowerCase();
  const latestNo = String(application?.latestDeedNo || '')
    .trim()
    .toLowerCase();
  const appStakeholders = Array.isArray(application?.stakeholders) ? application.stakeholders : [];

  if (application?.customer?.establishmentActNo) {
    system.push({
      id: `system-establishment-${appId}`,
      type: 'establishment',
      deedNumber: application.customer.establishmentActNo,
      deedDate: String(application.customer.establishmentDate || '').slice(0, 10),
      source: 'Sistem',
      stakeholders: entered.length === 0 ? appStakeholders : [],
    });
  }

  // Only generate system-amendment if latestDeedNo exists and is distinct from establishmentActNo
  if (application?.latestDeedNo && latestNo && latestNo !== estNo) {
    system.push({
      id: `system-amendment-${appId}`,
      type: 'amendment',
      deedNumber: application.latestDeedNo,
      deedDate: String(application.latestDeedDate || '').slice(0, 10),
      source: 'Sistem',
      stakeholders: [],
    });
  }

  // Filter out any system deed that already exists in entered (by ID or same deedNumber)
  const filteredSystem = system.filter(x => {
    const xNo = String(x.deedNumber || '')
      .trim()
      .toLowerCase();
    return !entered.some(
      y =>
        y.id === x.id ||
        (xNo &&
          String(y.deedNumber || '')
            .trim()
            .toLowerCase() === xNo),
    );
  });

  return [...filteredSystem, ...entered].filter(x => !legal.hiddenDeedIds?.includes(x.id));
}

export function StakeholderDeedView({
  legal,
  onOpenLegal,
}: {
  legal: any;
  onOpenLegal?: () => void;
}) {
  return <StakeholdersView legal={legal} onOpenLegal={onOpenLegal} />;
}
