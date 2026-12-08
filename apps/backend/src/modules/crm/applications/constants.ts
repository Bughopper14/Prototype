/** Literals the application code repeats: document codes, the notification type of a PIC change, lock names and the business time zone. */

/** Document type code of the FAP form (crm_master_document_types.code). */
export const FAP_DOCUMENT = 'FAP';
/** Document type code of the signed Pre-analysis (crm_master_document_types.code). */
export const PA_DOCUMENT = 'PREANALYSIS';
/** Document type code of the QA document attached to the Pre-analysis form (crm_master_document_types.code). */
export const PA_QA_DOCUMENT = 'PREANALYSIS-QA';
/** Document type code of a deed. */
export const DEED_DOCUMENT = 'DEED';
/** Kind of document (jenis doc) stored for a company NPWP. */
export const NPWP_COMPANY_KIND = 'NPWPUSAHA';
/** Notification type used when a PIC Marketing is assigned. */
export const PIC_NOTIFICATION = 'PIC';
/** Marker used in approval-level keys for the PIC Marketing level. */
export const PIC_LEVEL = 'PIC';

/** MySQL named lock held while a new application number is taken and the application is stored. */
export const APPLICATION_NUMBER_LOCK = 'crm_application_number';
/** MySQL named lock held while a FAP number of the given year is taken. */
export const fapNumberLock = (year: string) => `crm_fap_number_${year}`;

/** The business time zone (wall clock of the offices); dates shown to users are rendered in it. */
export const BUSINESS_TIME_ZONE = 'Asia/Jakarta';
