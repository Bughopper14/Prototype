/** The blank Pre-Analysis form of an application. */
import {numText} from '../../../../core/domain/normalize';

/**
 * Paid up Capital: the Deposited Capital of everyone on the latest deed. Every deed lists the whole capital again, so deeds are never added up.
 * A latest deed without it (a change of address) leaves the capital as the deed before it says. The deeds come oldest first.
 */
function paidUpCapitalOf(deeds: any): string {
  for (const deed of Array.isArray(deeds) ? [...deeds].reverse() : []) {
    const total = (deed.stakeholders || []).reduce((sum: number, s: any) => sum + (Number(s.depositedCapital) || 0), 0);
    if (total > 0) return String(total);
  }
  return '';
}

/** Equity: the one of the balance sheet of the latest fiscal year; empty when it is not filled in. */
function equityOf(statements: any): string {
  const years = Array.isArray(statements) ? [...statements].sort((a, b) => Number(b.fiscalYear) - Number(a.fiscalYear)) : [];
  return numText(years[0]?.equity);
}

export function createBlankPreAnalysisData(appRecord?: any, preAnalysisNo?: string): any {
  const companyName = appRecord?.customer?.companyName || appRecord?.companyName || '';
  const npwp = appRecord?.customer?.npwp || appRecord?.npwp || '';
  const fapNumber = appRecord?.fapNumber || appRecord?.fap_number || '';

  const pic = appRecord?.pic;
  const picName = pic?.picName ? `${pic.picName}${pic.position ? ` (${pic.position})` : ''}` : '';

  const city = appRecord?.city || appRecord?.customer?.city || '';
  const province = appRecord?.province || appRecord?.customer?.province || '';
  const customerArea = city ? `${city}${province ? `, ${province}` : ''}` : province || '';

  const sourceOfRepayment = appRecord?.repaymentSource || '';
  const leadSource = appRecord?.leadSource || '';
  const dealerPic = appRecord?.dealerPic || '';
  const lmiPic = appRecord?.lmiPic || '';
  const lfiPic = appRecord?.lfiPic || '';

  // plain digits: the amounts are numbers in the table, the screens add the currency
  const paidUpCapital = paidUpCapitalOf(appRecord?.legal?.deeds);
  const equity = equityOf(appRecord?.financialStatements);

  const today = new Date();
  const dStr = `${today.getFullYear()}-${String(today.getMonth() + 1).padStart(2, '0')}-${String(today.getDate()).padStart(2, '0')}`;

  return {
    preAnalysisNo: preAnalysisNo || '',
    preAnalysisDate: dStr,
    customerProjectName: companyName,
    taxId: npwp,
    fapNumber,
    leadSource,
    customerArea,
    dealerPic,
    lmiPic,
    lfiPic,
    customerPic: picName,
    equity,
    paidUpCapital,
    sourceOfRepayment,

    // Discrete Project & Background fields
    projectName: '',
    projectLocation: '',
    projectAddress: '',
    customerRole: '',
    otherContractors: '',
    projectOwner: '',
    projectOwnerMainBusiness: '',
    bowheerInfo: '',
    projectStatus: '',
    investmentPlan: '',
    financingSchemeRequested: '',

    uboInfo: [],
    uboInformation: '',
    showUboInformation: true,
    companyBackground: '',
    milestones: [],
    existingFincoBackup: '',

    equipmentJobFit: '',
    utilizationDuration: '',
    priorLiugongExperience: '',
    serviceAgreementFmc: '',
    unitComposition: [],

    deliveryStatus: '',
    deliveryDate: '',
    qaIlinkComment: '',
    qaConclusion: '',

    dealerCheck: '',
    topDealerToCustomer: '',
    topLmiToDealer: '',
    lmiArCheck: '',
    slikPefindoHighlight: '',
    applicantPefindoCheck: '',
    pefindoTerms: '',
    pefindoNotes: '',
    lenderExposures: [],

    goodProject: false,
    goodProjectNote: '',
    goodCustomer: false,
    goodCustomerNote: '',
    recommendation: '',
    briefNote: '',
    suggestions: [],
    competitionNotes: '',
    competitionTable: [],
    proposedBy: '',
    reviewedBy: '',
    approvedBy: '',
  };
}
