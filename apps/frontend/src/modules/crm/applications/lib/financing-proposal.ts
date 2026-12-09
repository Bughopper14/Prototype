/**
 * FAP sections 05 (purpose & assets), 07 (references) and 08 (financing proposal) keep their form state in
 * the draft as `financingPurposeDetail`, `referenceComments` and `financingProposal`. The backend stores them in
 * crm_fap_financing_purposes, crm_fap_bank_facilities, crm_fap_financing_proposals, crm_fap_proposal_terms and
 * crm_fap_doc_requirements, and returns the same shape. Only the first project row and the last three fiscal years are started; empty stays empty.
 */
import {defaultFiscalYears, newFiscalYearRow} from '@/modules/crm/applications/lib/financial-statements';
import {normalizePaymentMethod} from '@/modules/crm/applications/components/workspace/customer/proposal/terms-config';
import {bankFields, blank, extractStreetAddress, FAP_TERMS_COLUMNS, projectFields} from '@liugong/shared';

/** Reads a number typed the Indonesian way ("1.500.000.000", "11,5", "11.5% Flat", "36 Bulan"). */
export function parseMoney(val: any): number {
  if (typeof val === 'number') return Number.isNaN(val) ? 0 : val;
  if (!val) return 0;
  const clean = String(val)
    .trim()
    .replace(/[^\d.,-]/g, '');
  if (!clean) return 0;
  if ((clean.match(/\./g) || []).length > 1) return Number(clean.replace(/\./g, '').replace(',', '.')) || 0;
  if (clean.includes('.') && clean.includes(','))
    return Number(clean.replace(/\./g, '').replace(',', '.')) || 0;
  if ((clean.match(/,/g) || []).length > 1) return Number(clean.replace(/,/g, '')) || 0;
  if (clean.includes('.')) {
    const parts = clean.split('.');
    if (parts.length === 2 && parts[1].length === 3 && Number(parts[0]) > 0)
      return Number(clean.replace('.', '')) || 0;
  }
  return Number(clean.replace(/,/g, '.')) || 0;
}

/** Fills the section 05/07/08 form state from what the API returned. */
export function initDraftBase(a: any) {
  const base = structuredClone(a || {});
  // the database keeps the FULL address of the company and of the contact person; the form shows and edits the street part (the full one is composed again when saved)
  const street = (text: any, hints: any) => (text ? extractStreetAddress(String(text), hints) || text : text);
  if (base.companyAddress) base.companyAddress = street(base.companyAddress, base);
  if (base.customer?.companyAddress) base.customer.companyAddress = street(base.customer.companyAddress, base.customer);
  if (base.pic?.currentAddress) base.pic.currentAddress = street(base.pic.currentAddress, base.pic);
  if (!base.projects || base.projects.length === 0) base.projects = [blank(projectFields)];
  if (!base.businessRole && base.business_role) base.businessRole = base.business_role;
  if (!base.industrySegment && base.industry_segment) base.industrySegment = base.industry_segment;
  // No financial statement yet: start with the last three finished years (2023, 2024, 2025 in 2026). The user can still change or remove them.
  if (!base.financialStatements || base.financialStatements.length === 0)
    base.financialStatements = defaultFiscalYears().map(year => newFiscalYearRow([], year));
  if (!base.bankReferences) base.bankReferences = [];
  if (base.bankReferences?.[0]?.comments && !base.referenceComments)
    base.referenceComments = base.bankReferences[0].comments;
  if (!base.financingProposal && base.financingProposalJson) {
    try {
      base.financingProposal =
        typeof base.financingProposalJson === 'string'
          ? JSON.parse(base.financingProposalJson)
          : base.financingProposalJson;
    } catch {
      /* stored JSON is broken: fall back to the summary terms below */
    }
  }
  return base;
}

/** Bank references with the section 07 comments kept on the first row. */
export function bankReferencesWithComments(draft: any) {
  const rows = (draft.bankReferences || []).map((ref: any, idx: number) =>
    idx === 0 && draft.referenceComments !== undefined ? {...ref, comments: draft.referenceComments} : ref,
  );
  if (rows.length === 0 && draft.referenceComments)
    rows.push({...blank(bankFields), comments: draft.referenceComments});
  return rows;
}

/** The section 08 proposal folded into the summary terms stored in financing_detail. */
export function mergedProposal(draft: any) {
  const fp = draft.financingProposal || {};
  const method = fp.facilityProposed?.financingMethod || draft.proposal?.financingMethod || '';
  // The terms column of the printed FAP that belongs to the chosen financing method
  const column = (Object.entries(FAP_TERMS_COLUMNS).find(([, code]) => code === method)?.[0] ||
    '') as keyof typeof FAP_TERMS_COLUMNS | '';
  const terms = (column && fp[column]) || {};
  const pick = (formValue: any, fallback: any) =>
    formValue !== undefined && formValue !== '' ? parseMoney(formValue) : fallback;
  return {
    ...(draft.proposal || {}),
    financingMethod: method,
    currency: fp.facilityProposed?.currencyChoice || terms.currency || draft.proposal?.currency || '',
    financingValue: pick(
      fp.facilityProposed?.financingValue,
      draft.proposal?.financingValue !== undefined ? parseMoney(draft.proposal.financingValue) : null,
    ),
    downPaymentValue: pick(terms.downPayment, parseMoney(draft.proposal?.downPaymentValue)),
    securityDeposit: pick(terms.securityDeposit, parseMoney(draft.proposal?.securityDeposit)),
    interestRate: pick(terms.interestRate, parseMoney(draft.proposal?.interestRate)),
    tenorMonths: pick(
      terms.tenor,
      draft.proposal?.tenorMonths ? parseMoney(draft.proposal.tenorMonths) : null,
    ),
    paymentMethod: normalizePaymentMethod(
      terms.paymentMethod !== undefined ? terms.paymentMethod : draft.proposal?.paymentMethod,
    ),
    applicationSource: (() => {
      const src = String(
        fp.facilityProposed?.applicationSource !== undefined
          ? fp.facilityProposed.applicationSource
          : draft.proposal?.applicationSource || '',
      ).trim().toUpperCase();
      return ['DIRECT', 'DEALER', 'REFERRAL', 'INTERNAL'].includes(src) ? src : '';
    })(),
    facilityPurpose: terms.workingCapitalInvestment || draft.proposal?.facilityPurpose || '',
    termsNotes: fp.notes !== undefined ? fp.notes : draft.notes || draft.proposal?.termsNotes || '',
    units: draft.proposal?.units || [],
  };
}

/** Profile values of sections 05, 07 and 08 that are saved with the customer profile. */
const optNonNegInt = (v: unknown) =>
  v === '' || v === null || v === undefined ? null : Math.max(0, Math.trunc(Number(v) || 0));

export function proposalProfileValues(draft: any) {
  return {
    financingProposalJson: JSON.stringify(draft.financingProposal || {}),
    referenceComments: draft.referenceComments || '',
    financialAudited: Boolean(draft.financialAudited),
    financingPurposeDetail: draft.financingPurposeDetail || '',
    assetSummaryHeLiuGong: optNonNegInt(draft.assetSummaryHeLiuGong),
    assetSummaryTruckLiuGong: optNonNegInt(draft.assetSummaryTruckLiuGong),
    assetSummaryHeNonLiuGong: optNonNegInt(draft.assetSummaryHeNonLiuGong),
    assetSummaryTruckNonLiuGong: optNonNegInt(draft.assetSummaryTruckNonLiuGong),
  };
}
