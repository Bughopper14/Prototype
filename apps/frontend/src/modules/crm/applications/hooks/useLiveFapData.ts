/** Live FAP sheet data built from the current draft (company, NPWP, address, units…). */
import {masterDisplayValue, useMasterData} from '@/shared/master-data';
import {type FapSheetData} from '@/modules/crm/fap/lib/types';
import {calculateAgeYearsMonths, deriveDeedSync} from '@/shared/lib/format';

export function useLiveFapData({
  master,
  customerCategory,
  customerDraft,
  selectedCustomer,
  draft,
  a,
}: {
  master: ReturnType<typeof useMasterData>;
  customerCategory: string;
  customerDraft: any;
  selectedCustomer: any;
  draft: any;
  a: any;
}) {
  const firstDefined = (...vals: any[]) => {
    for (const v of vals) {
      if (v !== undefined && v !== null) return v;
    }
    return '';
  };

  const firstOwned = (sources: Array<[any, string]>) => {
    for (const [obj, key] of sources) {
      if (obj && typeof obj === 'object' && Object.prototype.hasOwnProperty.call(obj, key) && obj[key] !== undefined) {
        return obj[key] ?? '';
      }
    }
    return '';
  };

  const liveCompanyName = String(
    firstDefined(
      draft.customer?.companyName,
      customerDraft.companyName,
      draft.companyName,
      customerCategory === 'EXISTING' ? selectedCustomer?.companyName : undefined,
      a.customer?.companyName,
      a.companyName,
    ),
  ).trim();

  const liveCompanyType = String(
    firstDefined(
      draft.customer?.companyType,
      customerDraft.companyType,
      draft.companyType,
      customerCategory === 'EXISTING' ? selectedCustomer?.companyType : undefined,
      a.customer?.companyType,
    ),
  ).trim();

  const liveNib = String(
    firstOwned([
      [draft.customer, 'nib'],
      [customerDraft, 'nib'],
      [draft, 'nib'],
      [customerCategory === 'EXISTING' ? selectedCustomer : null, 'nib'],
      [a.customer, 'nib'],
    ]),
  ).trim();

  const liveNpwp = (() => {
    const raw = String(
      firstOwned([
        [draft.customer, 'npwp'],
        [customerDraft, 'npwp'],
        [draft, 'npwp'],
        [customerCategory === 'EXISTING' ? selectedCustomer : null, 'npwp'],
        [a.customer, 'npwp'],
      ]),
    ).trim();
    // If it contains only zeros (e.g. '000000000000000'), treat as empty
    return /^0+$/.test(raw) ? '' : raw;
  })();

  const liveEstablishmentActNo = String(
    firstOwned([
      [draft.customer, 'establishmentActNo'],
      [customerDraft, 'establishmentActNo'],
      [draft, 'establishmentActNo'],
      [customerCategory === 'EXISTING' ? selectedCustomer : null, 'establishmentActNo'],
      [a.customer, 'establishmentActNo'],
    ]),
  ).trim();

  const liveEstablishmentDate = String(
    firstOwned([
      [draft.customer, 'establishmentDate'],
      [customerDraft, 'establishmentDate'],
      [draft, 'establishmentDate'],
      [customerCategory === 'EXISTING' ? selectedCustomer : null, 'establishmentDate'],
      [a.customer, 'establishmentDate'],
    ]),
  ).trim();

  const liveNibDate = String(
    firstOwned([
      [draft.customer, 'nibDate'],
      [customerDraft, 'nibDate'],
      [draft, 'nibDate'],
      [customerCategory === 'EXISTING' ? selectedCustomer : null, 'nibDate'],
      [a.customer, 'nibDate'],
    ]),
  ).trim();

  // Deed number/date and shareholders on the sheet follow the latest deed in Legal
  const syncDetail = deriveDeedSync(draft.legal || a.legal, draft);
  const resolvedDetailStakeholders =
    syncDetail.latestStakeholders.length > 0
      ? syncDetail.latestStakeholders
      : draft.stakeholders || a.stakeholders || [];
  const finalDetailLatestDeedNo = syncDetail.latestDeedNo || draft.latestDeedNo || a.latestDeedNo || '';
  const finalDetailLatestDeedDate = String(
    syncDetail.latestDeedDate || draft.latestDeedDate || a.latestDeedDate || '',
  ).slice(0, 10);
  const pickDefined = (draftValue: any, fallback: any) =>
    draftValue !== undefined && draftValue !== null ? draftValue : fallback;
  const resolveMasterOrText = (key: string, raw: unknown, blankUuid = false): string | undefined => {
    if (raw === undefined || raw === null) return undefined;
    const rawStr = String(raw);
    const s = rawStr.trim();
    if (!s) return rawStr;
    const resolved = masterDisplayValue(master, key, s);
    if (resolved !== s) return resolved;
    return blankUuid && /^[0-9a-f-]{36}$/i.test(s) ? '' : rawStr;
  };

  const liveDetailFapData: FapSheetData = {
    fapNumber: draft.isNew ? '' : draft.fapNumber || a.fapNumber || '',
    applicationDate: draft.applicationDate || a.applicationDate || new Date().toISOString(),
    branchCode: draft.branchCode || a.branchCode || '',
    customerStatus:
      customerCategory ||
      draft.customerCategory ||
      draft.customerStatus ||
      a.customerCategory ||
      a.customerStatus ||
      'NEW',
    companyName: liveCompanyName,
    companyType: liveCompanyType,
    nib: liveNib,
    nibDate: liveNibDate || '',
    npwp: liveNpwp,
    establishmentActNo: liveEstablishmentActNo,
    establishmentDate: liveEstablishmentDate || '',
    companyAddress: draft.companyAddress,
    province: resolveMasterOrText('province', draft.province),
    city: resolveMasterOrText('city', draft.city),
    district: resolveMasterOrText('district', draft.district, true),
    village: resolveMasterOrText('village', draft.village, true),
    rt: draft.rt,
    rw: draft.rw,
    postalCode: draft.postalCode,
    mainBusiness: draft.mainBusiness,
    experienceYears:
      draft.experienceYears != null && draft.experienceYears !== ''
        ? draft.experienceYears
        : liveEstablishmentDate
          ? calculateAgeYearsMonths(liveEstablishmentDate).years
          : '',
    experienceMonths:
      draft.experienceMonths != null && draft.experienceMonths !== ''
        ? draft.experienceMonths
        : liveEstablishmentDate
          ? calculateAgeYearsMonths(liveEstablishmentDate).months
          : '',
    latestDeedNo: finalDetailLatestDeedNo,
    latestDeedDate: finalDetailLatestDeedDate,
    stakeholders: resolvedDetailStakeholders,
    phoneFax: draft.phoneFax,
    website: draft.website,
    email: draft.email,
    repaymentSource: draft.repaymentSource,
    locationStatus: draft.locationStatus,
    industrySegment: pickDefined(draft.industrySegment, a.industrySegment || a.industry_segment || ''),
    businessRole: pickDefined(draft.businessRole, a.businessRole || a.business_role || ''),
    pic: draft.pic || a.pic,
    picName: draft.pic?.picName || draft.pic?.name || a.pic?.picName || a.pic?.name || a.picName || '',
    position: draft.pic?.position || a.pic?.position || a.position || '',
    phone: draft.pic?.phone || draft.pic?.mobilePhone || a.pic?.phone || a.phone || '',
    picEmail: draft.pic?.email || draft.pic?.picEmail || a.pic?.email || a.picEmail || '',
    currentAddress:
      draft.pic?.currentAddress || draft.pic?.address || a.pic?.currentAddress || a.currentAddress || '',
    picCity: resolveMasterOrText('city', draft.pic?.city || a.pic?.city || ''),
    picProvince: resolveMasterOrText('province', draft.pic?.province || a.pic?.province || ''),
    picPostalCode: draft.pic?.postalCode || a.pic?.postalCode || a.picPostalCode || '',
    selectedDeedNo:
      finalDetailLatestDeedNo || draft.legal?.selectedDeedNo || draft.latestDeedNo || a.customer?.establishmentActNo || '',
    financingPurposeDetail: pickDefined(draft.financingPurposeDetail, a.financingPurposeDetail || ''),
    proposal: draft.proposal || a.proposal,
    financingProposal: draft.financingProposal || draft.proposal || a.financingProposal || a.proposal || {},
    projects: draft.projects || a.projects,
    bankReferences: draft.bankReferences || a.bankReferences,
    referenceComments: draft.referenceComments || a.referenceComments || '',
    financialAudited: pickDefined(draft.financialAudited, a.financialAudited || false),
    financialStatements: draft.financialStatements || a.financialStatements || [],
    documentRequirements:
      draft.documentRequirements ||
      draft.financingProposal?.documentRequirements ||
      a.financingProposal?.documentRequirements ||
      (draft.proposal || a.proposal)?.documentRequirements,
    facilityPurpose:
      (draft.proposal || a.proposal)?.facilityPurpose ||
      draft.facilityPurpose ||
      a.facilityPurpose ||
      '',
    financingMethod: (draft.proposal || a.proposal)?.financingMethod,
    financingValue: (draft.proposal || a.proposal)?.financingValue,
    downPaymentValue: (draft.proposal || a.proposal)?.downPaymentValue,
    interestRate: (draft.proposal || a.proposal)?.interestRate,
    tenorMonths: (draft.proposal || a.proposal)?.tenorMonths,
    paymentMethod: (draft.proposal || a.proposal)?.paymentMethod,
    units: (draft.proposal || a.proposal)?.units,
    assetSummaryHeLiuGong: pickDefined(draft.assetSummaryHeLiuGong, a.assetSummaryHeLiuGong),
    assetSummaryTruckLiuGong: pickDefined(draft.assetSummaryTruckLiuGong, a.assetSummaryTruckLiuGong),
    assetSummaryHeNonLiuGong: pickDefined(draft.assetSummaryHeNonLiuGong, a.assetSummaryHeNonLiuGong),
    assetSummaryTruckNonLiuGong: pickDefined(
      draft.assetSummaryTruckNonLiuGong,
      a.assetSummaryTruckNonLiuGong,
    ),
  };

  return {
    liveCompanyName,
    liveCompanyType,
    liveNib,
    liveNpwp,
    liveEstablishmentActNo,
    liveEstablishmentDate,
    liveNibDate,
    liveDetailFapData,
  };
}
