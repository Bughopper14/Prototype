/** Shapes of the Pre-Analysis data and the props of the form. */

export interface PreAnalysisProjectItem {
  id?: string;
  projectName: string;
  location: string;
  scope: string;
  /** '1' to '12', may be empty */
  startMonth?: string;
  startYear?: string;
}

export interface PreAnalysisProjectGroup {
  id?: string;
  headName: string;
  projects: PreAnalysisProjectItem[];
}

/** One ultimate beneficial owner of the customer. */
export interface UboItem {
  id?: string;
  name: string;
  dateOfBirth: string;
}

export interface MilestoneItem {
  year: string;
  milestone?: string;
}

export interface UnitCompItem {
  kategoriAset?: string;
  brand: string;
  qty: number | '';
}

export interface LenderExposureItem {
  lender: string;
  plafond: string;
  rate: string;
}

export interface CompetitionItem {
  finco: string;
  rate: string;
  purpose: string;
}

export interface EntitySlikReview {
  id?: string;
  entityName: string;
  hasRecord: boolean;
  noRecordRemarks?: string;
  lenderExposures: LenderExposureItem[];
  pefindoNotes?: string;
  pefindoTerms?: string;
}

export interface PreAnalysisData {
  entitySlikReviews?: Record<string, EntitySlikReview>;
  preAnalysisNo: string;
  preAnalysisDate: string;
  customerProjectName: string;
  taxId: string;
  fapNumber: string;
  leadSource: string;
  customerArea: string;
  dealerPic: string;
  lmiPic: string;
  lfiPic: string;
  customerPic: string;
  equity: string;
  paidUpCapital: string;
  sourceOfRepayment: string;

  // 2. PROJECT INFORMATION
  projectName?: string;
  projectLocation?: string;
  projectAddress?: string;
  currentProjects?: (PreAnalysisProjectGroup | PreAnalysisProjectItem)[];
  historyProjects?: (PreAnalysisProjectGroup | PreAnalysisProjectItem)[];
  investmentProjectPlans?: (PreAnalysisProjectGroup | PreAnalysisProjectItem)[];
  customerRole: string;
  otherContractors: string;
  projectOwner: string;
  projectOwnerMainBusiness?: string;
  bowheerInfo: string;
  projectStatus: string;
  projectStatusRemarks?: string;
  investmentPlan?: string;
  investmentPlanSelected?: string[];
  investmentPlanRemarks?: Record<string, string>;
  financingSchemeRequested: string;
  // 3. CUSTOMER & GROUP BACKGROUND
  uboInfo: UboItem[];
  companyBackground: string;
  showUboInformation?: boolean;
  uboInformation?: string;
  milestones: MilestoneItem[];
  existingFincoBackup: string;

  // 4. EQUIPMENT POSSIBILITY OF SUCCESS
  equipmentJobFit: string;
  utilizationDuration: string;
  priorLiugongExperience: string;
  serviceAgreementFmc: string;
  unitComposition: UnitCompItem[];

  // 5. UNIT DELIVERY STATUS & QA CHECK
  deliveryStatus: string;
  deliveryDate: string;
  qaIlinkComment: string;
  qaDocumentName?: string;
  qaDocumentFile?: string;
  qaConclusion: string;

  // 6. CROSS-CHECK WITH DEALER / LMI (quick)
  dealerCheck: string;
  topDealerToCustomer: string;
  topLmiToDealer: string;
  lmiArCheck: string;
  slikPefindoHighlight: string;
  applicantPefindoCheck: string;
  pefindoTerms: string;
  pefindoNotes: string;
  lenderExposures: LenderExposureItem[];

  // 7. PRELIMINARY ASSESSMENT
  goodProject: boolean;
  goodProjectNote: string;
  goodCustomer: boolean;
  goodCustomerNote: string;
  recommendation: string;
  briefNote: string;
  suggestions: string[];
  competitionNotes: string;
  competitionTable: CompetitionItem[];
  proposedBy: string;
  reviewedBy: string;
  approvedBy: string;
  signatories?: SignatoryItem[];
}

export interface SignatoryItem {
  id?: string;
  role: string;
  name: string;
  position: string;
  /** The date of this box (YYYY-MM-DD); empty = not chosen: the box shows today until the first print fixes the day (user, 2026-12-17). */
  signatureDate?: string;
  /** The user emptied the date (Reset to Today): only then a save erases the stored date. Not stored. */
  dateCleared?: boolean;
}

export interface PreAnalysisFormProps {
  /** Only the document of the saved form, without the fields (the Document Comparison). */
  previewOnly?: boolean;
  /** Buttons at the right end of the company bar (the FAP form has its archive and layout buttons there). */
  headerActions?: React.ReactNode;
  applicationId: string;
  application?: any;
  customer?: any;
  isNew?: boolean;
  busy?: boolean;
  assignedPreAnalysisNo?: string;
  onSaveNewApplication?: () => Promise<void>;
  onChange?: (data: PreAnalysisData) => void;
  /** After a successful save (the server records the changed fields in the activity log). */
  onSaved?: () => void;
  notify?: (msg: string) => void;
  registerSave?: (saveFn: () => Promise<void>) => void;
  onSavingChange?: (saving: boolean) => void;
  /** Receives the updated application (used when the FAP number is generated from the form). */
  onApplicationChange?: (application: any) => void;
}
