/** The blank Pre-Analysis form (it also fills any key a saved form does not have) and the signature date of today. */
import {normalizeBirthDate} from '@/shared/lib/dates';
import type {PreAnalysisData, SignatoryItem} from '@/modules/crm/preanalysis/lib/types';

/** Today's local date in ISO YYYY-MM-DD (native <input type="date"> format). */
export const getTodaySignatureDate = (): string => {
  const now = new Date();
  const dd = String(now.getDate()).padStart(2, '0');
  const mm = String(now.getMonth() + 1).padStart(2, '0');
  const yyyy = now.getFullYear();
  return `${yyyy}-${mm}-${dd}`;
};

/** Normalizes any signature date string (ISO or legacy "DD / MM / YYYY") into YYYY-MM-DD for <input type="date">. */
export const toIsoSignatureDate = (raw?: string | null): string => {
  if (!raw) return '';
  const compact = String(raw).trim().replace(/\s*([/-])\s*/g, '$1');
  if (/^\d{4}-\d{2}-\d{2}$/.test(compact)) return compact;
  return normalizeBirthDate(compact) || '';
};

/** Formats a signature date into "DD / MM / YYYY" for display in the sign-off preview and reset button. */
export const formatSignatureDateDisplay = (raw?: string | null): string => {
  const iso = toIsoSignatureDate(raw);
  if (!iso) return String(raw || '');
  const [yyyy, mm, dd] = iso.split('-');
  return `${dd} / ${mm} / ${yyyy}`;
};

/**
 * The signatories on screen with the dates the server stored (a print by someone else can have fixed one). A date on screen stays. The server
 * does not store a box without name and position, so those are stepped over.
 */
export function withStoredDates(list: SignatoryItem[] | undefined, stored: SignatoryItem[] | undefined): SignatoryItem[] {
  let at = 0;
  return (list ?? []).map(({dateCleared: _done, ...s}) => {
    if (!s.name?.trim() && !s.position?.trim()) return s;
    const same = stored?.[at++];
    return !s.signatureDate && same?.signatureDate && (same.name || '').trim() === (s.name || '').trim() ? {...s, signatureDate: same.signatureDate} : s;
  });
}

export const defaultInitialData: PreAnalysisData = {
  preAnalysisNo: '',
  preAnalysisDate: '',
  customerProjectName: '',
  taxId: '',
  fapNumber: '',
  leadSource: '',
  customerArea: '',
  dealerPic: '',
  lmiPic: '',
  lfiPic: '',
  customerPic: '',
  equity: '',
  paidUpCapital: '',
  sourceOfRepayment: '',

  // 2. PROJECT INFORMATION
  projectName: '',
  projectLocation: '',
  projectAddress: '',
  currentProjects: [],
  historyProjects: [],
  investmentProjectPlans: [],
  customerRole: '',
  otherContractors: '',
  projectOwner: '',
  projectOwnerMainBusiness: '',
  bowheerInfo: '',
  projectStatus: '',
  projectStatusRemarks: '',
  investmentPlan: '',
  investmentPlanSelected: [],
  investmentPlanRemarks: {},
  financingSchemeRequested: '',

  // 3. CUSTOMER & GROUP BACKGROUND
  uboInfo: [],
  companyBackground: '',
  showUboInformation: true,
  uboInformation: '',
  milestones: [],
  existingFincoBackup: '',

  // 4. EQUIPMENT POSSIBILITY OF SUCCESS
  equipmentJobFit: '',
  utilizationDuration: '',
  priorLiugongExperience: '',
  serviceAgreementFmc: '',
  unitComposition: [],

  // 5. UNIT DELIVERY STATUS & QA CHECK
  deliveryStatus: '',
  deliveryDate: '',
  qaIlinkComment: '',
  qaDocumentName: '',
  qaDocumentFile: '',
  qaConclusion: '',

  // 6. CROSS-CHECK WITH DEALER / LMI
  dealerCheck: '',
  topDealerToCustomer: '',
  topLmiToDealer: '',
  lmiArCheck: '',
  slikPefindoHighlight: '',
  applicantPefindoCheck: '',
  pefindoTerms: '',
  pefindoNotes: '',
  lenderExposures: [],

  // 7. PRELIMINARY ASSESSMENT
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
  // empty: a form without signatories starts with the first roles of Master Data (see useSignatories)
  signatories: [],
};
