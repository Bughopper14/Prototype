export interface MasterCategoryDef {
  id: string;
  slug: string;
  title: string;
  singular: string;
  sectionId: string;
  sectionTitle: string;
  subtitle: string;
  groupKey?: string;
  special?: 'equipment' | 'location' | 'master-approval' | 'business-rules' | 'form-field-rules' | 'document-rules' | 'document-mapping';
  levelCount?: number;
  requiresAuthority?: string;
  searchKeywords?: string;
}

export interface MasterSectionDef {
  id: string;
  title: string;
  items: MasterCategoryDef[];
}

export interface MasterOverviewColumn {
  id: string;
  sections: MasterSectionDef[];
}

export const EQUIPMENT_LEVELS: {key: string; slug: string; title: string; singular: string}[] = [
  {key: 'unitCategory', slug: 'unit-category', title: 'Unit Category', singular: 'unit category'},
  {key: 'brand', slug: 'brand', title: 'Brand', singular: 'brand'},
  {key: 'unitType', slug: 'unit-type', title: 'Type', singular: 'unit type'},
  {key: 'modelName', slug: 'model', title: 'Model', singular: 'model'},
  {key: 'assetName', slug: 'asset-name', title: 'Asset Name', singular: 'asset name'},
];

export const MASTER_OVERVIEW_COLUMNS: MasterOverviewColumn[] = [
  {
    id: 'col-1',
    sections: [
      {
        id: 'customer-pic',
        title: 'Customer & PIC',
        items: [
          {
            id: 'branchCode',
            slug: 'branch',
            groupKey: 'branchCode',
            title: 'Branch',
            singular: 'branch',
            sectionId: 'customer-pic',
            sectionTitle: 'Customer & PIC',
            subtitle: 'Branch offices used in applications, users and approval routing.',
          },
          {
            id: 'companyType',
            slug: 'business-category',
            groupKey: 'companyType',
            title: 'Business Category',
            singular: 'business category',
            sectionId: 'customer-pic',
            sectionTitle: 'Customer & PIC',
            subtitle: 'Company entity types such as PT, CV and Yayasan used on customer profiles.',
          },
          {
            id: 'industrySegment',
            slug: 'industry',
            groupKey: 'industrySegment',
            title: 'Industry',
            singular: 'industry',
            sectionId: 'customer-pic',
            sectionTitle: 'Customer & PIC',
            subtitle: 'Industry sector classifications assigned to applicants.',
          },
          {
            id: 'businessRole',
            slug: 'business-role',
            groupKey: 'businessRole',
            title: 'Business Role',
            singular: 'business role',
            sectionId: 'customer-pic',
            sectionTitle: 'Customer & PIC',
            subtitle: 'Operational business roles selected on FAP company profiles.',
          },
          {
            id: 'position',
            slug: 'position-pic',
            groupKey: 'position',
            title: 'Position PIC',
            singular: 'PIC position',
            sectionId: 'customer-pic',
            sectionTitle: 'Customer & PIC',
            subtitle: 'Job titles for primary persons in charge on FAP applications.',
          },
          {
            id: 'locationStatus',
            slug: 'business-premises-status',
            groupKey: 'locationStatus',
            title: 'Business Premises Status',
            singular: 'premises status',
            sectionId: 'customer-pic',
            sectionTitle: 'Customer & PIC',
            subtitle: 'Ownership or lease statuses for customer business premises.',
          },
        ],
      },
      {
        id: 'project-asset',
        title: 'Project & Asset',
        items: [
          {
            id: 'projectRole',
            slug: 'role-in-project',
            groupKey: 'projectRole',
            title: 'Role in Project',
            singular: 'project role',
            sectionId: 'project-asset',
            sectionTitle: 'Project & Asset',
            subtitle: 'Project roles recorded on customer contracts and ongoing projects.',
          },
          {
            id: 'applicationSource',
            slug: 'application-source',
            groupKey: 'applicationSource',
            title: 'Application Source',
            singular: 'application source',
            sectionId: 'project-asset',
            sectionTitle: 'Project & Asset',
            subtitle: 'Lead and origination channels tracked on financing proposals.',
          },
          {
            id: 'equipment',
            slug: 'unit-asset',
            special: 'equipment',
            levelCount: EQUIPMENT_LEVELS.length,
            title: 'Unit & Asset',
            singular: 'unit & asset item',
            sectionId: 'project-asset',
            sectionTitle: 'Project & Asset',
            subtitle:
              'Unit Category → Brand → Type → Model → Asset Name. Used in the financing proposal of the FAP form.',
            searchKeywords: 'unit category brand type model asset equipment',
          },
          {
            id: 'facilityPurpose',
            slug: 'facility-purpose',
            groupKey: 'facilityPurpose',
            title: 'Facility Purpose',
            singular: 'facility purpose',
            sectionId: 'project-asset',
            sectionTitle: 'Project & Asset',
            subtitle: 'Financing facility purposes selectable during application intake.',
          },
          {
            id: 'bankOrFinInstitution',
            slug: 'bank-financial-institution',
            groupKey: 'bankOrFinInstitution',
            title: 'Bank / Financial Institution',
            singular: 'institution',
            sectionId: 'project-asset',
            sectionTitle: 'Project & Asset',
            subtitle: 'Banks and multi-finance lenders referenced in FAP bank facilities.',
          },
        ],
      },
    ],
  },
  {
    id: 'col-2',
    sections: [
      {
        id: 'legal',
        title: 'Legal',
        items: [
          {
            id: 'remarkCategoryId',
            slug: 'remarks-category',
            groupKey: 'remarkCategoryId',
            title: 'Remarks Category',
            singular: 'remarks category',
            sectionId: 'legal',
            sectionTitle: 'Legal',
            subtitle: 'Categories describing what an establishment or amendment deed covers.',
          },
          {
            id: 'representativeType',
            slug: 'representative-type',
            groupKey: 'representativeType',
            title: 'Representative Type',
            singular: 'representative type',
            sectionId: 'legal',
            sectionTitle: 'Legal',
            subtitle: 'Legal capacity of stakeholders acting on company deeds.',
          },
          {
            id: 'designation',
            slug: 'designation',
            groupKey: 'designation',
            title: 'Designation',
            singular: 'designation',
            sectionId: 'legal',
            sectionTitle: 'Legal',
            subtitle: 'Legal designations assigned to stakeholders on deeds.',
          },
          {
            id: 'positions',
            slug: 'stakeholder-position',
            groupKey: 'positions',
            title: 'Stakeholder Position',
            singular: 'stakeholder position',
            sectionId: 'legal',
            sectionTitle: 'Legal',
            subtitle: 'Shareholder, director and commissioner roles on legal deeds.',
          },
        ],
      },
      {
        id: 'financing',
        title: 'Financing',
        items: [
          {
            id: 'financingMethod',
            slug: 'financing-method',
            groupKey: 'financingMethod',
            title: 'Financing Method',
            singular: 'financing method',
            sectionId: 'financing',
            sectionTitle: 'Financing',
            subtitle: 'Financing structures selectable on commercial proposals.',
          },
          {
            id: 'currency',
            slug: 'currency',
            groupKey: 'currency',
            title: 'Currency',
            singular: 'currency',
            sectionId: 'financing',
            sectionTitle: 'Financing',
            subtitle: 'Currencies supported across financing proposals and bank facilities.',
          },
          {
            id: 'paymentMethod',
            slug: 'payment-timing',
            groupKey: 'paymentMethod',
            title: 'Payment Timing',
            singular: 'payment timing',
            sectionId: 'financing',
            sectionTitle: 'Financing',
            subtitle: 'Advance or arrears installment payment timing options.',
          },
          {
            id: 'preanInvestmentPlanOptions',
            slug: 'investment-plan-options',
            groupKey: 'preanInvestmentPlanOptions',
            title: 'Investment Plan Options',
            singular: 'investment plan option',
            sectionId: 'financing',
            sectionTitle: 'Financing',
            subtitle: 'Pre-analysis investment plan choices available to credit teams.',
          },
        ],
      },
      {
        id: 'general',
        title: 'General',
        items: [
          {
            id: 'preanRecommendations',
            slug: 'preanalysis-recommendations',
            groupKey: 'preanRecommendations',
            title: 'Recommendations',
            singular: 'recommendation',
            sectionId: 'general',
            sectionTitle: 'General',
            subtitle: 'Recommendation choices of the Pre-analysis preliminary assessment.',
          },
          {
            id: 'preanProjectStatuses',
            slug: 'preanalysis-project-statuses',
            groupKey: 'preanProjectStatuses',
            title: 'Project Statuses',
            singular: 'project status',
            sectionId: 'general',
            sectionTitle: 'General',
            subtitle: 'Project status choices of the Pre-analysis project information.',
          },
          {
            id: 'preanSignatoryRoles',
            slug: 'preanalysis-signatory-roles',
            groupKey: 'preanSignatoryRoles',
            title: 'Signatory Roles',
            singular: 'signatory role',
            sectionId: 'general',
            sectionTitle: 'General',
            subtitle: 'Roles that sign the Pre-analysis (propose, review, approve).',
          },
        ],
      },
    ],
  },
  {
    id: 'col-3',
    sections: [
      {
        id: 'address',
        title: 'Address',
        items: [
          {
            id: 'location',
            slug: 'indonesian-region',
            special: 'location',
            levelCount: 5,
            title: 'Indonesian Region',
            singular: 'region',
            sectionId: 'address',
            sectionTitle: 'Address',
            subtitle:
              'Province → City / Regency → District → Sub-District / Village → ZIP code. Used in every address field.',
            searchKeywords: 'province city regency district village sub-district postal zip region',
          },
        ],
      },
      {
        id: 'documents-approval',
        title: 'Documents & Approval',
        items: [
          {
            id: 'documents',
            slug: 'document-types',
            groupKey: 'documents',
            title: 'Document Types',
            singular: 'document type',
            sectionId: 'documents-approval',
            sectionTitle: 'Documents & Approval',
            subtitle: 'Master checklist document types linked across workflow stages.',
          },
          {
            id: 'document-mapping',
            slug: 'document-mapping',
            special: 'document-mapping',
            title: 'Document Mapping',
            singular: 'document mapping',
            sectionId: 'documents-approval',
            sectionTitle: 'Documents & Approval',
            subtitle: 'Which form or section each document type follows: its approval when it has none of its own, and where it is uploaded.',
            searchKeywords: 'document mapping follows form section inherit approval upload',
          },
          {
            id: 'master-approval',
            slug: 'master-approval',
            special: 'master-approval',
            title: 'Master Approval',
            singular: 'approval',
            sectionId: 'documents-approval',
            sectionTitle: 'Documents & Approval',
            subtitle: 'Approval flows: who approves, in which order. Documents and stages use these flows.',
            requiresAuthority: 'CRM_MASTER-APPROVAL_VIEW',
            searchKeywords: 'approval workflow authority level matrix',
          },
        ],
      },
      {
        id: 'business-rules',
        title: 'Business Rules',
        items: [
          {
            id: 'business-rules',
            slug: 'business-rules',
            special: 'business-rules',
            title: 'Business Rules',
            singular: 'business rule',
            sectionId: 'business-rules',
            sectionTitle: 'Business Rules',
            subtitle:
              'Checks on what users type: a type, an operator and a value, such as >= 100,000,000.',
            searchKeywords: 'business rule validation operator minimum maximum contains',
          },
          {
            id: 'form-field-rules',
            slug: 'form-field-rules',
            special: 'form-field-rules',
            title: 'Form Field Rules',
            singular: 'form field rule',
            sectionId: 'business-rules',
            sectionTitle: 'Business Rules',
            subtitle:
              'Which business rules each form field checks. A field can have several rules and a value must pass all of them; only rules of the same type as the field can be added.',
            searchKeywords: 'form field business rule validation attach',
          },
          {
            id: 'document-rules',
            slug: 'document-rules',
            special: 'document-rules',
            title: 'Document Rules',
            singular: 'document rule',
            sectionId: 'business-rules',
            sectionTitle: 'Business Rules',
            subtitle:
              'Which file-type business rules each document type (and Others for custom typed documents) accepts on upload.',
            searchKeywords: 'document type file type pdf png jpeg xlsx others custom upload business rule',
          },
        ],
      },
    ],
  },
];

