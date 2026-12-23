/** Save the application draft (customer, legal, business, financing) with mandatory-field checks. */
import {ACTIVITY_EVENT} from '@/modules/crm/activity/lib/activity-store';
import {
  mergedProposal,
  proposalProfileValues,
} from '@/modules/crm/applications/lib/financing-proposal';
import {saveStakeholderScans} from '@/modules/crm/fap/legal/lib/stakeholder-scans';
import {stakeholderForSave} from '@/modules/crm/fap/legal/lib/stakeholder-values';
import {api} from '@/shared/lib/api';
import {hasAuthority} from '@/shared/lib/auth';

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
  onSaved,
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
  onSaved?: () => void;
  notify: (s: string) => void;
}) {
  async function save(): Promise<boolean> {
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

      // the name in the Company Name box as it is: an emptied box is sent empty, so the save is refused instead of keeping another name
      const resolvedName = liveCompanyName;
      const pickCustomerField = (key: string, fallback: any) => {
        if (customerDraft && Object.prototype.hasOwnProperty.call(customerDraft, key) && customerDraft[key] !== undefined) {
          return customerDraft[key];
        }
        if (draft.customer && Object.prototype.hasOwnProperty.call(draft.customer, key) && draft.customer[key] !== undefined) {
          return draft.customer[key];
        }
        return fallback;
      };
      const customerPayload = {
        ...(draft.customer || {}),
        ...(customerDraft || {}),
        companyName: resolvedName,
        companyType: pickCustomerField('companyType', liveCompanyType) ?? '',
        nib: pickCustomerField('nib', liveNib) ?? '',
        npwp: pickCustomerField('npwp', liveNpwp) ?? '',
        establishmentActNo: String(pickCustomerField('establishmentActNo', liveEstablishmentActNo) ?? '').trim() || null,
        establishmentDate: pickCustomerField('establishmentDate', liveEstablishmentDate) || null,
        nibDate: pickCustomerField('nibDate', liveNibDate) || null,
      };

      const deedsWithStakeholders = (draft.legal?.deeds || []).map((d: any) => ({
        ...d,
        stakeholders: Array.isArray(d.stakeholders)
          ? d.stakeholders
          : d.id === (draft.legal.selectedDeedId || draft.legal?.deeds?.[0]?.id)
            ? draft.stakeholders || []
            : [],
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
                    ...(draft.npwpPerusahaan ? {npwpPerusahaan: draft.npwpPerusahaan} : {}),
                    ...(hasPicData ? {pic: draft.pic} : {}),
                  }
                : {}),
              ...(canCustomer || canBanks ? {projects: cleanProjects} : {}),
              ...(canBanks ? {bankReferences: draft.bankReferences || []} : {}),
              // the Comments box of References goes with the profile; without the right to the profile it is sent on its own
              ...(canBanks && !canCustomer ? {referenceComments: draft.referenceComments || ''} : {}),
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
          ...(canCustomer ? customerPayload : {}),
        },
      };
      setDraft((prev: any) => ({...prev, ...nextApp}));
      if (canCustomer) setCustomerDraft((prev: any) => ({...prev, ...customerPayload}));
      onChange(nextApp);
      onSaved?.();
      // the server records what the save changed: the activity lists read it again
      window.dispatchEvent(new CustomEvent(ACTIVITY_EVENT));
      return true;
    } catch (e: any) {
      setError(e.message || 'Failed to save changes.');
      return false;
    } finally {
      setBusy(false);
    }
  }

  return {save};
}
