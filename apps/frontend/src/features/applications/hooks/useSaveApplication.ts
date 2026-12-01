/** Save the application draft (customer, legal, business, financing) with mandatory-field checks. */
import {recordSystemActivity} from '@/features/activity/lib/activity-store';
import {computeApplicationDiff} from '@/features/activity/lib/application-diff';
import {
  bankReferencesWithComments,
  mergedProposal,
  proposalProfileValues,
} from '@/features/applications/lib/financing-proposal';
import {saveStakeholderScans} from '@/features/legal/lib/stakeholder-scans';
import {stakeholderForSave} from '@/features/legal/lib/stakeholder-values';
import {api} from '@/shared/lib/api';
import {hasAuthority} from '@/shared/lib/auth';
import {useMasterData} from '@/shared/master-data';

export function useSaveApplication({
  customerCategory,
  customerDraft,
  setCustomerDraft,
  tab,
  draft,
  setDraft,
  setBusy,
  setError,
  liveCompanyName,
  liveCompanyType,
  liveNib,
  liveNpwp,
  liveEstablishmentActNo,
  liveEstablishmentDate,
  liveNibDate,
  a,
  user,
  onChange,
  notify,
}: {
  customerCategory: string;
  customerDraft: any;
  setCustomerDraft: React.Dispatch<any>;
  tab: number;
  draft: any;
  setDraft: React.Dispatch<any>;
  setBusy: React.Dispatch<React.SetStateAction<boolean>>;
  setError: React.Dispatch<React.SetStateAction<string>>;
  liveCompanyName: string;
  liveCompanyType: string;
  liveNib: string;
  liveNpwp: string;
  liveEstablishmentActNo: string;
  liveEstablishmentDate: string;
  liveNibDate: string;
  a: any;
  user: any;
  onChange: (a: any) => void;
  notify: (s: string) => void;
}) {
  const master = useMasterData();
  async function save() {
    // FAP Stage is fully editable per specification
    setBusy(true);
    setError('');
    try {
      const hasPicData =
        draft.pic &&
        Object.values(draft.pic).some(
          v => v !== undefined && v !== null && String(v).trim() !== '' && String(v).trim() !== '-',
        );
      const cleanProjects = (draft.projects || []).filter(
        (p: any) =>
          p && Object.values(p).some((v: any) => v !== undefined && v !== null && String(v).trim() !== ''),
      );
      const safeProfileData = Object.fromEntries(
        Object.entries(draft).filter(
          ([k]) =>
            ![
              'proposal',
              'financialStatements',
              'legal',
              'stakeholders',
              'documentChecks',
              'approvalLogs',
              'signoffs',
              'ratios',
            ].includes(k),
        ),
      );
      if (
        !safeProfileData.latestDeedDate ||
        String(safeProfileData.latestDeedDate).trim() === '' ||
        String(safeProfileData.latestDeedDate) === 'null'
      ) {
        safeProfileData.latestDeedDate = null;
      }
      if (!safeProfileData.latestDeedNo || String(safeProfileData.latestDeedNo).trim() === '') {
        safeProfileData.latestDeedNo = null;
      }

      const resolvedName =
        liveCompanyName ||
        customerDraft?.companyName ||
        draft.customer?.companyName ||
        draft.companyName ||
        'New Company (Draft)';
      const customerPayload = {
        ...(draft.customer || {}),
        ...(customerDraft || {}),
        companyName: resolvedName,
        companyType: liveCompanyType,
        nib: liveNib || customerDraft?.nib || draft.customer?.nib || '',
        npwp: liveNpwp || customerDraft?.npwp || draft.customer?.npwp || '',
        establishmentActNo:
          (
            liveEstablishmentActNo ||
            customerDraft?.establishmentActNo ||
            draft.customer?.establishmentActNo ||
            ''
          ).trim() || null,
        establishmentDate:
          liveEstablishmentDate ||
          customerDraft?.establishmentDate ||
          draft.customer?.establishmentDate ||
          null ||
          null,
        nibDate: liveNibDate || customerDraft?.nibDate || draft.customer?.nibDate || null,
      };

      const deedsWithStakeholders = (draft.legal?.deeds || []).map((d: any) => ({
        ...d,
        stakeholders:
          d.id === (draft.legal.selectedDeedId || draft.legal?.deeds?.[0]?.id)
            ? draft.stakeholders || d.stakeholders || []
            : d.stakeholders || [],
      }));
      const legalPayload = {
        ...(draft.legal || {}),
        deeds: deedsWithStakeholders,
      };
      // FAP sections 05-09 live on the FAP Form tab with the company profile; each part is only sent when the user may edit it,
      // so a user with Customer & PIC, bank or finance rights alone can still save their own part.
      const canCustomer = hasAuthority(user, 'CRM_CUSTOMER-PIC_EDIT');
      const canBanks = hasAuthority(user, 'CRM_BUSINESS-BANK_EDIT');
      const canStatements = hasAuthority(user, 'CRM_FINANCIAL_EDIT');
      const canFinance = canStatements || hasAuthority(user, 'CRM_FINANCING-UNIT_EDIT');
      const proposal = mergedProposal(draft);
      const bankReferences = bankReferencesWithComments(draft);
      const body =
        tab === 0
          ? {
              ...(canCustomer
                ? {
                    profile: {
                      ...safeProfileData,
                      ...proposalProfileValues(draft),
                      companyName: resolvedName,
                      customerStatus: customerCategory,
                    },
                    customer: customerPayload,
                    customerCategory: customerCategory,
                    ...(hasPicData ? {pic: draft.pic} : {}),
                  }
                : {}),
              ...(canCustomer || canBanks ? {projects: cleanProjects} : {}),
              ...(canBanks ? {bankReferences} : {}),
              ...(canFinance ? {proposal} : {}),
              // without the profile the proposal form travels on its own
              ...(canFinance && !canCustomer ? {financingProposal: draft.financingProposal || {}} : {}),
              ...(canStatements ? {financialStatements: draft.financialStatements || []} : {}),
            }
          : {
              legal: legalPayload,
              stakeholders: (draft.stakeholders || []).map(stakeholderForSave),
            };

      let v = await api(`/applications/${a.id}/page-${tab === 5 ? 'legal' : 1}`, 'PUT', {
        ...body,
        // The server refuses the save when someone else changed the application after it was loaded here
        ...(tab === 5 ? {} : {expectedUpdatedAt: a.updatedAt}),
      });
      // scans filed after the save change the checklist and stakeholder document links: read the application again
      if (tab === 5 && (await saveStakeholderScans(deedsWithStakeholders.flatMap((d: any) => d.stakeholders || []), notify))) {
        v = await api(`/applications/${a.id}`);
      }
      const nextApp = {
        ...a,
        ...v,
        customer: {
          ...(a.customer || {}),
          ...(v?.customer || {}),
          ...customerPayload,
        },
      };
      setDraft((prev: any) => ({...prev, ...nextApp}));
      setCustomerDraft((prev: any) => ({...prev, ...customerPayload}));
      onChange(nextApp);
      notify('Changes saved successfully');
      try {
        const tabNamesList: Record<number, string> = {
          0: 'FAP Form',
          1: 'Stakeholders',
          5: 'Legal',
          6: 'Document Comparison',
          8: 'Pre Analysis form',
        };
        const activeSectionName = tabNamesList[tab] || 'Application details';

        let diffResult = {changes: [] as any[], details: '', summaryTitle: ''};
        try {
          diffResult = computeApplicationDiff({
            tab,
            beforeApp: a,
            draft,
            customerPayload,
            customerDraft,
            resolvedName,
            customerCategory,
            master,
          });
        } catch (diffErr) {
          console.error('Diff computation error:', diffErr);
        }

        let changeSnippet = diffResult.details;
        if (!changeSnippet) {
          if (tab === 0)
            changeSnippet = `Saved company profile, contact details, NIB (${customerPayload.nib || 'N/A'}), and NPWP (${customerPayload.npwp || 'N/A'}).`;
          else if (tab === 1) changeSnippet = `Saved share ownership and stakeholder list.`;
          else if (tab === 5) changeSnippet = `Updated legal deeds and shareholder registers.`;
          else if (tab === 6) changeSnippet = `Updated document desk checklist records.`;
          else if (tab === 8)
            changeSnippet = `Saved Pre-Analysis evaluation, greyed-out checklist, and TinyMCE remarks.`;
        }

        recordSystemActivity({
          applicationId: a.id,
          companyName: resolvedName,
          section: activeSectionName,
          tabIndex: tab,
          actionType: 'UPDATE',
          title: diffResult.summaryTitle
            ? `${diffResult.summaryTitle} for ${resolvedName}`
            : `Updated ${activeSectionName} for ${resolvedName}`,
          details: changeSnippet,
          changes: diffResult.changes,
          actionBy: user?.name || 'System User',
          userRole: user?.role || 'User',
        });
      } catch (actErr) {
        console.error('Activity record error:', actErr);
      }
    } catch (e: any) {
      setError(e.message || 'Failed to save changes.');
    } finally {
      setBusy(false);
    }
  }

  return {save};
}
