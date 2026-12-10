/**
 * How the mandatory rules of a workflow (crm_workflow_stage_fields) meet the forms. A rule names a master form field by its code
 * (crm_master_form_fields.code: form.section.field, see form-field-code.ts); the forms name their inputs by the same code. The server (what
 * must be filled before a submit) and the forms (the red star) read the rule the same way.
 */

/** The master forms (crm_master_forms.code). */
export const FORM = {FAP: 'FAP-FORM', PA: 'PRE-ANALYSIS-FORM'} as const;

/**
 * The master form sections (crm_master_form_sections.code) the forms are built from. The name starts with its form (FORM): FAP_ for the
 * FAP form, PA_ for the Pre-analysis form (the section code itself does not: the section row has its form_code).
 */
export const FORM_SECTION = {
  FAP_DEBTOR: 'DEBTOR-IDENTITY-CLASSIFICATION',
  FAP_REGISTRATION: 'REGISTRATION-OFFICE-COMPANY-DOMICILE',
  FAP_BUSINESS: 'BUSINESS-PROFILE-DEED-LEGALITY',
  FAP_PIC: 'PRIMARY-CONTACT-PERSON-IN-CHARGE-PIC',
  FAP_PURPOSE: 'PURPOSE-OF-FINANCING-FIXED-ASSETS',
  FAP_SEGMENTATION: 'INDUSTRY-SEGMENTATION-ACTIVE-PROJECTS',
  FAP_BANKS: 'BANK-FACILITIES-REFERENCES',
  FAP_FACILITY: 'FACILITY-PROPOSED',
  FAP_TERMS: 'TERMS-AND-CONDITIONS',
  FAP_REALIZATION: 'UNIT-REALIZATION-PLAN',
  FAP_NOTES: 'PROPOSAL-NOTES',
  FAP_DOCUMENTS: 'DOCUMENT-REQUIREMENTS',
  FAP_FINANCIAL: 'FINANCIAL-STATEMENTS',
  FAP_DEEDS: 'LEGAL-DEEDS-AMENDMENTS',
  FAP_STAKEHOLDERS: 'SHAREHOLDERS-MANAGEMENT',
  FAP_COMPARISON: 'DOCUMENT-COMPARISON',
  PA_GENERAL: 'GENERAL-INFORMATION',
  PA_PROJECT: 'PROJECT-INFORMATION',
  PA_CUSTOMER: 'CUSTOMER-GROUP-BACKGROUND',
  PA_EQUIPMENT: 'EQUIPMENT-POSSIBILITY-OF-SUCCESS',
  PA_DELIVERY: 'UNIT-DELIVERY-STATUS-QA-CHECK',
  PA_CROSSCHECK: 'CROSS-CHECK-WITH-DEALER-LMI',
  PA_EXPERT: 'EXPERT-JUDGEMENT-CONCLUSION',
  PA_COMPARISON: 'PA-DOCUMENT-COMPARISON',
} as const;
