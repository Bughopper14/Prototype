/** The documents every financing application needs, and which department owns each. */
import type {MasterCatalog} from '@liugong/shared';
import {stageName} from '@/shared/master-data';

/** A department code (the departments come from User Management and the workflow); empty when the document has none. */
export type DocDepartment = string;

export interface MasterDocDef {
  code: string;
  name: string;
  title: string;
  department: DocDepartment;
  isMandatory: boolean;
  defaultSection: string;
  description: string;
  /** Workflow stage the document belongs to (code, and its name from Master Data). */
  stage: string;
  stageName: string;
}

/** Document types from Master Data (crm_master_document_types), in their configured order. */
export function documentDefinitions(master: MasterCatalog): MasterDocDef[] {
  return (master.documents || []).map(x => ({
      code: x.value,
      name: x.name,
      title: x.title || x.name,
      // the department and the mandatory flag of a document come from its workflow (the checklist row)
      department: '' as DocDepartment,
      isMandatory: false,
      defaultSection: x.section || '',
      description: x.description || '',
      stage: x.stage || '',
      stageName: stageName(x.stage, master),
    }));
}

/** Document codes that must be uploaded via dedicated OCR sections (FAP / Stakeholders), not manually in Document Checklist. */
const OCR_ONLY_CODES = new Set([
  'NIB',
  'NPWP',
  'KTP-PASSPORT',
  'NPWP-EKITAS',
  'KTP',
  'KITAS',
  'PASSPORT',
  'NPWP_STAKEHOLDER',
  'NPWP_PERUSAHAAN',
]);

/** Document codes representing stakeholder personal identity scans (KTP/Passport/NPWP/e-KITAS). */
const STAKEHOLDER_IDENTITY_CODES = new Set([
  'KTP-PASSPORT',
  'KTP',
  'PASSPORT',
  'NPWP-EKITAS',
  'KITAS',
  'NPWP_STAKEHOLDER',
  'NPWPSTAKEHOLDER',
]);

/** Document codes that show only the latest file by default with a History toggle in View Document. */
const HISTORICAL_CODES = new Set(['NIB', 'NPWP', 'NPWP_PERUSAHAAN']);

export function isOcrOnlyDocumentCode(code?: string | null): boolean {
  return !!code && OCR_ONLY_CODES.has(code.toUpperCase());
}

export function isStakeholderIdentityDocCode(code?: string | null): boolean {
  return !!code && STAKEHOLDER_IDENTITY_CODES.has(code.toUpperCase());
}

export function isHistoricalDocumentCode(code?: string | null): boolean {
  return !!code && HISTORICAL_CODES.has(code.toUpperCase());
}
