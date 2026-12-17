/**
 * The Pre-analysis fields that come from the FAP. They are copied when the form is made and follow the FAP while both are open, until the user
 * changes one in the Pre-analysis.
 */
export const PA_FAP_FIELDS = ['customerProjectName', 'customerArea', 'customerPic', 'sourceOfRepayment', 'equity', 'paidUpCapital'] as const;
export type PaFapField = (typeof PA_FAP_FIELDS)[number];