export const DEFAULT_MASTER_CATEGORY_ID = 'branchCode';

export const ALL_MASTER_SECTIONS: MasterSectionDef[] = MASTER_OVERVIEW_COLUMNS.flatMap(col => col.sections);

export const ALL_MASTER_CATEGORIES: MasterCategoryDef[] = ALL_MASTER_SECTIONS.flatMap(sec => sec.items);

export function findCategoryById(id: string): MasterCategoryDef | undefined {
  if (EQUIPMENT_LEVELS.some(lvl => lvl.key === id)) {
    return ALL_MASTER_CATEGORIES.find(c => c.id === 'equipment');
  }
  return ALL_MASTER_CATEGORIES.find(c => c.id === id);
}

export function categorySlug(id: string): string {
  return findCategoryById(id)?.slug || id;
}

export function resolveEquipmentLevelParam(param?: string): string {
  if (!param) return EQUIPMENT_LEVELS[0].key;
  const p = param.trim().toLowerCase();
  return (
    EQUIPMENT_LEVELS.find(l => l.slug === p || l.key.toLowerCase() === p)?.key || EQUIPMENT_LEVELS[0].key
  );
}

export function resolveCategoryParam(
  param?: string,
  levelParam?: string,
): {categoryId: string | null; equipmentLevel: string} {
  if (!param) return {categoryId: null, equipmentLevel: EQUIPMENT_LEVELS[0].key};
  const p = param.trim().toLowerCase();

  const direct = ALL_MASTER_CATEGORIES.find(
    c => c.slug === p || c.id.toLowerCase() === p || c.groupKey?.toLowerCase() === p,
  );
  if (direct) {
    return {
      categoryId: direct.id,
      equipmentLevel:
        direct.id === 'equipment' ? resolveEquipmentLevelParam(levelParam) : EQUIPMENT_LEVELS[0].key,
    };
  }

  const eqLevel = EQUIPMENT_LEVELS.find(l => l.slug === p || l.key.toLowerCase() === p);
  if (eqLevel) {
    return {categoryId: 'equipment', equipmentLevel: eqLevel.key};
  }

  return {categoryId: null, equipmentLevel: EQUIPMENT_LEVELS[0].key};
}

const SPECIAL_SINGULARS: Record<string, string> = {
  country: 'country',
  province: 'province',
  city: 'city / regency',
  district: 'district',
  village: 'sub-district / village',
  postalCode: 'ZIP code',
};

export function singularLabelForGroup(groupKey: string): string {
  const eq = EQUIPMENT_LEVELS.find(l => l.key === groupKey);
  if (eq) return eq.singular;
  if (SPECIAL_SINGULARS[groupKey]) return SPECIAL_SINGULARS[groupKey];
  const cat = ALL_MASTER_CATEGORIES.find(c => c.groupKey === groupKey || c.id === groupKey);
  return cat ? cat.singular : 'item';
}
