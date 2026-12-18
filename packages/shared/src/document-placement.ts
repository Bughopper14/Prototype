/** How a document comes in (crm_master_mapping_documents): only through a form, and the form it is part of. */
export type DocumentPlacement = {blockManualUpload: boolean; formCode: string | null};

/**
 * A document that comes in only through its form must be in a stage that shows that form: in any other stage nobody can give it a file, and a
 * change on the form would reach a stage that is already submitted. True when a stage showing `stageFormCode` breaks that.
 */
export function misplacedFormDocument(placement: DocumentPlacement | null | undefined, stageFormCode: string | null | undefined): boolean {
  return !!placement?.blockManualUpload && !!placement.formCode && stageFormCode !== placement.formCode;
}
