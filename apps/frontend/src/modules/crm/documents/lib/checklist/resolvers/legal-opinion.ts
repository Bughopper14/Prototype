/** Where the LEGAL-OPINION document comes from and whether it is available. */
import type {ResolverContext} from '@/modules/crm/documents/lib/checklist/types';

export function resolveLegalOpinion({files, row}: ResolverContext) {
  if (files.length > 0) {
    row.isAvailable = true;
    row.sourceType = 'MANUAL';
    row.sourceLabel = 'Manual Upload (Document Checklist)';
    row.sourceDetails = `Uploaded file: ${files[0].fileName}`;
    row.canDelete = true;
  }
}
